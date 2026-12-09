import type { GameCommand, SessionState } from "../domain";
import { ACK_MESSAGE_MAX_LENGTH, canTransition, parseControlDraft, type ControlAck, type ControlCommandDraft, type ControlStatus } from "./controlProtocol";
import {
  adoptSession,
  authorizeStationTransfer,
  closePairing,
  confirmPairing,
  newPairingCode,
  openPairing,
  refusePairing,
  refuseStationTransfer,
  requestPairing,
  requestStationTransfer,
  revokeController,
  type PairingFailure,
  type PairingOffer,
  type PairingRequest,
  type PairingResult,
  type StationTransferRequest,
} from "./pairing";

/**
 * Árvore de uma sessão no Modo Estação (`sessions/$sid/...`) e a gravação atômica da Estação.
 *
 * `commit` aplica tudo ou nada. As condições abaixo são as mesmas que as regras do Firebase vão
 * impor (Checkpoint A4); a implementação em memória serve aos testes e ao ensaio local:
 *
 * 1. só o dono da Estação grava (`writerUid === station.ownerUid`);
 * 2. só a época atual grava (`writeEpoch === station.epoch`) — uma Estação substituída não grava;
 * 2a. a Estação só grava depois de adotar a sessão (`state.adminUid === writerUid`): entre a
 *    autorização da transferência e a adoção, nenhuma fila ou evento pode mudar nada;
 * 3. o estado só avança uma versão por vez a partir da versão lida (`expectedVersion`), e mantém
 *    o mesmo `id` e o `adminUid` da Estação;
 * 4. um pedido já em `done` ou `error` nunca é regravado;
 * 5. o status segue as transições do protocolo; `done` e `error` da fila administrativa exigem
 *    confirmação válida.
 *
 * Como estado e `done` vão juntos, não existe "aplicado sem confirmação" nem "confirmado sem
 * aplicação". `processing` é só informativo.
 */

export interface StationLease {
  ownerUid: string;
  epoch: number;
}

/** Pedido da fila das equipes, no formato que `enqueueTeamCommand` já grava. */
export interface TeamCommandRecord {
  id: string;
  command: GameCommand;
  submittedBy: string;
  /** Carimbo do servidor. */
  submittedAt: number;
  status: ControlStatus;
  error?: string;
  processedAt?: number;
}

export interface SessionSnapshot {
  state: SessionState;
  /** Execução atual; muda a cada Reiniciar sessão. */
  run: string;
  station: StationLease;
  controller: { uid: string; pairedAt?: number } | null;
  /** Código aberto pela Estação; legível só por ela. */
  pairing: PairingOffer | null;
  /** Solicitação única do celular aguardando decisão (ou recusada). */
  pairingRequest: PairingRequest | null;
  /** Pedido de uma Estação nova aguardando o Controle. */
  stationTransfer: StationTransferRequest | null;
  /** Registros crus, como estão no banco; a Estação valida cada um. */
  controlCommands: Record<string, unknown>;
  teamCommands: Record<string, unknown>;
}

export type QueueWrite =
  | { queue: "control"; id: string; status: Exclude<ControlStatus, "pending">; ack?: Omit<ControlAck, "at"> }
  | { queue: "team"; id: string; status: Exclude<ControlStatus, "pending">; error?: string };

export interface AtomicWrite {
  writerUid: string;
  writeEpoch: number;
  /** Novo estado, calculado sobre `expectedVersion`. */
  state?: { expectedVersion: number; next: SessionState };
  /** Reiniciar sessão: estado novo, execução nova, filas apagadas e pareamento desfeito. */
  reset?: { run: string; state: SessionState };
  queue?: QueueWrite;
}

export type CommitFailure = "not-owner" | "stale-epoch" | "awaiting-adoption" | "version-conflict" | "invalid-state" | "missing" | "already-final" | "invalid-transition" | "invalid-ack" | "invalid-write";

