import { PHASE_DURATIONS_MS, PHASE_LABELS } from "../app/config";
import { AUDIO_CHANNELS, type AudioChannel, type AudioMix, type PhiMode } from "../audio/types";
import { DomainError, SECTOR_IDS, type AdminActor, type GameCommand, type Phase, type ResourceKey, type SectorId, type SessionState } from "../domain";

/**
 * Protocolo da fila administrativa do Modo Estação (contrato 13).
 *
 * - O Controle (celular) só cria pedidos; a Estação (Mac) é a única que processa.
 * - O pedido nunca traz `actor` nem `nowMs`: a Estação injeta o próprio UID e o próprio relógio.
 * - Durações de fase, de abertura e de contato são canônicas e calculadas pela Estação, para que a
 *   ordem da oficina (aula 18 min → orientações e credenciamento 12 min → abertura 90 s → missão)
 *   não dependa do aparelho que pediu.
 * - O aparelho do líder também nunca vem do celular: na troca de líder no mesmo terminal a Estação
 *   usa o terminal ativo do setor, lido do estado canônico.
 * - Cada pedido tem id único gerado uma vez por gesto; repetir o id nunca aplica duas vezes.
 * - O status só avança: pending → processing → done | error (ou pending → done | error).
 *
 * Módulo puro: sem Firebase, sem DOM. O backend em memória e o gateway Firebase seguem estas regras.
 */

/** Comandos do jogo que o Controle pode pedir. Só o que a mesa administrativa realmente usa. */
export const GAME_CONTROL_TYPES = [
  "ENTER_PHASE",
  "START_DIRECTED_OPENING",
  "PAUSE_GLOBAL",
  "RESUME_GLOBAL",
  "ADJUST_TIME",
  "ADJUST_RESOURCE",
  "TRANSFER_LEADER",
  "PREPARE_DEVICE_TRANSFER",
  "REMOVE_PARTICIPANT",
  "RESET_SECTOR",
  "SKIP_MISSION",
  "MARK_DIAGNOSTIC_COMPLETE",
  "SET_RADAR_RESTORED",
  "ARM_CONTACT",
  "TRIGGER_CONTACT",
  "RESOLVE_VOTE",
  "COMPLETE_HIPATIA",
  "SET_OPENING_SCENE",
  "COMPLETE_OPENING",
  "SKIP_OPENING",
  "RESTART_OPENING",
] as const;

/** Comandos que agem na Estação e não no estado do jogo. */
export const STATION_CONTROL_TYPES = ["AUDIO_SET_MIX", "AUDIO_TEST", "AUDIO_STOP_ALL", "AUDIO_RELEASE", "AUDIO_REQUEST_STATUS", "RESET_SESSION"] as const;

export const CONTROL_COMMAND_TYPES = [...GAME_CONTROL_TYPES, ...STATION_CONTROL_TYPES] as const;

export type GameControlType = (typeof GAME_CONTROL_TYPES)[number];
export type StationControlType = (typeof STATION_CONTROL_TYPES)[number];
export type ControlCommandType = (typeof CONTROL_COMMAND_TYPES)[number];

