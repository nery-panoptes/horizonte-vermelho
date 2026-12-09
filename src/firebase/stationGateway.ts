import {
  equalTo,
  get,
  onDisconnect,
  onValue,
  orderByChild,
  query,
  ref,
  remove,
  serverTimestamp,
  set,
  update,
  type Database,
  type Unsubscribe,
} from "firebase/database";
import { createInitialSession, type GameCommand, type SessionState } from "../domain";
import type { DisplayAudioStatus } from "../audio/audioLink";
import { isControlCommandId, parseControlDraft, type ControlCommandDraft } from "../remote/controlProtocol";
import {
  adoptSession,
  closePairing,
  confirmPairing,
  isValidIdentity,
  newPairingCode,
  openPairing,
  PAIRING_MESSAGES,
  PAIRING_TTL_MS,
  refusePairing,
  revokeController,
  TRANSFER_TTL_MS,
  verificationDigits,
  type ControlPairingView,
  type PairingFailure,
  type PairingOffer,
  type PairingRequest,
  type PairingResult,
  type StationTransferRequest,
} from "../remote/pairing";
import {
  checkAtomicWrite,
  isOpenRecord,
  type AtomicWrite,
  type CommitFailure,
  type CommitResult,
  type PairingOperations,
  type PairingOutcome,
  type SessionSnapshot,
  type SessionStore,
} from "../remote/sessionStore";
import { createStationProcessor, type StationEffects, type StationProcessor } from "../remote/stationProcessor";
import { hydrateRemoteSession } from "./hydrate";

/**
 * Gateway Firebase do Modo Estação (contrato 13, Checkpoint A4).
 *
 * Implementa sobre o Realtime Database o mesmo `SessionStore` que a processadora usa em memória:
 * - `read` lê a sessão inteira de uma vez (só a Estação pode), um instantâneo consistente;
 * - `commit` vira uma única atualização multi-caminho, sempre com `station/lastWrite`
 *   (época + carimbo do servidor), que as regras exigem para saber a época de quem grava;
 * - recusa das regras é diagnosticada relendo a sessão e aplicando `checkAtomicWrite`, para a
 *   processadora decidir entre tentar de novo, esperar a adoção ou se declarar substituída.
 *
 * Também oferece pareamento, transferência, filas, sinais da Estação e presença. O banco é sempre
 * injetado: nada aqui lê variáveis de ambiente, então os testes usam só o emulador.
 */

export const INITIAL_EPOCH = 1;
/** Folga para o relógio estimado do servidor não ultrapassar o limite das regras. */
const DEADLINE_MARGIN_MS = 3_000;

type Raw = Record<string, unknown>;

export type SubmitResult = "created" | "duplicate" | "denied";

export interface StationGatewayOptions {
  db: Database;
  sessionId: string;
  /** UID autenticado desta conexão (o mesmo do token). */
  uid: string;
  /** Relógio estimado do servidor; padrão: `.info/serverTimeOffset` acompanhado pelo gateway. */
  serverNow?: () => number;
}

export interface ReadySignal {
  status: "booting" | "ready" | "degraded";
  note?: string;
}

export interface AudioSignal extends Omit<DisplayAudioStatus, "kind" | "sentAtMs"> {
  unlocked: boolean;
  note?: string;
}

export interface LastReset {
  commandId: string;
  by: string;
  run: string;
  at: number;
  message: string;
  stateVersion: number;
  writeEpoch: number;
}

