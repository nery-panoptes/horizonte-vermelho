import { applyCommand, createInitialSession, SECTOR_IDS, type GameCommand, type SectorId, type SessionState } from "../domain";
import {
  ACK_DONE_MESSAGE,
  ackErrorMessage,
  ackRejectionMessage,
  parseControlRecord,
  stationRejection,
  toStationAction,
  type ControlCommand,
  type StationAudioAction,
} from "./controlProtocol";
import { isOpenRecord, type AtomicWrite, type CommitResult, type QueueWrite, type SessionSnapshot, type SessionStore } from "./sessionStore";
import { ALL_SYSTEM_TICKS, dueSystemCommands } from "./stationDuties";

/**
 * Processador único e serializado da Estação (contrato 13, Checkpoint A2).
 *
 * - Processa a fila administrativa e a fila das equipes numa só ordem determinística.
 * - Um pedido por vez: lê o instantâneo, decide e grava estado + confirmação numa única gravação
 *   atômica. Se a gravação for recusada (outra escrita chegou antes), relê e decide de novo.
 * - Idempotência: um pedido em `done`/`error` nunca é reprocessado; um pedido em `processing`
 *   abandonado é retomado, porque o efeito só existe junto com o `done`.
 * - Época: se o dono ou a época mudarem, a processadora se declara substituída e para de vez.
 * - Adoção: dona e na época certa, mas ainda sem ter adotado a sessão (`state.adminUid`), a
 *   processadora só espera (`awaitingAdoption`): não processa, não confirma, não marca erro,
 *   não toca em pedidos e não dispara eventos. Depois da adoção, continua normalmente.
 * - Também dispara os eventos automáticos (fim da abertura e avaliação do contato).
 *
 * Não depende do Controle: a fila das equipes anda com o celular do administrador desligado.
 */

export const TEAM_COMMAND_TYPES = ["REGISTER_LEADER", "ADD_PARTICIPANT", "CLAIM_LEADER_DEVICE", "SUBMIT_RESPONSE", "CAST_VOTE"] as const;

export const INVALID_TEAM_MESSAGE = "Pedido de equipe inválido para a Estação.";
export const INVALID_CONTROL_MESSAGE = "Pedido inválido para a Estação.";
export const AUDIO_UNAVAILABLE_MESSAGE = "Áudio da Estação indisponível.";
export const NO_CHANGE_MESSAGE = "Nada a alterar: a sessão já havia avançado.";

/** Prioridade em empate de horário: o pedido administrativo (pausa, por exemplo) vem antes. */
const QUEUE_RANK = { control: 0, team: 1 } as const;

export interface WorkItem {
  queue: "control" | "team";
  id: string;
  /** Carimbo do servidor usado na ordenação. */
  at: number;
}

function stamp(record: unknown, field: "createdAt" | "submittedAt"): number {
  const value = (record as Record<string, unknown> | null)?.[field];
  return typeof value === "number" && Number.isFinite(value) ? value : Number.MAX_SAFE_INTEGER;
}

/**
 * Ordem única das duas filas: horário do servidor, depois fila administrativa antes da fila das
 * equipes, depois id. Só entram pedidos em `pending` ou `processing`.
 */
export function orderPendingWork(snapshot: Pick<SessionSnapshot, "controlCommands" | "teamCommands">): WorkItem[] {
  const items: WorkItem[] = [];
  for (const [id, record] of Object.entries(snapshot.controlCommands)) if (isOpenRecord(record)) items.push({ queue: "control", id, at: stamp(record, "createdAt") });
  for (const [id, record] of Object.entries(snapshot.teamCommands)) if (isOpenRecord(record)) items.push({ queue: "team", id, at: stamp(record, "submittedAt") });
  return items.sort((a, b) => a.at - b.at || QUEUE_RANK[a.queue] - QUEUE_RANK[b.queue] || (a.id < b.id ? -1 : a.id > b.id ? 1 : 0));
}