export type ControlCommand =
  | { type: "ENTER_PHASE"; payload: { phase: Phase } }
  | { type: "START_DIRECTED_OPENING"; payload: Record<string, never> }
  | { type: "PAUSE_GLOBAL"; payload: { reason: string } }
  | { type: "RESUME_GLOBAL"; payload: { addTimeMs?: number } }
  | { type: "ADJUST_TIME"; payload: { deltaMs: number; reason: string } }
  | { type: "ADJUST_RESOURCE"; payload: { resource: ResourceKey; delta: number; reason: string } }
  /** Troca de líder no mesmo terminal. Sem `newDeviceId`: a Estação usa o terminal ativo do setor. */
  | { type: "TRANSFER_LEADER"; payload: { sectorId: SectorId; participantId: string; reason: string } }
  /** Prepara a liderança para outro aparelho, que assumirá pelo QR do setor. */
  | { type: "PREPARE_DEVICE_TRANSFER"; payload: { sectorId: SectorId; participantId: string; reason: string } }
  | { type: "REMOVE_PARTICIPANT"; payload: { participantId: string; reason: string } }
  | { type: "RESET_SECTOR"; payload: { sectorId: SectorId; reason: string } }
  | { type: "SKIP_MISSION"; payload: { sectorId: SectorId; missionId: string; reason: string } }
  | { type: "MARK_DIAGNOSTIC_COMPLETE"; payload: { sectorId: SectorId } }
  | { type: "SET_RADAR_RESTORED"; payload: { restored: boolean } }
  | { type: "ARM_CONTACT"; payload: Record<string, never> }
  | { type: "TRIGGER_CONTACT"; payload: Record<string, never> }
  | { type: "RESOLVE_VOTE"; payload: Record<string, never> }
  | { type: "COMPLETE_HIPATIA"; payload: { solved: boolean } }
  | { type: "SET_OPENING_SCENE"; payload: { runId: string; elapsedMs: number } }
  | { type: "COMPLETE_OPENING"; payload: { runId: string } }
  | { type: "SKIP_OPENING"; payload: { runId: string } }
  | { type: "RESTART_OPENING"; payload: { runId: string } }
  | { type: "AUDIO_SET_MIX"; payload: { mix: AudioMix } }
  | { type: "AUDIO_TEST"; payload: { channel: AudioChannel } }
  | { type: "AUDIO_STOP_ALL"; payload: Record<string, never> }
  | { type: "AUDIO_RELEASE"; payload: Record<string, never> }
  | { type: "AUDIO_REQUEST_STATUS"; payload: Record<string, never> }
  | { type: "RESET_SESSION"; payload: Record<string, never> };

export type ControlStatus = "pending" | "processing" | "done" | "error";

export const CONTROL_STATUS_LABELS: Record<ControlStatus, string> = {
  pending: "pendente",
  processing: "executando",
  done: "concluído",
  error: "falhou",
};

/** Confirmação escrita pela Estação. Só existe em `done` ou `error`. */
export interface ControlAck {
  at: number;
  message: string;
  /** Versão do estado depois do comando; `null` em erro ou em comando que não muda o jogo. */
  stateVersion: number | null;
  /** Época da Estação que processou. Uma Estação substituída não consegue confirmar. */
  writeEpoch: number;
}

/** O que o Controle grava ao pedir. */
export interface ControlCommandDraft {
  id: string;
  /** UID do controle pareado. */
  by: string;
  /** Época da Estação quando o pedido foi feito. */
  epoch: number;
  /** Execução da sessão (muda a cada Reiniciar sessão). */
  run: string;
  type: ControlCommandType;
  payload: ControlCommand["payload"];
}

export interface ControlCommandRecord extends ControlCommandDraft {
  /** Carimbo do servidor. */
  createdAt: number;
  status: ControlStatus;
  ack?: ControlAck;
}

/**
 * Reduz um comando produzido pela mesa administrativa ao pedido seguro que pode atravessar o
 * celular. Ator, relógio, durações e terminal do líder são descartados e reconstruídos na
 * Estação. Comandos de equipe e eventos automáticos nunca atravessam a fila administrativa.
 */