export interface StationGateway extends SessionStore {
  readonly sessionId: string;
  readonly uid: string;
  serverNow(): number;
  /** Cria a sessão com esta conta como Estação (época 1). Falha se a sessão já existir. */
  createSession(run?: string): Promise<{ ok: true; state: SessionState; run: string } | { ok: false }>;
  pair: PairingOperations;
  /** Pedido do Controle pareado. */
  submitControl(draft: ControlCommandDraft): Promise<SubmitResult>;
  /** Pedido de equipe; `submittedBy` é sempre o UID desta conexão. */
  submitTeam(entry: { id: string; command: GameCommand }): Promise<SubmitResult>;
  /**
   * Aguarda a Estação concluir um pedido deste terminal. A fila do celular usa esta confirmação
   * para não enviar `ADD_PARTICIPANT` antes de `REGISTER_LEADER` ter sido aplicado no estado.
   */
  waitTeamCommand(id: string, timeoutMs?: number): Promise<"done" | "error">;
  heartbeat(epoch: number): Promise<boolean>;
  setReady(epoch: number, signal: ReadySignal): Promise<boolean>;
  setAudioStatus(epoch: number, signal: AudioSignal): Promise<boolean>;
  /** Presença deste aparelho, com remoção automática ao desconectar. */
  connectPresence(role: "station" | "control" | "team" | "display", sectorId?: string): Promise<() => Promise<void>>;
  subscribeSession(listener: (snapshot: SessionSnapshot) => void, onError?: (error: Error) => void): Unsubscribe;
  subscribeState(listener: (state: SessionState) => void, onError?: (error: Error) => void): Unsubscribe;
  subscribeAudioStatus(listener: (status: DisplayAudioStatus | null) => void, onError?: (error: Error) => void): Unsubscribe;
  /** Só os pedidos do próprio Controle, com as confirmações. */
  subscribeOwnControlCommands(listener: (records: Record<string, unknown>) => void, onError?: (error: Error) => void): Unsubscribe;
  readLastReset(): Promise<LastReset | null>;
  /** Situação deste celular no pareamento, sem expor outro aparelho. */
  readControlPairingView(): Promise<ControlPairingView>;
  /** Para de acompanhar o relógio do servidor. */
  dispose(): void;
}

export function isPermissionDenied(error: unknown): boolean {
  const code = (error as { code?: unknown } | null)?.code;
  const message = error instanceof Error ? error.message : String(error);
  return code === "PERMISSION_DENIED" || /permission[_ ]denied/i.test(message);
}

/** Remove `undefined` (o Realtime Database recusa) mantendo a forma do objeto. */
function clean<T>(value: T): T {
  return JSON.parse(JSON.stringify(value)) as T;
}

function asRecord(value: unknown): Raw {
  return value && typeof value === "object" && !Array.isArray(value) ? (value as Raw) : {};
}

function num(value: unknown): number {
  return typeof value === "number" ? value : Number.NaN;
}

/** Converte a árvore crua da sessão no instantâneo do modelo (A2/A3). */
export function toSessionSnapshot(raw: unknown): SessionSnapshot | null {
  const tree = asRecord(raw);
  if (!tree.state || typeof tree.run !== "string") return null;
  const station = asRecord(tree.station);
  const lease = asRecord(station.lease);
  const pairing = asRecord(tree.pairing);
  const request = asRecord(pairing.request);
  const controller = asRecord(tree.controller);
  const transfer = asRecord(station.transfer);
  return {
    state: hydrateRemoteSession(tree.state as SessionState),
    run: tree.run,
    station: { ownerUid: String(lease.ownerUid ?? ""), epoch: num(lease.epoch) },
    controller: typeof controller.uid === "string" ? { uid: controller.uid, pairedAt: num(controller.pairedAt) } : null,
    pairing: typeof pairing.code === "string" ? { code: pairing.code, openedAt: num(pairing.openedAt), expiresAt: num(pairing.expiresAt), epoch: num(pairing.epoch), run: String(pairing.run) } : null,
    pairingRequest: typeof request.uid === "string"
      ? { uid: request.uid, nonce: String(request.nonce), at: num(request.at), expiresAt: num(request.expiresAt), epoch: num(request.epoch), status: request.status === "refused" ? "refused" : "waiting" }
      : null,
    stationTransfer: typeof transfer.uid === "string"
      ? { uid: transfer.uid, nonce: String(transfer.nonce), at: num(transfer.at), expiresAt: num(transfer.expiresAt), fromEpoch: num(transfer.fromEpoch), controllerPairedAt: typeof transfer.controllerPairedAt === "number" ? transfer.controllerPairedAt : null }
      : null,
    controlCommands: asRecord(tree.controlCommands),
    teamCommands: asRecord(tree.commands),
  };
}