export type CommitResult = { ok: true; at: number } | { ok: false; reason: CommitFailure };

export interface SessionStore {
  read(): Promise<SessionSnapshot>;
  commit(write: AtomicWrite): Promise<CommitResult>;
}

type Raw = Record<string, unknown>;

function rawStatus(record: unknown): ControlStatus | null {
  const status = (record as Raw | null)?.status;
  return status === "pending" || status === "processing" || status === "done" || status === "error" ? status : null;
}

export function isOpenRecord(record: unknown): boolean {
  const status = rawStatus(record);
  return status === "pending" || status === "processing";
}

function validAck(ack: Omit<ControlAck, "at"> | undefined, epoch: number): boolean {
  if (!ack) return false;
  if (typeof ack.message !== "string" || ack.message.length === 0 || ack.message.length > ACK_MESSAGE_MAX_LENGTH) return false;
  if (ack.stateVersion !== null && !(Number.isInteger(ack.stateVersion) && ack.stateVersion > 0)) return false;
  return ack.writeEpoch === epoch;
}

/** Verifica todas as condições sem alterar nada. */
export function checkAtomicWrite(snapshot: SessionSnapshot, write: AtomicWrite): CommitFailure | null {
  if (write.writerUid !== snapshot.station.ownerUid) return "not-owner";
  if (write.writeEpoch !== snapshot.station.epoch) return "stale-epoch";
  if (snapshot.state.adminUid !== write.writerUid) return "awaiting-adoption";
  if (write.state && write.reset) return "invalid-write";
  if (write.reset && write.queue?.queue !== "control") return "invalid-write";

  if (write.state) {
    const { expectedVersion, next } = write.state;
    if (expectedVersion !== snapshot.state.version) return "version-conflict";
    if (next.version !== expectedVersion + 1 || next.id !== snapshot.state.id || next.adminUid !== snapshot.station.ownerUid) return "invalid-state";
  }
  if (write.reset) {
    const { run, state } = write.reset;
    if (!run || run === snapshot.run || state.version !== 1 || state.id !== snapshot.state.id || state.adminUid !== snapshot.station.ownerUid) return "invalid-state";
  }

  if (write.queue) {
    const records = write.queue.queue === "control" ? snapshot.controlCommands : snapshot.teamCommands;
    const current = records[write.queue.id];
    if (current === undefined) return "missing";
    const status = rawStatus(current);
    if (status === "done" || status === "error") return "already-final";
    if (!status || !canTransition(status, write.queue.status)) return "invalid-transition";
    const terminal = write.queue.status === "done" || write.queue.status === "error";
    if (write.queue.queue === "control") {
      if (terminal && !validAck(write.queue.ack, write.writeEpoch)) return "invalid-ack";
      if (!terminal && write.queue.ack) return "invalid-ack";
    }
    // Estado novo só acompanha uma conclusão; erro e "executando" nunca mudam o jogo.
    if ((write.state || write.reset) && write.queue.status !== "done") return "invalid-write";
  }
  return null;
}

/** Aplica a gravação já verificada sobre uma cópia do instantâneo. */
export function applyAtomicWrite(snapshot: SessionSnapshot, write: AtomicWrite, at: number): SessionSnapshot {
  const next = structuredClone(snapshot);
  if (write.state) next.state = structuredClone(write.state.next);
  if (write.reset) {
    const kept = write.queue ? next.controlCommands[write.queue.id] : undefined;
    next.state = structuredClone(write.reset.state);
    next.run = write.reset.run;
    next.controller = null;
    next.pairing = null;
    next.pairingRequest = null;
    next.stationTransfer = null;
    next.controlCommands = kept === undefined ? {} : { [write.queue!.id]: kept };
    next.teamCommands = {};
  }
  if (write.queue) {
    const queue = write.queue;
    const records = queue.queue === "control" ? next.controlCommands : next.teamCommands;
    const record: Raw = { ...(records[queue.id] as Raw), status: queue.status };
    if (queue.queue === "control" && queue.ack) record.ack = { ...queue.ack, at };
    if (queue.queue === "team") {
      if (queue.status === "done" || queue.status === "error") record.processedAt = at;
      if (queue.error) record.error = queue.error;
    }
    records[queue.id] = record;
  }
  return next;
}