/** Valida um pedido da fila das equipes. Um comando administrativo nessa fila é recusado. */
export function parseTeamRecord(id: string, raw: unknown): GameCommand | null {
  if (!raw || typeof raw !== "object" || Array.isArray(raw)) return null;
  const record = raw as Record<string, unknown>;
  if (record.id !== id || typeof record.submittedBy !== "string") return null;
  const command = record.command as Record<string, unknown> | null;
  if (!command || typeof command !== "object") return null;
  if (!TEAM_COMMAND_TYPES.includes(command.type as (typeof TEAM_COMMAND_TYPES)[number])) return null;
  const actor = command.actor as Record<string, unknown> | null;
  if (!actor || actor.kind !== "team" || actor.deviceId !== record.submittedBy || !SECTOR_IDS.includes(actor.sectorId as SectorId)) return null;
  if (typeof command.nowMs !== "number" || !Number.isFinite(command.nowMs)) return null;
  return command as unknown as GameCommand;
}

export interface StationEffects {
  /**
   * Aplica um comando de áudio no motor da Estação (transporte remoto no Checkpoint B).
   *
   * Exigência registrada para o B1: o efeito precisa ser idempotente pelo id do comando, inclusive
   * entre processadoras concorrentes e depois de recuperação de queda. Hoje uma queda entre tocar o
   * som e gravar o `done` faz o comando ser reaplicado na retomada (inofensivo para parar, mixar e
   * liberar; "Testar" tocaria duas vezes).
   */
  audio?: (action: StationAudioAction) => void | Promise<void>;
}

export interface StationProcessorOptions {
  store: SessionStore;
  /** UID da Estação. */
  uid: string;
  /** Época desta processadora. */
  epoch: number;
  /** Relógio da Estação. */
  now?: () => number;
  effects?: StationEffects;
  newRunId?: () => string;
  /** Avisado uma vez quando outra Estação assume. */
  onSuperseded?: () => void;
}

export type ItemOutcome = "done" | "error" | "skipped";

export interface DrainReport {
  processed: Array<{ queue: WorkItem["queue"]; id: string; outcome: ItemOutcome }>;
  superseded: boolean;
  /** Dona da sessão, mas ainda sem adoção: nada foi tocado. */
  awaitingAdoption: boolean;
  /** Pedidos deixados para a próxima passada depois de conflitos seguidos. */
  deferred: string[];
}

export interface TickReport {
  applied: GameCommand["type"][];
  superseded: boolean;
  awaitingAdoption: boolean;
}

export interface StationProcessor {
  drain(): Promise<DrainReport>;
  tick(): Promise<TickReport>;
  readonly superseded: boolean;
  /** Última leitura encontrou a sessão ainda sem adoção por esta Estação. */
  readonly awaitingAdoption: boolean;
}

export type Ownership = "owner" | "awaiting-adoption" | "superseded";

/** Situação de uma Estação diante do instantâneo: dona ativa, dona aguardando adoção ou substituída. */
export function stationOwnership(snapshot: Pick<SessionSnapshot, "station" | "state">, uid: string, epoch: number): Ownership {
  if (snapshot.station.ownerUid !== uid || snapshot.station.epoch !== epoch) return "superseded";
  return snapshot.state.adminUid === uid ? "owner" : "awaiting-adoption";
}

const MAX_ATTEMPTS_PER_ITEM = 5;
const MAX_ITEMS_PER_DRAIN = 1_000;

type Step = { kind: "settled"; outcome: ItemOutcome } | { kind: "retry" } | { kind: "superseded" } | { kind: "awaiting" };

function defaultRunId(): string {
  const bytes = new Uint8Array(9);
  globalThis.crypto.getRandomValues(bytes);
  return `run-${Array.from(bytes, (byte) => byte.toString(16).padStart(2, "0")).join("")}`;
}