function newRunId(): string {
  const bytes = new Uint8Array(9);
  globalThis.crypto.getRandomValues(bytes);
  return `run-${Array.from(bytes, (byte) => byte.toString(16).padStart(2, "0")).join("")}`;
}

function failure(reason: PairingFailure): { ok: false; reason: PairingFailure; message: string } {
  return { ok: false, reason, message: PAIRING_MESSAGES[reason] };
}

export function createStationGateway(options: StationGatewayOptions): StationGateway {
  const { db, sessionId, uid } = options;
  const base = `sessions/${sessionId}`;
  const path = (relative: string) => ref(db, `${base}/${relative}`);
  let offset = 0;
  const stopOffset = options.serverNow ? () => undefined : onValue(ref(db, ".info/serverTimeOffset"), (snapshot) => {
    offset = typeof snapshot.val() === "number" ? snapshot.val() : 0;
  });
  const serverNow = options.serverNow ?? (() => Date.now() + offset);

  const lastWrite = (epoch: number) => ({ [`${base}/station/lastWrite`]: { epoch, at: serverTimestamp() } });

  const tryUpdate = async (updates: Raw): Promise<boolean> => {
    try {
      await update(ref(db), updates);
      return true;
    } catch (error) {
      if (isPermissionDenied(error)) return false;
      throw error;
    }
  };

  const readValue = async (relative: string): Promise<unknown> => {
    try {
      return (await get(path(relative))).val();
    } catch (error) {
      if (isPermissionDenied(error)) return undefined;
      throw error;
    }
  };

  const waitTeamCommand = (id: string, timeoutMs = 20_000): Promise<"done" | "error"> => new Promise((resolve, reject) => {
    const statusRef = path(`commands/${id}/status`);
    let settled = false;
    let unsubscribe: Unsubscribe = () => undefined;
    const finish = (callback: () => void) => {
      if (settled) return;
      settled = true;
      globalThis.clearTimeout(timer);
      unsubscribe();
      callback();
    };
    const timer = globalThis.setTimeout(() => finish(() => reject(new Error("A Estação demorou para confirmar o pedido da equipe."))), timeoutMs);
    unsubscribe = onValue(statusRef, (snapshot) => {
      const status = snapshot.val();
      if (status === "done" || status === "error") finish(() => resolve(status));
    }, (error) => finish(() => reject(error)));
  });

  /**
   * Instantâneo da sessão. Quem não é a Estação não lê a sessão inteira: recebe só o que é
   * público (Estação, execução e estado), o bastante para a processadora se ver substituída.
   */
  const read = async (): Promise<SessionSnapshot> => {
    try {
      const snapshot = toSessionSnapshot((await get(ref(db, base))).val());
      if (!snapshot) throw new Error("Sessão inexistente.");
      return snapshot;
    } catch (error) {
      if (!isPermissionDenied(error)) throw error;
      const [lease, run, state] = await Promise.all([readValue("station/lease"), readValue("run"), readValue("state")]);
      const snapshot = toSessionSnapshot({ state, run, station: { lease } });
      if (!snapshot) throw new Error("Sessão inexistente.");
      return snapshot;
    }
  };

  /** Explica uma gravação recusada pelas regras com o mesmo modelo da memória. */
  const diagnose = async (write: AtomicWrite): Promise<CommitFailure> => {
    const snapshot = await read();
    // Sem explicação no modelo, a causa provável é corrida com outra gravação: reler e tentar de novo.
    return checkAtomicWrite(snapshot, write) ?? "version-conflict";
  };

  const commit = async (write: AtomicWrite): Promise<CommitResult> => {
    const updates: Raw = { ...lastWrite(write.writeEpoch) };
    try {
      if (write.state) updates[`${base}/state`] = clean(write.state.next);
      if (write.reset) {
        const queue = write.queue;
        if (!queue || queue.queue !== "control" || queue.status !== "done" || !queue.ack) return { ok: false, reason: "invalid-write" };
        const by = await readValue(`controlCommands/${queue.id}/by`);
        if (typeof by !== "string") return { ok: false, reason: await diagnose(write) };
        Object.assign(updates, {
          [`${base}/state`]: clean(write.reset.state),
          [`${base}/run`]: write.reset.run,
          [`${base}/controller`]: null,
          [`${base}/pairing`]: null,
          [`${base}/station/transfer`]: null,
          [`${base}/controlCommands`]: null,
          [`${base}/commands`]: null,
          // A confirmação do reinício fica legível por quem pediu, que deixa de ser o Controle.
          [`${base}/station/lastReset`]: { commandId: queue.id, by, run: write.reset.run, at: serverTimestamp(), message: queue.ack.message, stateVersion: queue.ack.stateVersion, writeEpoch: queue.ack.writeEpoch },
        });
      } else if (write.queue) {
        const queue = write.queue;
        if (queue.queue === "control") {
          updates[`${base}/controlCommands/${queue.id}/status`] = queue.status;
          if (queue.ack) updates[`${base}/controlCommands/${queue.id}/ack`] = clean({ message: queue.ack.message, stateVersion: queue.ack.stateVersion ?? undefined, writeEpoch: queue.ack.writeEpoch, at: serverTimestamp() });
        } else {
          updates[`${base}/commands/${queue.id}/status`] = queue.status;
          if (queue.status === "done" || queue.status === "error") updates[`${base}/commands/${queue.id}/processedAt`] = serverTimestamp();
          if (queue.error) updates[`${base}/commands/${queue.id}/error`] = queue.error;
        }
      }
    } catch (error) {
      if (isPermissionDenied(error)) return { ok: false, reason: await diagnose(write) };
      throw error;
    }
    if (await tryUpdate(updates)) return { ok: true, at: serverNow() };
    return { ok: false, reason: await diagnose(write) };
  };

  // -------------------------------------------------------------------------------------------
  // Pareamento e transferência

  /** Operação da Estação: decide com o modelo puro e grava só o que mudou, numa gravação. */
  const stationOperation = async <T>(
    epoch: number,
    decide: (snapshot: SessionSnapshot, now: number) => PairingResult<T>,
    translate: (result: { next: SessionSnapshot; value: T }, snapshot: SessionSnapshot) => { updates: Raw; value: T },
  ): Promise<PairingOutcome<T>> => {
    const snapshot = await read();
    const decided = decide(snapshot, serverNow());
    if (!decided.ok) return decided;
    const { updates, value } = translate(decided, snapshot);
    if (await tryUpdate({ ...updates, ...lastWrite(epoch) })) return { ok: true, value };
    // Recusa das regras: reavalia com a sessão atual para dar a mensagem certa.
    const again = decide(await read(), serverNow());
    return again.ok ? failure("notOwner") : again;
  };

  const pair: PairingOperations = {
    open: (caller, code = newPairingCode()) => stationOperation(caller.epoch, (snapshot, now) => openPairing(snapshot, { ...caller, now }, code), ({ value }) => {
      const offer: PairingOffer = { ...value, expiresAt: value.openedAt + PAIRING_TTL_MS - DEADLINE_MARGIN_MS };
      return {
        updates: { [`${base}/pairing`]: { code: offer.code, openedAt: serverTimestamp(), expiresAt: offer.expiresAt, epoch: offer.epoch, run: offer.run }, [`${base}/station/transfer`]: null },
        value: offer,
      };
    }),
    close: (caller) => stationOperation(caller.epoch, (snapshot, now) => closePairing(snapshot, { ...caller, now }), () => ({ updates: { [`${base}/pairing`]: null }, value: undefined })),
    confirm: (caller) => stationOperation(caller.epoch, (snapshot, now) => confirmPairing(snapshot, { ...caller, now }), ({ value }) => ({
      updates: { [`${base}/controller`]: { uid: value.uid, pairedAt: serverTimestamp() }, [`${base}/pairing`]: null, [`${base}/station/transfer`]: null },
      value,
    })),
    refuse: (caller) => stationOperation(caller.epoch, (snapshot, now) => refusePairing(snapshot, { ...caller, now }), () => ({
      updates: Object.fromEntries([
        ...["code", "openedAt", "expiresAt", "epoch", "run"].map((field) => [`${base}/pairing/${field}`, null]),
        [`${base}/pairing/request/status`, "refused"],
        [`${base}/pairing/request/code`, null],
      ]),
      value: undefined,
    })),
    revoke: (caller) => stationOperation(caller.epoch, (snapshot, now) => revokeController(snapshot, { ...caller, now }), (_result, snapshot) => {
      const updates: Raw = { [`${base}/controller`]: null, [`${base}/pairing`]: null, [`${base}/station/transfer`]: null };
      // Pedidos abertos falham junto, mas só depois da adoção: antes dela nenhuma fila anda.
      if (snapshot.state.adminUid === caller.by) {
        for (const [id, record] of Object.entries(snapshot.controlCommands)) {
          if (!isOpenRecord(record) || !isControlCommandId(id)) continue;
          updates[`${base}/controlCommands/${id}/status`] = "error";
          updates[`${base}/controlCommands/${id}/ack`] = { at: serverTimestamp(), message: PAIRING_MESSAGES.revoked, writeEpoch: caller.epoch };
        }
      }
      return { updates, value: undefined };
    }),
    adopt: (caller) => stationOperation(caller.epoch, (snapshot, now) => adoptSession(snapshot, { ...caller, now }), ({ next, value }, snapshot) => {
      const event = next.state.events[next.state.events.length - 1];
      return {
        updates: {
          [`${base}/state/adminUid`]: next.state.adminUid,
          [`${base}/state/version`]: next.state.version,
          [`${base}/state/events/${event.id}`]: clean(event),
        },
        value,
      };
    }),

    async request(caller) {
      if (!isValidIdentity(caller.uid)) return failure("invalidIdentity");
      const [expiresAt, lease, pairedAt] = await Promise.all([readValue("pairing/expiresAt"), readValue("station/lease"), readValue("controller/pairedAt")]);
      const epoch = num(asRecord(lease).epoch);
      const record = { uid: caller.uid, nonce: caller.nonce, at: serverTimestamp(), expiresAt, epoch, status: "waiting", code: caller.code };
      const written = typeof expiresAt === "number" && (await tryUpdate({ [`${base}/pairing/request`]: record }));
      const own = asRecord(await readValue("pairing/request"));
      if (own.uid === caller.uid && own.status === "waiting") {
        return { ok: true, value: { uid: caller.uid, nonce: String(own.nonce), at: num(own.at), expiresAt: num(own.expiresAt), epoch: num(own.epoch), status: "waiting" } satisfies PairingRequest };
      }
      if (written) return failure("noOffer");
      if (asRecord(lease).ownerUid === caller.uid) return failure("stationCannotPair");
      if (typeof pairedAt === "number") return failure("alreadyPaired");
      if (typeof expiresAt === "number" && serverNow() >= expiresAt) return failure("expired");
      // Código errado, já usado ou outro aparelho na vez: as regras não dizem qual.
      return failure("noOffer");
    },

    async requestTransfer(caller) {
      if (!isValidIdentity(caller.uid)) return failure("invalidIdentity");
      const [lease, pairedAt] = await Promise.all([readValue("station/lease"), readValue("controller/pairedAt")]);
      const leaseRecord = asRecord(lease);
      if (leaseRecord.ownerUid === caller.uid) return failure("sameStation");
      if (typeof pairedAt !== "number") return failure("transferNeedsController");
      const now = serverNow();
      const request = { uid: caller.uid, nonce: caller.nonce, at: serverTimestamp(), expiresAt: now + TRANSFER_TTL_MS - DEADLINE_MARGIN_MS, fromEpoch: num(leaseRecord.epoch), controllerPairedAt: pairedAt };
      await tryUpdate({ [`${base}/station/transfer`]: request });
      const own = asRecord(await readValue("station/transfer"));
      if (own.uid === caller.uid && num(own.fromEpoch) === num(leaseRecord.epoch)) {
        return { ok: true, value: { uid: caller.uid, nonce: String(own.nonce), at: num(own.at), expiresAt: num(own.expiresAt), fromEpoch: num(own.fromEpoch), controllerPairedAt: num(own.controllerPairedAt) } satisfies StationTransferRequest };
      }
      return failure("transferPending");
    },

    async authorizeTransfer(caller) {
      const [transferRaw, lease, controllerRaw] = await Promise.all([readValue("station/transfer"), readValue("station/lease"), readValue("controller")]);
      const controller = asRecord(controllerRaw);
      if (controller.uid !== caller.uid) return failure("notController");
      const transfer = asRecord(transferRaw);
      const epoch = num(asRecord(lease).epoch);
      if (typeof transfer.uid !== "string" || num(transfer.fromEpoch) !== epoch || transfer.controllerPairedAt !== controller.pairedAt) return failure("noTransfer");
      if (serverNow() >= num(transfer.expiresAt)) return failure("transferExpired");
      const next = epoch + 1;
      const written = await tryUpdate({ [`${base}/station/lease`]: { ownerUid: transfer.uid, epoch: next }, [`${base}/station/transfer`]: null, [`${base}/pairing`]: null });
      return written ? { ok: true, value: { epoch: next } } : failure("transferExpired");
    },

    async refuseTransfer(caller) {
      const controller = asRecord(await readValue("controller"));
      if (controller.uid !== caller.uid) return failure("notController");
      if (!(await readValue("station/transfer"))) return failure("noTransfer");
      return (await tryUpdate({ [`${base}/station/transfer`]: null })) ? { ok: true, value: undefined } : failure("notController");
    },
  };

  // -------------------------------------------------------------------------------------------
  // Filas

  const submitControl = async (draft: ControlCommandDraft): Promise<SubmitResult> => {
    const parsed = parseControlDraft(draft);
    if (!parsed.ok) return "denied";
    const record = clean({ ...parsed.value, createdAt: serverTimestamp(), status: "pending" });
    if (await tryUpdate({ [`${base}/controlCommands/${parsed.value.id}`]: record })) return "created";
    return (await readValue(`controlCommands/${parsed.value.id}/id`)) === parsed.value.id ? "duplicate" : "denied";
  };

  const submitTeam = async (entry: { id: string; command: GameCommand }): Promise<SubmitResult> => {
    const record = clean({ id: entry.id, command: entry.command, submittedBy: uid, submittedAt: serverTimestamp(), status: "pending" });
    if (await tryUpdate({ [`${base}/commands/${entry.id}`]: record })) return "created";
    return (await readValue(`commands/${entry.id}/id`)) === entry.id ? "duplicate" : "denied";
  };

  // -------------------------------------------------------------------------------------------
  // Sinais e presença

  const signal = (epoch: number, node: "heartbeatAt" | "ready" | "audio", value: unknown) => tryUpdate({ ...lastWrite(epoch), [`${base}/station/${node}`]: value });

  const connectPresence: StationGateway["connectPresence"] = async (role, sectorId) => {
    const presence = path(`presence/${uid}`);
    const entry = (online: boolean) => clean({ role, sectorId: role === "team" ? sectorId : undefined, online, lastSeen: serverTimestamp() });
    await set(presence, entry(true));
    await onDisconnect(presence).set(entry(false));
    return async () => {
      await onDisconnect(presence).cancel();
      await remove(presence);
    };
  };

  return {
    sessionId,
    uid,
    serverNow,
    read,
    commit,
    async createSession(run = newRunId()) {
      const state = createInitialSession(sessionId, uid);
      const created = await tryUpdate({
        [`${base}/state`]: clean(state),
        [`${base}/run`]: run,
        [`${base}/station/lease`]: { ownerUid: uid, epoch: INITIAL_EPOCH },
        ...lastWrite(INITIAL_EPOCH),
      });
      return created ? { ok: true, state, run } : { ok: false };
    },
    pair,
    submitControl,
    submitTeam,
    waitTeamCommand,
    heartbeat: (epoch) => signal(epoch, "heartbeatAt", serverTimestamp()),
    setReady: (epoch, ready) => signal(epoch, "ready", clean({ epoch, at: serverTimestamp(), ...ready })),
    setAudioStatus: (epoch, audio) => signal(epoch, "audio", clean({ epoch, at: serverTimestamp(), ...audio })),
    connectPresence,
    subscribeSession(listener, onError) {
      return onValue(ref(db, base), (snapshot) => {
        const value = toSessionSnapshot(snapshot.val());
        if (value) listener(value);
      }, (error) => onError?.(error));
    },
    subscribeState(listener, onError) {
      return onValue(path("state"), (snapshot) => {
        if (snapshot.exists()) listener(hydrateRemoteSession(snapshot.val() as SessionState));
      }, (error) => onError?.(error));
    },
    subscribeAudioStatus(listener, onError) {
      return onValue(path("station/audio"), (snapshot) => {
        if (!snapshot.exists()) {
          listener(null);
          return;
        }
        const value = asRecord(snapshot.val());
        const mix = asRecord(value.mix);
        listener({
          kind: "status",
          status: (["locked", "loading", "running", "suspended", "unsupported"] as const).includes(value.status as never) ? value.status as DisplayAudioStatus["status"] : "locked",
          silentByChoice: value.silentByChoice === true,
          mix: {
            master: num(mix.master),
            ambience: num(mix.ambience),
            effects: num(mix.effects),
            alarms: num(mix.alarms),
            phi: num(mix.phi),
            muted: mix.muted === true,
            phiMode: (["normal", "reduced", "off"] as const).includes(mix.phiMode as never) ? mix.phiMode as "normal" | "reduced" | "off" : "normal",
          },
          paused: value.paused === true,
          halted: value.halted === true,
          finished: value.finished === true,
          missingAssets: typeof value.missingAssets === "number" ? value.missingAssets : 0,
          sentAtMs: typeof value.at === "number" ? value.at : 0,
        });
      }, (error) => onError?.(error));
    },
    subscribeOwnControlCommands(listener, onError) {
      return onValue(query(path("controlCommands"), orderByChild("by"), equalTo(uid)), (snapshot) => listener(asRecord(snapshot.val())), (error) => onError?.(error));
    },
    async readLastReset() {
      const value = asRecord(await readValue("station/lastReset"));
      return typeof value.commandId === "string" ? (value as unknown as LastReset) : null;
    },
    async readControlPairingView() {
      // Não leia `controller` e `controller/pairedAt` em paralelo. O filho é legível por qualquer
      // usuário autenticado, enquanto o nó completo só é legível pelo próprio Controle. Em uma
      // recarga rápida, as duas leituras sobrepostas podiam alimentar o cache com apenas
      // `pairedAt`; o aparelho mantinha o mesmo UID, mas era classificado como “outro Controle”.
      // Primeiro tentamos reconhecer o próprio vínculo; só depois consultamos o marcador público
      // que permite informar que há outro aparelho pareado.
      let controllerRaw: unknown = null;
      try {
        controllerRaw = await readValue("controller");
      } catch {
        // A recusa é esperada quando outro Controle está pareado; o UID dele não é exposto.
      }
      const controller = asRecord(controllerRaw);
      if (controller.uid === uid) return { kind: "paired" };
      const [pairedAt, requestRaw] = await Promise.all([
        readValue("controller/pairedAt"),
        readValue("pairing/request"),
      ]);
      const request = asRecord(requestRaw);
      if (request.uid === uid) {
        if (request.status === "refused") return { kind: "refused" };
        if (request.status === "waiting") {
          return {
            kind: "waiting",
            digits: verificationDigits({
              purpose: "pairing",
              sessionId,
              epoch: num(request.epoch),
              uid,
              nonce: String(request.nonce),
              at: num(request.at),
            }),
            expiresAt: num(request.expiresAt),
          };
        }
      }
      if (typeof pairedAt === "number") return { kind: "other-controller" };
      return { kind: "unpaired" };
    },
    dispose: () => stopOffset(),
  };
}