export type PairingOutcome<T = void> = { ok: true; value: T } | { ok: false; reason: PairingFailure; message: string };

interface StationCaller {
  by: string;
  epoch: number;
}

/** Operações de pareamento e transferência, cada uma atômica e com o relógio do servidor. */
export interface PairingOperations {
  open(caller: StationCaller, code?: string): Promise<PairingOutcome<PairingOffer>>;
  close(caller: StationCaller): Promise<PairingOutcome>;
  confirm(caller: StationCaller): Promise<PairingOutcome<{ uid: string }>>;
  refuse(caller: StationCaller): Promise<PairingOutcome>;
  revoke(caller: StationCaller): Promise<PairingOutcome>;
  /** `uid` é o da autenticação; o celular fornece só o código e um aleatório. */
  request(caller: { uid: string; code: string; nonce: string }): Promise<PairingOutcome<PairingRequest>>;
  requestTransfer(caller: { uid: string; nonce: string }): Promise<PairingOutcome<StationTransferRequest>>;
  authorizeTransfer(caller: { uid: string }): Promise<PairingOutcome<{ epoch: number }>>;
  refuseTransfer(caller: { uid: string }): Promise<PairingOutcome>;
  adopt(caller: StationCaller): Promise<PairingOutcome<{ version: number }>>;
}

export interface MemorySessionStore extends SessionStore {
  /** Cópia síncrona, para inspeção nos testes. */
  peek(): SessionSnapshot;
  /** Pedido do Controle, com as regras de formato da fila (A1), sem conferir quem envia (testes). */
  submitControl(draft: ControlCommandDraft): Promise<"created" | "duplicate">;
  /**
   * Pedido do Controle como as regras do Firebase vão exigir: só o controle pareado, em nome
   * próprio, na época e na execução atuais. Antes da confirmação no Mac, o celular não cria nada.
   */
  submitControlAs(authUid: string, draft: ControlCommandDraft): Promise<"created" | "duplicate" | "denied">;
  pair: PairingOperations;
  /** Pedido de equipe, no formato de `enqueueTeamCommand`. */
  submitTeam(entry: { id: string; command: GameCommand; submittedBy: string }): Promise<"created" | "duplicate">;
  /** Grava um registro cru, simulando dado malformado que escapou das regras. */
  putRaw(queue: "control" | "team", id: string, record: unknown): void;
  /** Troca de dono ou de época (o fluxo explícito de recuperação vem no A3). */
  setStation(lease: StationLease): void;
  setController(uid: string | null): void;
  /** Quantas gravações atômicas foram aceitas. */
  commits(): number;
}