export function createStationProcessor(options: StationProcessorOptions): StationProcessor {
  const { store, uid, epoch } = options;
  const now = options.now ?? Date.now;
  const newRunId = options.newRunId ?? defaultRunId;
  let superseded = false;
  let awaitingAdoption = false;
  let chain: Promise<unknown> = Promise.resolve();

  const serial = <T>(task: () => Promise<T>): Promise<T> => {
    const run = chain.then(task, task);
    chain = run.catch(() => undefined);
    return run;
  };

  const supersede = () => {
    if (superseded) return;
    superseded = true;
    options.onSuperseded?.();
  };

  /** Lê a situação e atualiza os sinais; devolve se pode trabalhar agora. */
  const mayWork = (snapshot: SessionSnapshot): boolean => {
    const ownership = stationOwnership(snapshot, uid, epoch);
    if (ownership === "superseded") {
      awaitingAdoption = false;
      supersede();
      return false;
    }
    awaitingAdoption = ownership === "awaiting-adoption";
    return ownership === "owner";
  };

  /** Traduz o resultado da gravação em próximo passo. */
  const settle = (result: CommitResult, outcome: ItemOutcome): Step => {
    if (result.ok) return { kind: "settled", outcome };
    if (result.reason === "not-owner" || result.reason === "stale-epoch") return { kind: "superseded" };
    if (result.reason === "awaiting-adoption") return { kind: "awaiting" };
    if (result.reason === "missing" || result.reason === "already-final") return { kind: "settled", outcome: "skipped" };
    if (result.reason === "version-conflict" || result.reason === "invalid-transition") return { kind: "retry" };
    // Gravação malformada é defeito da Estação, não do pedido: não pode passar em silêncio.
    throw new Error(`Gravação recusada pela Estação: ${result.reason}`);
  };

  const write = (base: Omit<AtomicWrite, "writerUid" | "writeEpoch">) => store.commit({ writerUid: uid, writeEpoch: epoch, ...base });

  const finishControl = (id: string, status: "done" | "error", message: string, stateVersion: number | null, extra: Omit<AtomicWrite, "writerUid" | "writeEpoch" | "queue"> = {}) => {
    const queue: QueueWrite = { queue: "control", id, status, ack: { message, stateVersion, writeEpoch: epoch } };
    return write({ ...extra, queue }).then((result) => settle(result, status));
  };

  const finishTeam = (id: string, status: "done" | "error", error?: string, extra: Omit<AtomicWrite, "writerUid" | "writeEpoch" | "queue"> = {}) => {
    const queue: QueueWrite = error ? { queue: "team", id, status, error } : { queue: "team", id, status };
    return write({ ...extra, queue }).then((result) => settle(result, status));
  };

  /** Marca "executando" (só informativo). Falha aqui não impede o processamento. */
  const claim = async (queue: WorkItem["queue"], id: string, record: unknown): Promise<Step | null> => {
    if ((record as Record<string, unknown>).status !== "pending") return null;
    const result = await write({ queue: { queue, id, status: "processing" } });
    if (result.ok || result.reason === "invalid-transition") return null;
    return settle(result, "skipped");
  };

  /** Aplica um comando do jogo e grava estado + conclusão juntos. */
  const applyGame = async (snapshot: SessionSnapshot, command: GameCommand, finish: (status: "done" | "error", message: string, next: SessionState | null) => Promise<Step>): Promise<Step> => {
    let next: SessionState;
    try {
      next = applyCommand(snapshot.state, command);
    } catch (error) {
      return finish("error", ackErrorMessage(error), null);
    }
    return finish("done", next === snapshot.state ? NO_CHANGE_MESSAGE : ACK_DONE_MESSAGE, next === snapshot.state ? null : next);
  };

  const processControl = async (snapshot: SessionSnapshot, id: string): Promise<Step> => {
    const raw = snapshot.controlCommands[id];
    const parsed = parseControlRecord(raw);
    if (!parsed.ok) return finishControl(id, "error", ackRejectionMessage(INVALID_CONTROL_MESSAGE), null);
    const rejection = stationRejection(parsed.value, { controllerUid: snapshot.controller?.uid ?? null, epoch: snapshot.station.epoch, run: snapshot.run });
    if (rejection) return finishControl(id, "error", ackRejectionMessage(rejection), null);

    const claimed = await claim("control", id, raw);
    if (claimed) return claimed;

    const command = { type: parsed.value.type, payload: parsed.value.payload } as ControlCommand;
    const action = toStationAction(id, command, { uid, nowMs: now(), state: snapshot.state });
    switch (action.kind) {
      case "rejected":
        return finishControl(id, "error", ackRejectionMessage(action.message), null);
      case "game":
        return applyGame(snapshot, action.command, (status, message, next) => finishControl(id, status, message, next?.version ?? (status === "done" ? snapshot.state.version : null), next ? { state: { expectedVersion: snapshot.state.version, next } } : {}));
      case "audio": {
        if (!options.effects?.audio) return finishControl(id, "error", AUDIO_UNAVAILABLE_MESSAGE, null);
        try {
          await options.effects.audio(action.audio);
        } catch (error) {
          return finishControl(id, "error", ackErrorMessage(error), null);
        }
        return finishControl(id, "done", ACK_DONE_MESSAGE, null);
      }
      case "reset-session": {
        const state = createInitialSession(snapshot.state.id, uid);
        return finishControl(id, "done", ACK_DONE_MESSAGE, state.version, { reset: { run: newRunId(), state } });
      }
    }
  };

  const processTeam = async (snapshot: SessionSnapshot, id: string): Promise<Step> => {
    const raw = snapshot.teamCommands[id];
    const command = parseTeamRecord(id, raw);
    if (!command) return finishTeam(id, "error", INVALID_TEAM_MESSAGE);
    const claimed = await claim("team", id, raw);
    if (claimed) return claimed;
    return applyGame(snapshot, command, (status, message, next) => finishTeam(id, status, status === "error" ? message : undefined, next ? { state: { expectedVersion: snapshot.state.version, next } } : {}));
  };

  const drain = async (): Promise<DrainReport> => {
    const report: DrainReport = { processed: [], superseded: false, awaitingAdoption: false, deferred: [] };
    const attempts = new Map<string, number>();
    for (let guard = 0; guard < MAX_ITEMS_PER_DRAIN; guard += 1) {
      if (superseded) break;
      const snapshot = await store.read();
      if (!mayWork(snapshot)) break;
      const item = orderPendingWork(snapshot).find((candidate) => !report.deferred.includes(candidate.id));
      if (!item) break;
      const step = item.queue === "control" ? await processControl(snapshot, item.id) : await processTeam(snapshot, item.id);
      if (step.kind === "superseded") {
        supersede();
        break;
      }
      if (step.kind === "awaiting") {
        awaitingAdoption = true;
        break;
      }
      if (step.kind === "retry") {
        const count = (attempts.get(item.id) ?? 0) + 1;
        attempts.set(item.id, count);
        if (count >= MAX_ATTEMPTS_PER_ITEM) report.deferred.push(item.id);
        continue;
      }
      report.processed.push({ queue: item.queue, id: item.id, outcome: step.outcome });
    }
    report.superseded = superseded;
    report.awaitingAdoption = awaitingAdoption;
    return report;
  };

  const tick = async (): Promise<TickReport> => {
    const report: TickReport = { applied: [], superseded: false, awaitingAdoption: false };
    for (let guard = 0; guard < 6 && !superseded; guard += 1) {
      const snapshot = await store.read();
      if (!mayWork(snapshot)) break;
      const [command] = dueSystemCommands(snapshot.state, now(), ALL_SYSTEM_TICKS);
      if (!command) break;
      let next: SessionState;
      try {
        next = applyCommand(snapshot.state, command);
      } catch {
        break;
      }
      if (next === snapshot.state) break;
      const result = await write({ state: { expectedVersion: snapshot.state.version, next } });
      if (result.ok) {
        report.applied.push(command.type);
        continue;
      }
      if (result.reason === "not-owner" || result.reason === "stale-epoch") {
        supersede();
        break;
      }
      if (result.reason === "awaiting-adoption") {
        awaitingAdoption = true;
        break;
      }
      // Conflito de versão: outra escrita chegou antes; relê e reavalia.
    }
    report.superseded = superseded;
    report.awaitingAdoption = awaitingAdoption;
    return report;
  };

  return {
    drain: () => serial(drain),
    tick: () => serial(tick),
    get superseded() {
      return superseded;
    },
    get awaitingAdoption() {
      return awaitingAdoption;
    },
  };
}