export function controlCommandFromGameCommand(command: GameCommand): ControlCommand | null {
  if (command.actor.kind !== "admin") return null;
  switch (command.type) {
    case "ENTER_PHASE": return { type: command.type, payload: { phase: command.phase } };
    case "START_DIRECTED_OPENING": return { type: command.type, payload: {} };
    case "PAUSE_GLOBAL": return { type: command.type, payload: { reason: command.reason } };
    case "RESUME_GLOBAL": return command.addTimeMs === undefined ? { type: command.type, payload: {} } : { type: command.type, payload: { addTimeMs: command.addTimeMs } };
    case "ADJUST_TIME": return { type: command.type, payload: { deltaMs: command.deltaMs, reason: command.reason } };
    case "ADJUST_RESOURCE": return { type: command.type, payload: { resource: command.resource, delta: command.delta, reason: command.reason } };
    case "TRANSFER_LEADER": return { type: command.type, payload: { sectorId: command.sectorId, participantId: command.participantId, reason: command.reason } };
    case "PREPARE_DEVICE_TRANSFER": return { type: command.type, payload: { sectorId: command.sectorId, participantId: command.participantId, reason: command.reason } };
    case "REMOVE_PARTICIPANT": return { type: command.type, payload: { participantId: command.participantId, reason: command.reason } };
    case "RESET_SECTOR": return { type: command.type, payload: { sectorId: command.sectorId, reason: command.reason } };
    case "SKIP_MISSION": return { type: command.type, payload: { sectorId: command.sectorId, missionId: command.missionId, reason: command.reason } };
    case "MARK_DIAGNOSTIC_COMPLETE": return { type: command.type, payload: { sectorId: command.sectorId } };
    case "SET_RADAR_RESTORED": return { type: command.type, payload: { restored: command.restored } };
    case "ARM_CONTACT": return { type: command.type, payload: {} };
    case "TRIGGER_CONTACT": return { type: command.type, payload: {} };
    case "RESOLVE_VOTE": return { type: command.type, payload: {} };
    case "COMPLETE_HIPATIA": return { type: command.type, payload: { solved: command.solved } };
    case "SET_OPENING_SCENE": return { type: command.type, payload: { runId: command.runId, elapsedMs: command.elapsedMs } };
    case "COMPLETE_OPENING": return { type: command.type, payload: { runId: command.runId } };
    case "SKIP_OPENING": return { type: command.type, payload: { runId: command.runId } };
    case "RESTART_OPENING": return { type: command.type, payload: { runId: command.runId } };
    case "REGISTER_LEADER":
    case "ADD_PARTICIPANT":
    case "CLAIM_LEADER_DEVICE":
    case "SUBMIT_RESPONSE":
    case "CAST_VOTE":
    case "EVALUATE_CONTACT":
      return null;
  }
}

export type ParseResult<T> = { ok: true; value: T } | { ok: false; message: string };

// ---------------------------------------------------------------------------------------------
// Limites dos campos

export const REASON_MAX_LENGTH = 200;
export const IDENTIFIER_MAX_LENGTH = 80;
/** Acréscimo ou ajuste de tempo: no máximo 10 min por gesto, em segundos inteiros. */
export const TIME_STEP_MAX_MS = 10 * 60_000;
export const RESOURCE_DELTA_MAX = 100;
export const ACK_MESSAGE_MAX_LENGTH = 160;

const RESOURCE_KEYS_RECORD: Record<ResourceKey, true> = { oxygen: true, energy: true, biohabitat: true, hull: true, contamination: true, shield: true };
const RESOURCE_KEYS = Object.keys(RESOURCE_KEYS_RECORD) as ResourceKey[];
const PHASES = Object.keys(PHASE_LABELS) as Phase[];
const PHI_MODES: PhiMode[] = ["normal", "reduced", "off"];
const STATUSES: ControlStatus[] = ["pending", "processing", "done", "error"];

// ---------------------------------------------------------------------------------------------
// Ids

const ID_PATTERN = /^ctl-[A-Za-z0-9_-]{16,40}$/;
const ID_ALPHABET = "ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789-_";

/** Id gerado uma única vez por gesto do administrador. Seguro como chave do Realtime Database. */
export function newControlCommandId(randomBytes: (length: number) => Uint8Array = defaultRandomBytes): string {
  const bytes = randomBytes(20);
  let suffix = "";
  for (let index = 0; index < 20; index += 1) suffix += ID_ALPHABET[bytes[index] % ID_ALPHABET.length];
  return `ctl-${suffix}`;
}

export function isControlCommandId(value: unknown): value is string {
  return typeof value === "string" && ID_PATTERN.test(value);
}

function defaultRandomBytes(length: number): Uint8Array {
  const bytes = new Uint8Array(length);
  globalThis.crypto.getRandomValues(bytes);
  return bytes;
}

// ---------------------------------------------------------------------------------------------
// Validação estrita do pedido

type Raw = Record<string, unknown>;

function isPlainObject(value: unknown): value is Raw {
  return Boolean(value) && typeof value === "object" && !Array.isArray(value);
}

function onlyKeys(value: Raw, allowed: readonly string[]): boolean {
  return Object.keys(value).every((key) => allowed.includes(key));
}