export function createMemorySessionStore(initial: { state: SessionState; run: string; station: StationLease; controller?: { uid: string } | null }, options: { now?: () => number } = {}): MemorySessionStore {
  const now = options.now ?? Date.now;
  let snapshot: SessionSnapshot = {
    state: structuredClone(initial.state),
    run: initial.run,
    station: { ...initial.station },
    controller: initial.controller ? { ...initial.controller } : null,
    pairing: null,
    pairingRequest: null,
    stationTransfer: null,
    controlCommands: {},
    teamCommands: {},
  };
  let accepted = 0;
  // Cede a vez a cada operação, para que processadoras concorrentes se intercalem como na rede.
  const yieldTurn = () => Promise.resolve();

  /** Executa uma operação pura de pareamento sobre o instantâneo atual e grava tudo de uma vez. */
  const atomically = async <T>(operation: (current: SessionSnapshot, now: number) => PairingResult<T>): Promise<PairingOutcome<T>> => {
    await yieldTurn();
    const result = operation(snapshot, now());
    if (!result.ok) return result;
    snapshot = structuredClone(result.next);
    accepted += 1;
    return { ok: true, value: result.value };
  };

  const pair: PairingOperations = {
    open: (caller, code = newPairingCode()) => atomically((current, at) => openPairing(current, { ...caller, now: at }, code)),
    close: (caller) => atomically((current, at) => closePairing(current, { ...caller, now: at })),
    confirm: (caller) => atomically((current, at) => confirmPairing(current, { ...caller, now: at })),
    refuse: (caller) => atomically((current, at) => refusePairing(current, { ...caller, now: at })),
    revoke: (caller) => atomically((current, at) => revokeController(current, { ...caller, now: at })),
    request: (caller) => atomically((current, at) => requestPairing(current, { ...caller, now: at })),
    requestTransfer: (caller) => atomically((current, at) => requestStationTransfer(current, { ...caller, now: at })),
    authorizeTransfer: (caller) => atomically((current, at) => authorizeStationTransfer(current, { ...caller, now: at })),
    refuseTransfer: (caller) => atomically((current) => refuseStationTransfer(current, caller)),
    adopt: (caller) => atomically((current, at) => adoptSession(current, { ...caller, now: at })),
  };

  return {
    async read() {
      await yieldTurn();
      return structuredClone(snapshot);
    },
    async commit(write) {
      await yieldTurn();
      const failure = checkAtomicWrite(snapshot, write);
      if (failure) return { ok: false, reason: failure };
      const at = now();
      snapshot = applyAtomicWrite(snapshot, write, at);
      accepted += 1;
      return { ok: true, at };
    },
    peek: () => structuredClone(snapshot),
    async submitControl(draft) {
      await yieldTurn();
      const parsed = parseControlDraft(draft);
      if (!parsed.ok) throw new Error(parsed.message);
      if (snapshot.controlCommands[parsed.value.id] !== undefined) return "duplicate";
      snapshot = { ...snapshot, controlCommands: { ...snapshot.controlCommands, [parsed.value.id]: { ...structuredClone(parsed.value), createdAt: now(), status: "pending" } } };
      return "created";
    },
    async submitControlAs(authUid, draft) {
      await yieldTurn();
      const allowed = snapshot.controller?.uid === authUid && draft.by === authUid && draft.epoch === snapshot.station.epoch && draft.run === snapshot.run;
      if (!allowed) return "denied";
      const parsed = parseControlDraft(draft);
      if (!parsed.ok) return "denied";
      if (snapshot.controlCommands[parsed.value.id] !== undefined) return "duplicate";
      snapshot = { ...snapshot, controlCommands: { ...snapshot.controlCommands, [parsed.value.id]: { ...structuredClone(parsed.value), createdAt: now(), status: "pending" } } };
      return "created";
    },
    pair,
    async submitTeam(entry) {
      await yieldTurn();
      if (snapshot.teamCommands[entry.id] !== undefined) return "duplicate";
      const record: TeamCommandRecord = { id: entry.id, command: structuredClone(entry.command), submittedBy: entry.submittedBy, submittedAt: now(), status: "pending" };
      snapshot = { ...snapshot, teamCommands: { ...snapshot.teamCommands, [entry.id]: record } };
      return "created";
    },
    putRaw(queue, id, record) {
      const key = queue === "control" ? "controlCommands" : "teamCommands";
      snapshot = { ...snapshot, [key]: { ...snapshot[key], [id]: structuredClone(record) } };
    },
    setStation(lease) {
      snapshot = { ...snapshot, station: { ...lease } };
    },
    setController(uid) {
      snapshot = { ...snapshot, controller: uid ? { uid } : null };
    },
    commits: () => accepted,
  };
}