// ---------------------------------------------------------------------------------------------
// Execução da Estação

export type StationRuntime =
  | { status: "running"; epoch: number; processor: StationProcessor; pump(): Promise<void>; stop(): void }
  | { status: "superseded"; stop(): void };

export interface StationRuntimeOptions {
  gateway: StationGateway;
  effects?: StationEffects;
  /** Intervalo dos eventos automáticos (fim da abertura, avaliação do contato). */
  tickMs?: number;
  heartbeatMs?: number;
  onSuperseded?: () => void;
  onError?: (error: unknown) => void;
}

/**
 * Liga a Estação: confere que é a dona, adota a sessão se ainda não adotou e só então cria a
 * processadora, que passa a esvaziar as filas a cada mudança e a disparar os eventos automáticos.
 */
export async function startStationRuntime(options: StationRuntimeOptions): Promise<StationRuntime> {
  const { gateway } = options;
  const uid = gateway.uid;
  const onError = options.onError ?? (() => undefined);
  const snapshot = await gateway.read();
  if (snapshot.station.ownerUid !== uid) return { status: "superseded", stop: () => undefined };
  const epoch = snapshot.station.epoch;

  if (snapshot.state.adminUid !== uid) {
    const adopted = await gateway.pair.adopt({ by: uid, epoch });
    if (!adopted.ok && adopted.reason !== "nothingToAdopt") return { status: "superseded", stop: () => undefined };
  }

  const timers: Array<ReturnType<typeof setInterval>> = [];
  let unsubscribe: Unsubscribe = () => undefined;
  let stopped = false;
  const stop = () => {
    if (stopped) return;
    stopped = true;
    timers.forEach((timer) => clearInterval(timer));
    unsubscribe();
  };

  const processor = createStationProcessor({
    store: gateway,
    uid,
    epoch,
    now: gateway.serverNow,
    effects: options.effects,
    onSuperseded: () => {
      stop();
      options.onSuperseded?.();
    },
  });

  let draining: Promise<void> | null = null;
  let again = false;
  const pump = (): Promise<void> => {
    if (stopped) return Promise.resolve();
    if (draining) {
      again = true;
      return draining;
    }
    draining = (async () => {
      try {
        do {
          again = false;
          await processor.drain();
        } while (again && !processor.superseded && !stopped);
      } catch (error) {
        onError(error);
      } finally {
        draining = null;
      }
    })();
    return draining;
  };

  await gateway.heartbeat(epoch);
  await pump();
  if (!stopped) {
    unsubscribe = gateway.subscribeSession(() => void pump(), onError);
    timers.push(setInterval(() => void processor.tick().catch(onError), options.tickMs ?? 250));
    timers.push(setInterval(() => void gateway.heartbeat(epoch).catch(onError), options.heartbeatMs ?? 5_000));
  }
  return { status: "running", epoch, processor, pump, stop };
}