function isReason(value: unknown): value is string {
  return typeof value === "string" && value.trim().length > 0 && value.length <= REASON_MAX_LENGTH;
}

function isIdentifier(value: unknown): value is string {
  return typeof value === "string" && value.length > 0 && value.length <= IDENTIFIER_MAX_LENGTH && !/[.#$/[\]]/.test(value);
}

function isSector(value: unknown): value is SectorId {
  return SECTOR_IDS.includes(value as SectorId);
}

function isTimeStep(value: unknown, allowNegative: boolean): value is number {
  if (typeof value !== "number" || !Number.isInteger(value) || value === 0 || value % 1_000 !== 0) return false;
  if (!allowNegative && value < 0) return false;
  return Math.abs(value) <= TIME_STEP_MAX_MS;
}

function isLevel(value: unknown): value is number {
  return typeof value === "number" && Number.isFinite(value) && value >= 0 && value <= 1;
}

function isMix(value: unknown): value is AudioMix {
  if (!isPlainObject(value)) return false;
  const keys = ["master", ...AUDIO_CHANNELS, "muted", "phiMode"];
  if (!onlyKeys(value, keys) || !keys.every((key) => key in value)) return false;
  return isLevel(value.master) && AUDIO_CHANNELS.every((channel) => isLevel(value[channel])) && typeof value.muted === "boolean" && PHI_MODES.includes(value.phiMode as PhiMode);
}

const INVALID = "Pedido inválido para a Estação.";

function fail(message = INVALID): { ok: false; message: string } {
  return { ok: false, message };
}

/**
 * Valida tipo e conteúdo do pedido. Campos extras são recusados, inclusive `actor` e `nowMs`.
 * Conteúdo ausente vale como vazio: o Realtime Database não guarda objetos vazios.
 */
export function parseControlCommand(type: unknown, rawPayload: unknown): ParseResult<ControlCommand> {
  if (!CONTROL_COMMAND_TYPES.includes(type as ControlCommandType)) return fail("Comando não permitido para o controle.");
  if (rawPayload !== undefined && rawPayload !== null && !isPlainObject(rawPayload)) return fail();
  const p: Raw = isPlainObject(rawPayload) ? rawPayload : {};
  const only = (...keys: string[]) => onlyKeys(p, keys);
  const ok = (command: ControlCommand): ParseResult<ControlCommand> => ({ ok: true, value: command });

  switch (type as ControlCommandType) {
    case "ENTER_PHASE":
      return only("phase") && PHASES.includes(p.phase as Phase) ? ok({ type: "ENTER_PHASE", payload: { phase: p.phase as Phase } }) : fail();
    case "PAUSE_GLOBAL":
      return only("reason") && isReason(p.reason) ? ok({ type: "PAUSE_GLOBAL", payload: { reason: p.reason.trim() } }) : fail("Informe o motivo da pausa (até 200 caracteres).");
    case "RESUME_GLOBAL":
      if (!only("addTimeMs")) return fail();
      if (p.addTimeMs === undefined) return ok({ type: "RESUME_GLOBAL", payload: {} });
      return isTimeStep(p.addTimeMs, false) ? ok({ type: "RESUME_GLOBAL", payload: { addTimeMs: p.addTimeMs } }) : fail();
    case "ADJUST_TIME":
      return only("deltaMs", "reason") && isTimeStep(p.deltaMs, true) && isReason(p.reason) ? ok({ type: "ADJUST_TIME", payload: { deltaMs: p.deltaMs, reason: p.reason.trim() } }) : fail();
    case "ADJUST_RESOURCE":
      return only("resource", "delta", "reason") && RESOURCE_KEYS.includes(p.resource as ResourceKey) && typeof p.delta === "number" && Number.isInteger(p.delta) && p.delta !== 0 && Math.abs(p.delta) <= RESOURCE_DELTA_MAX && isReason(p.reason)
        ? ok({ type: "ADJUST_RESOURCE", payload: { resource: p.resource as ResourceKey, delta: p.delta, reason: p.reason.trim() } })
        : fail();
    case "TRANSFER_LEADER":
    case "PREPARE_DEVICE_TRANSFER":
      return only("sectorId", "participantId", "reason") && isSector(p.sectorId) && isIdentifier(p.participantId) && isReason(p.reason)
        ? ok({ type: type as "TRANSFER_LEADER" | "PREPARE_DEVICE_TRANSFER", payload: { sectorId: p.sectorId, participantId: p.participantId, reason: p.reason.trim() } })
        : fail();
    case "REMOVE_PARTICIPANT":
      return only("participantId", "reason") && isIdentifier(p.participantId) && isReason(p.reason) ? ok({ type: "REMOVE_PARTICIPANT", payload: { participantId: p.participantId, reason: p.reason.trim() } }) : fail();
    case "RESET_SECTOR":
      return only("sectorId", "reason") && isSector(p.sectorId) && isReason(p.reason) ? ok({ type: "RESET_SECTOR", payload: { sectorId: p.sectorId, reason: p.reason.trim() } }) : fail();
    case "SKIP_MISSION":
      return only("sectorId", "missionId", "reason") && isSector(p.sectorId) && isIdentifier(p.missionId) && isReason(p.reason)
        ? ok({ type: "SKIP_MISSION", payload: { sectorId: p.sectorId, missionId: p.missionId, reason: p.reason.trim() } })
        : fail();
    case "MARK_DIAGNOSTIC_COMPLETE":
      return only("sectorId") && isSector(p.sectorId) ? ok({ type: "MARK_DIAGNOSTIC_COMPLETE", payload: { sectorId: p.sectorId } }) : fail();
    case "SET_RADAR_RESTORED":
      return only("restored") && typeof p.restored === "boolean" ? ok({ type: "SET_RADAR_RESTORED", payload: { restored: p.restored } }) : fail();
    case "COMPLETE_HIPATIA":
      return only("solved") && typeof p.solved === "boolean" ? ok({ type: "COMPLETE_HIPATIA", payload: { solved: p.solved } }) : fail();
    case "SET_OPENING_SCENE":
      return only("runId", "elapsedMs") && isIdentifier(p.runId) && typeof p.elapsedMs === "number" && Number.isInteger(p.elapsedMs) && p.elapsedMs >= 0 && p.elapsedMs < 90_000
        ? ok({ type: "SET_OPENING_SCENE", payload: { runId: p.runId, elapsedMs: p.elapsedMs } })
        : fail();
    case "COMPLETE_OPENING":
    case "SKIP_OPENING":
    case "RESTART_OPENING":
      return only("runId") && isIdentifier(p.runId)
        ? ok({ type: type as "COMPLETE_OPENING" | "SKIP_OPENING" | "RESTART_OPENING", payload: { runId: p.runId } })
        : fail();
    case "AUDIO_SET_MIX":
      return only("mix") && isMix(p.mix) ? ok({ type: "AUDIO_SET_MIX", payload: { mix: { ...p.mix } } }) : fail("Mixagem inválida.");
    case "AUDIO_TEST":
      return only("channel") && AUDIO_CHANNELS.includes(p.channel as AudioChannel) ? ok({ type: "AUDIO_TEST", payload: { channel: p.channel as AudioChannel } }) : fail();
    case "START_DIRECTED_OPENING":
      return only() ? ok({ type: "START_DIRECTED_OPENING", payload: {} }) : fail();
    case "ARM_CONTACT":
    case "TRIGGER_CONTACT":
    case "RESOLVE_VOTE":
    case "AUDIO_STOP_ALL":
    case "AUDIO_RELEASE":
    case "AUDIO_REQUEST_STATUS":
    case "RESET_SESSION":
      return only() ? ok({ type: type as "ARM_CONTACT", payload: {} }) : fail();
  }
}

// ---------------------------------------------------------------------------------------------
// Registro completo (o que fica no banco)

const DRAFT_KEYS = ["id", "by", "epoch", "run", "type", "payload"] as const;
const RECORD_KEYS = [...DRAFT_KEYS, "createdAt", "status", "ack"] as const;
const ACK_KEYS = ["at", "message", "stateVersion", "writeEpoch"] as const;

function isEpoch(value: unknown): value is number {
  return typeof value === "number" && Number.isInteger(value) && value >= 0;
}

function parseAck(raw: unknown): ControlAck | null {
  if (!isPlainObject(raw) || !onlyKeys(raw, ACK_KEYS)) return null;
  if (typeof raw.at !== "number" || !Number.isFinite(raw.at)) return null;
  if (typeof raw.message !== "string" || raw.message.length > ACK_MESSAGE_MAX_LENGTH) return null;
  const stateVersion = raw.stateVersion ?? null;
  if (stateVersion !== null && !(typeof stateVersion === "number" && Number.isInteger(stateVersion) && stateVersion > 0)) return null;
  if (!isEpoch(raw.writeEpoch)) return null;
  return { at: raw.at, message: raw.message, stateVersion, writeEpoch: raw.writeEpoch };
}

/** Valida o rascunho que o Controle vai gravar. */
export function parseControlDraft(raw: unknown): ParseResult<ControlCommandDraft> {
  if (!isPlainObject(raw) || !onlyKeys(raw, DRAFT_KEYS)) return fail();
  if (!isControlCommandId(raw.id)) return fail("Identificador de comando inválido.");
  if (!isIdentifier(raw.by) || !isEpoch(raw.epoch) || !isIdentifier(raw.run)) return fail();
  const command = parseControlCommand(raw.type, raw.payload);
  if (!command.ok) return command;
  return { ok: true, value: { id: raw.id, by: raw.by, epoch: raw.epoch, run: raw.run, type: command.value.type, payload: command.value.payload } };
}

/** Valida um registro lido do banco. `ack` só pode existir em `done` ou `error`, e é obrigatório neles. */
export function parseControlRecord(raw: unknown): ParseResult<ControlCommandRecord> {
  if (!isPlainObject(raw) || !onlyKeys(raw, RECORD_KEYS)) return fail();
  const { createdAt, status, ack, ...draftPart } = raw;
  const draft = parseControlDraft(draftPart);
  if (!draft.ok) return draft;
  if (typeof createdAt !== "number" || !Number.isFinite(createdAt)) return fail();
  if (!STATUSES.includes(status as ControlStatus)) return fail();
  const terminal = status === "done" || status === "error";
  if (!terminal && ack !== undefined) return fail();
  const parsedAck = ack === undefined ? null : parseAck(ack);
  if (terminal && !parsedAck) return fail();
  const record: ControlCommandRecord = { ...draft.value, createdAt, status: status as ControlStatus };
  if (parsedAck) record.ack = parsedAck;
  return { ok: true, value: record };
}

// ---------------------------------------------------------------------------------------------
// Transições de status

const TRANSITIONS: Record<ControlStatus, ControlStatus[]> = {
  pending: ["processing", "done", "error"],
  processing: ["done", "error"],
  done: [],
  error: [],
};

export function canTransition(from: ControlStatus, to: ControlStatus): boolean {
  return TRANSITIONS[from].includes(to);
}

export function isTerminalStatus(status: ControlStatus): boolean {
  return TRANSITIONS[status].length === 0;
}

// ---------------------------------------------------------------------------------------------
// Aceitação pela Estação

export interface StationContext {
  /** Controle pareado no momento; `null` sem pareamento. */
  controllerUid: string | null;
  /** Época atual da Estação. */
  epoch: number;
  /** Execução atual da sessão. */
  run: string;
}

/**
 * Decide se a Estação pode executar o pedido. Devolve `null` quando aceito ou a mensagem curta da
 * confirmação de erro. Nunca expõe UIDs, códigos ou segredos.
 */
export function stationRejection(draft: ControlCommandDraft, context: StationContext): string | null {
  if (!context.controllerUid) return "Nenhum controle pareado com a Estação.";
  if (draft.by !== context.controllerUid) return "Este aparelho não é o controle pareado.";
  if (draft.run !== context.run) return "Pedido de uma execução anterior ao reinício da sessão.";
  if (draft.epoch !== context.epoch) return "Pedido feito antes da troca de Estação. Reenvie se ainda for necessário.";
  return null;
}

// ---------------------------------------------------------------------------------------------
// Tradução para a Estação

export type StationAudioAction =
  | { type: "set-mix"; id: string; mix: AudioMix }
  | { type: "test"; id: string; channel: AudioChannel }
  | { type: "stop-all"; id: string }
  | { type: "release"; id: string }
  | { type: "request-status"; id: string };

export type StationAction =
  | { kind: "game"; command: GameCommand }
  | { kind: "audio"; audio: StationAudioAction }
  | { kind: "reset-session" }
  /** A Estação não pode montar o comando; a mensagem vai na confirmação de erro. */
  | { kind: "rejected"; message: string };

export const NO_ACTIVE_TERMINAL_MESSAGE = "Este setor não tem terminal de líder ativo. Use “Novo aparelho” para transferir a liderança.";

export interface StationActionContext {
  /** UID da Estação (o `adminUid` do estado). */
  uid: string;
  /** Relógio da Estação. */
  nowMs: number;
  /** Estado canônico que a Estação vai alterar. */
  state: SessionState;
}

/**
 * Converte o pedido em ação da Estação. O ator é sempre a Estação, o relógio é o da Estação, as
 * durações são as canônicas de `PHASE_DURATIONS_MS` e o terminal do líder vem do estado canônico.
 */
export function toStationAction(id: string, command: ControlCommand, station: StationActionContext): StationAction {
  const actor: AdminActor = { kind: "admin", uid: station.uid };
  const nowMs = station.nowMs;
  const game = (gameCommand: GameCommand): StationAction => ({ kind: "game", command: gameCommand });
  switch (command.type) {
    case "ENTER_PHASE": {
      const durationMs = PHASE_DURATIONS_MS[command.payload.phase];
      return game(durationMs === undefined ? { type: "ENTER_PHASE", actor, phase: command.payload.phase, nowMs } : { type: "ENTER_PHASE", actor, phase: command.payload.phase, durationMs, nowMs });
    }
    case "START_DIRECTED_OPENING":
      return game({ type: "START_DIRECTED_OPENING", actor, nowMs });
    case "PAUSE_GLOBAL":
      return game({ type: "PAUSE_GLOBAL", actor, reason: command.payload.reason, nowMs });
    case "RESUME_GLOBAL":
      return game(command.payload.addTimeMs === undefined ? { type: "RESUME_GLOBAL", actor, nowMs } : { type: "RESUME_GLOBAL", actor, addTimeMs: command.payload.addTimeMs, nowMs });
    case "ADJUST_TIME":
      return game({ type: "ADJUST_TIME", actor, deltaMs: command.payload.deltaMs, reason: command.payload.reason, nowMs });
    case "ADJUST_RESOURCE":
      return game({ type: "ADJUST_RESOURCE", actor, resource: command.payload.resource, delta: command.payload.delta, reason: command.payload.reason, nowMs });
    case "TRANSFER_LEADER": {
      const newDeviceId = station.state.sectors[command.payload.sectorId]?.leaderDeviceId ?? null;
      if (!newDeviceId) return { kind: "rejected", message: NO_ACTIVE_TERMINAL_MESSAGE };
      return game({ type: "TRANSFER_LEADER", actor, sectorId: command.payload.sectorId, participantId: command.payload.participantId, newDeviceId, reason: command.payload.reason, nowMs });
    }
    case "PREPARE_DEVICE_TRANSFER":
      return game({ type: "PREPARE_DEVICE_TRANSFER", actor, sectorId: command.payload.sectorId, participantId: command.payload.participantId, reason: command.payload.reason, nowMs });
    case "REMOVE_PARTICIPANT":
      return game({ type: "REMOVE_PARTICIPANT", actor, participantId: command.payload.participantId, reason: command.payload.reason, nowMs });
    case "RESET_SECTOR":
      return game({ type: "RESET_SECTOR", actor, sectorId: command.payload.sectorId, reason: command.payload.reason, nowMs });
    case "SKIP_MISSION":
      return game({ type: "SKIP_MISSION", actor, sectorId: command.payload.sectorId, missionId: command.payload.missionId, reason: command.payload.reason, nowMs });
    case "MARK_DIAGNOSTIC_COMPLETE":
      return game({ type: "MARK_DIAGNOSTIC_COMPLETE", actor, sectorId: command.payload.sectorId, nowMs });
    case "SET_RADAR_RESTORED":
      return game({ type: "SET_RADAR_RESTORED", actor, restored: command.payload.restored, nowMs });
    case "ARM_CONTACT":
      return game({ type: "ARM_CONTACT", actor, nowMs });
    case "TRIGGER_CONTACT": {
      const durationMs = PHASE_DURATIONS_MS.PHI_CONTACT;
      return game(durationMs === undefined ? { type: "TRIGGER_CONTACT", actor, nowMs } : { type: "TRIGGER_CONTACT", actor, durationMs, nowMs });
    }
    case "RESOLVE_VOTE":
      return game({ type: "RESOLVE_VOTE", actor, nowMs });
    case "COMPLETE_HIPATIA":
      return game({ type: "COMPLETE_HIPATIA", actor, solved: command.payload.solved, nowMs });
    case "SET_OPENING_SCENE":
      return game({ type: "SET_OPENING_SCENE", actor, runId: command.payload.runId, elapsedMs: command.payload.elapsedMs, nowMs });
    case "COMPLETE_OPENING":
      return game({ type: "COMPLETE_OPENING", actor, runId: command.payload.runId, diagnosticDurationMs: PHASE_DURATIONS_MS.DIAGNOSTIC ?? 0, nowMs });
    case "SKIP_OPENING":
      return game({ type: "SKIP_OPENING", actor, runId: command.payload.runId, diagnosticDurationMs: PHASE_DURATIONS_MS.DIAGNOSTIC ?? 0, nowMs });
    case "RESTART_OPENING":
      return game({ type: "RESTART_OPENING", actor, runId: command.payload.runId, nowMs });
    case "AUDIO_SET_MIX":
      return { kind: "audio", audio: { type: "set-mix", id, mix: { ...command.payload.mix } } };
    case "AUDIO_TEST":
      return { kind: "audio", audio: { type: "test", id, channel: command.payload.channel } };
    case "AUDIO_STOP_ALL":
      return { kind: "audio", audio: { type: "stop-all", id } };
    case "AUDIO_RELEASE":
      return { kind: "audio", audio: { type: "release", id } };
    case "AUDIO_REQUEST_STATUS":
      return { kind: "audio", audio: { type: "request-status", id } };
    case "RESET_SESSION":
      return { kind: "reset-session" };
  }
}

/**
 * Só o comando completo Reiniciar sessão desfaz o pareamento (decisão de 07/12/2026).
 * Pausar, retomar, reiniciar ou pular a abertura, mudar de fase e reiniciar um setor mantêm o controle.
 */
export function invalidatesPairing(type: ControlCommandType): boolean {
  return type === "RESET_SESSION";
}

/**
 * Ações sensíveis, que exigirão protocolo de confirmação explícita no painel (Checkpoint C):
 * destrutivas, irreversíveis ou que mudam quem comanda um setor.
 */
export function requiresConfirmation(command: ControlCommand): boolean {
  switch (command.type) {
    case "RESET_SESSION":
    case "RESET_SECTOR":
    case "SKIP_MISSION":
    case "TRANSFER_LEADER":
    case "PREPARE_DEVICE_TRANSFER":
    case "REMOVE_PARTICIPANT":
    case "COMPLETE_OPENING":
    case "SKIP_OPENING":
    case "RESTART_OPENING":
      return true;
    case "ENTER_PHASE":
      return command.payload.phase === "FINISHED";
    default:
      return false;
  }
}

// ---------------------------------------------------------------------------------------------
// Mensagens de confirmação

export const ACK_DONE_MESSAGE = "Executado pela Estação.";
export const ACK_GENERIC_ERROR = "A Estação não conseguiu executar o comando.";

function clip(message: string): string {
  return message.length <= ACK_MESSAGE_MAX_LENGTH ? message : `${message.slice(0, ACK_MESSAGE_MAX_LENGTH - 1)}…`;
}

/**
 * Mensagem curta para a confirmação de erro. Só as mensagens do domínio (textos fixos em
 * português) passam; qualquer outro erro vira texto genérico, para não vazar detalhes técnicos.
 */
export function ackErrorMessage(error: unknown): string {
  if (error instanceof DomainError) return clip(error.message);
  return ACK_GENERIC_ERROR;
}

export function ackRejectionMessage(message: string): string {
  return clip(message);
}
