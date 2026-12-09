import type { SessionState } from "../domain";
import type { SessionSnapshot } from "./sessionStore";

/**
 * Pareamento do Controle com a Estação e transferência de Estação (contrato 13, Checkpoint A3).
 *
 * Fluxo do pareamento:
 * 1. A Estação abre um código de 6 caracteres, de uso único, válido por 120 s pelo relógio do
 *    servidor. O QR leva o código só no fragmento: `/control/:sid#p=CODIGO`.
 * 2. O celular, com seu UID anônimo persistente, faz uma única solicitação. Hora, época e
 *    identidade vêm do servidor e da autenticação, nunca do que o celular escreve.
 * 3. Estação e celular mostram os mesmos três dígitos, derivados da solicitação.
 * 4. Só a Estação confirma ou recusa. Confirmar cria um único Controle e apaga código e QR;
 *    recusar invalida a solicitação e o código.
 *
 * Transferência de Estação: uma Estação nova pede; só o Controle pareado autoriza. A época sobe e
 * a Estação antiga deixa de gravar na hora. Sem Controle, é preciso criar outra sessão.
 *
 * Funções puras sobre o instantâneo da sessão: cada operação devolve o próximo instantâneo inteiro
 * ou uma recusa. O armazenamento aplica o resultado de uma vez (atômico).
 * Nenhuma mensagem expõe UID, código ou detalhes internos.
 */

export const PAIRING_TTL_MS = 120_000;
export const TRANSFER_TTL_MS = 120_000;
export const PAIRING_CODE_LENGTH = 6;
/** Sem 0/O, 1/I/L e outros pares confundíveis em tela de TV. */
export const PAIRING_ALPHABET = "ABCDEFGHJKMNPQRSTUVWXYZ23456789";

export interface PairingOffer {
  code: string;
  /** Carimbos do servidor. */
  openedAt: number;
  expiresAt: number;
  epoch: number;
  run: string;
}

export interface PairingRequest {
  uid: string;
  /** Aleatório do celular; entra nos dígitos de verificação. */
  nonce: string;
  /** Carimbo do servidor. */
  at: number;
  /** Prazo herdado do código, para o celular saber até quando aguardar. */
  expiresAt: number;
  epoch: number;
  status: "waiting" | "refused";
}

export interface StationTransferRequest {
  uid: string;
  nonce: string;
  at: number;
  expiresAt: number;
  /** Época que será substituída. */
  fromEpoch: number;
  /**
   * Vínculo do Controle em vigor quando o pedido foi feito (instante do pareamento). Só esse
   * vínculo autoriza: um Controle pareado depois nunca herda o pedido. Não guarda UID.
   */
  controllerPairedAt: number | null;
}

export interface PairingTree {
  pairing: PairingOffer | null;
  pairingRequest: PairingRequest | null;
  stationTransfer: StationTransferRequest | null;
}

export const PAIRING_MESSAGES = {
  notOwner: "Somente a Estação desta sessão pode fazer isso.",
  alreadyPaired: "Já existe um controle pareado. Revogue-o na Estação antes de parear outro.",
  noOffer: "Código inválido ou já utilizado.",
  badCode: "Código de pareamento inválido.",
  expired: "Código de pareamento vencido. Peça um novo código na Estação.",
  slotTaken: "Outro aparelho já pediu pareamento. Aguarde a decisão na Estação.",
  stationCannotPair: "A própria Estação não pode ser o controle.",
  invalidIdentity: "Não foi possível identificar este aparelho. Recarregue a página e tente de novo.",
  noRequest: "Nenhuma solicitação de pareamento aguardando decisão.",
  expiredBeforeConfirm: "O código venceu antes da confirmação. Abra um novo pareamento.",
  noController: "Nenhum controle pareado com a Estação.",
  transferNeedsController: "Sem controle pareado, não é possível transferir esta sessão. Crie uma nova sessão nesta Estação.",
  transferPending: "Já existe um pedido de transferência aguardando o controle.",
  sameStation: "Esta Estação já é a dona da sessão.",
  notController: "Somente o controle pareado pode autorizar a transferência.",
  noTransfer: "Nenhum pedido de transferência aguardando autorização.",
  transferExpired: "O pedido de transferência venceu. Peça novamente na nova Estação.",
  nothingToAdopt: "Esta Estação já assumiu a sessão.",
  revoked: "Controle revogado pela Estação.",
} as const;

export type PairingFailure = keyof typeof PAIRING_MESSAGES;

export type PairingResult<T = void> = { ok: true; next: SessionSnapshot; value: T } | { ok: false; reason: PairingFailure; message: string };

function fail(reason: PairingFailure): { ok: false; reason: PairingFailure; message: string } {
  return { ok: false, reason, message: PAIRING_MESSAGES[reason] };
}

function done<T>(next: SessionSnapshot, value: T): PairingResult<T> {
  return { ok: true, next, value };
}

// ---------------------------------------------------------------------------------------------
// Código, QR e dígitos

export function newPairingCode(randomBytes: (length: number) => Uint8Array = defaultRandomBytes): string {
  // Rejeição por amostragem: evita viés do módulo sobre 31 símbolos.
  const limit = 256 - (256 % PAIRING_ALPHABET.length);
  let code = "";
  while (code.length < PAIRING_CODE_LENGTH) {
    for (const byte of randomBytes(PAIRING_CODE_LENGTH * 2)) {
      if (byte < limit && code.length < PAIRING_CODE_LENGTH) code += PAIRING_ALPHABET[byte % PAIRING_ALPHABET.length];
    }
  }
  return code;
}

export function isPairingCode(value: unknown): value is string {
  return typeof value === "string" && value.length === PAIRING_CODE_LENGTH && [...value].every((char) => PAIRING_ALPHABET.includes(char));
}

/**
 * Identidade autenticada estruturalmente válida: texto não vazio, sem espaços nem caracteres
 * proibidos em chaves do Realtime Database. No A4 ela vem da autenticação; a checagem fica mesmo
 * assim, como defesa.
 */
export function isValidIdentity(value: unknown): value is string {
  return typeof value === "string" && value.length > 0 && value.length <= 128 && !/[\s.#$/[\]]/.test(value);
}

function defaultRandomBytes(length: number): Uint8Array {
  const bytes = new Uint8Array(length);
  globalThis.crypto.getRandomValues(bytes);
  return bytes;
}

export function newPairingNonce(randomBytes: (length: number) => Uint8Array = defaultRandomBytes): string {
  return Array.from(randomBytes(12), (byte) => byte.toString(16).padStart(2, "0")).join("");
}

/**
 * Endereço do QR do Controle. O código vai só no fragmento (`#p=`): navegadores não enviam o
 * fragmento ao servidor, então ele não entra em requisições, logs de hospedagem nem query string.
 */
export function pairingUrl(origin: string, sessionId: string, code: string): string {
  return `${origin.replace(/\/$/, "")}/control/${encodeURIComponent(sessionId)}#p=${code}`;
}

/** Lê o código do fragmento. Query string nunca é aceita. */
export function readPairingFragment(hash: string): string | null {
  const match = /^#p=([^&]*)$/.exec(hash);
  return match && isPairingCode(match[1]) ? match[1] : null;
}

/** Endereço sem o fragmento, para tirar o código da barra e do histórico depois de lido. */
export function withoutFragment(href: string): string {
  const index = href.indexOf("#");
  return index === -1 ? href : href.slice(0, index);
}

/** FNV-1a de 32 bits: determinístico, sem dependência e igual nos dois aparelhos. */
function fnv1a(text: string): number {
  let hash = 0x811c9dc5;
  for (let index = 0; index < text.length; index += 1) {
    hash ^= text.charCodeAt(index);
    hash = Math.imul(hash, 0x01000193) >>> 0;
  }
  return hash >>> 0;
}

/**
 * Três dígitos de verificação, iguais na Estação e no aparelho que pediu. Derivados da
 * solicitação inteira, inclusive do carimbo do servidor, que o celular não escolhe.
 * Não revelam o UID: é um resumo de 1 000 valores.
 */
export function verificationDigits(input: { purpose: "pairing" | "transfer"; sessionId: string; epoch: number; uid: string; nonce: string; at: number }): string {
  const value = fnv1a([input.purpose, input.sessionId, input.epoch, input.uid, input.nonce, input.at].join("|")) % 1000;
  return value.toString().padStart(3, "0");
}

// ---------------------------------------------------------------------------------------------
// Operações da Estação

interface StationAuth {
  /** UID autenticado de quem grava. */
  by: string;
  /** Época da Estação que grava. */
  epoch: number;
  /** Relógio do servidor. */
  now: number;
}

function isStation(snapshot: SessionSnapshot, auth: Pick<StationAuth, "by" | "epoch">): boolean {
  return auth.by === snapshot.station.ownerUid && auth.epoch === snapshot.station.epoch;
}

function clone(snapshot: SessionSnapshot): SessionSnapshot {
  return structuredClone(snapshot);
}

/** Abre um código novo. Um segundo celular nunca substitui o primeiro: revogue antes. */
export function openPairing(snapshot: SessionSnapshot, auth: StationAuth, code: string): PairingResult<PairingOffer> {
  if (!isStation(snapshot, auth)) return fail("notOwner");
  if (snapshot.controller) return fail("alreadyPaired");
  if (!isPairingCode(code)) return fail("badCode");
  const next = clone(snapshot);
  const offer: PairingOffer = { code, openedAt: auth.now, expiresAt: auth.now + PAIRING_TTL_MS, epoch: snapshot.station.epoch, run: snapshot.run };
  next.pairing = offer;
  next.pairingRequest = null;
  // Sem Controle, nenhum pedido de transferência pode continuar valendo.
  next.stationTransfer = null;
  return done(next, offer);
}

/** Fecha o QR sem decidir (por exemplo, o operador desistiu). */
export function closePairing(snapshot: SessionSnapshot, auth: StationAuth): PairingResult {
  if (!isStation(snapshot, auth)) return fail("notOwner");
  const next = clone(snapshot);
  next.pairing = null;
  next.pairingRequest = null;
  return done(next, undefined);
}

/** Confirmação local no Mac. Cria um único Controle e apaga código, QR e solicitação. */
export function confirmPairing(snapshot: SessionSnapshot, auth: StationAuth): PairingResult<{ uid: string }> {
  if (!isStation(snapshot, auth)) return fail("notOwner");
  if (snapshot.controller) return fail("alreadyPaired");
  const request = snapshot.pairingRequest;
  const offer = snapshot.pairing;
  if (!request || request.status !== "waiting" || !offer) return fail("noRequest");
  if (offer.epoch !== snapshot.station.epoch || offer.run !== snapshot.run || request.epoch !== snapshot.station.epoch) return fail("noRequest");
  if (auth.now >= offer.expiresAt) return fail("expiredBeforeConfirm");
  const next = clone(snapshot);
  next.controller = { uid: request.uid, pairedAt: auth.now };
  next.pairing = null;
  next.pairingRequest = null;
  // O Controle novo nunca herda uma transferência pedida antes dele.
  next.stationTransfer = null;
  return done(next, { uid: request.uid });
}

/** Recusa no Mac: invalida a solicitação e o código usado. */
export function refusePairing(snapshot: SessionSnapshot, auth: StationAuth): PairingResult {
  if (!isStation(snapshot, auth)) return fail("notOwner");
  const request = snapshot.pairingRequest;
  if (!request || request.status !== "waiting") return fail("noRequest");
  const next = clone(snapshot);
  next.pairing = null;
  next.pairingRequest = { ...request, status: "refused" };
  return done(next, undefined);
}

/**
 * Revoga o Controle. Pedidos ainda abertos da fila administrativa falham na mesma gravação, para
 * que nenhum comando antigo seja executado se o mesmo aparelho for pareado de novo.
 */
export function revokeController(snapshot: SessionSnapshot, auth: StationAuth): PairingResult {
  if (!isStation(snapshot, auth)) return fail("notOwner");
  if (!snapshot.controller) return fail("noController");
  const next = clone(snapshot);
  next.controller = null;
  next.pairing = null;
  next.pairingRequest = null;
  // A transferência dependia da autorização deste Controle: morre junto com o vínculo.
  next.stationTransfer = null;
  for (const [id, raw] of Object.entries(next.controlCommands)) {
    const record = raw as Record<string, unknown>;
    if (record?.status !== "pending" && record?.status !== "processing") continue;
    next.controlCommands[id] = { ...record, status: "error", ack: { at: auth.now, message: PAIRING_MESSAGES.revoked, stateVersion: null, writeEpoch: auth.epoch } };
  }
  return done(next, undefined);
}

// ---------------------------------------------------------------------------------------------
// Operação do celular

/**
 * Solicitação do celular. `uid` vem da autenticação e `now` do servidor; o celular só fornece o
 * código lido do QR e um aleatório. A comparação do código é exata.
 */
export function requestPairing(snapshot: SessionSnapshot, request: { uid: string; code: string; nonce: string; now: number }): PairingResult<PairingRequest> {
  if (!isValidIdentity(request.uid)) return fail("invalidIdentity");
  if (request.uid === snapshot.station.ownerUid) return fail("stationCannotPair");
  if (snapshot.controller) return fail("alreadyPaired");
  const offer = snapshot.pairing;
  if (!offer || offer.epoch !== snapshot.station.epoch || offer.run !== snapshot.run) return fail("noOffer");
  const existing = snapshot.pairingRequest;
  if (existing && existing.status === "waiting") {
    // Uma única solicitação: repetir do mesmo aparelho não cria outra.
    if (existing.uid === request.uid) return done(snapshot, existing);
    return fail("slotTaken");
  }
  if (!isPairingCode(request.code) || request.code !== offer.code) return fail("badCode");
  if (request.now >= offer.expiresAt) return fail("expired");
  if (typeof request.nonce !== "string" || request.nonce.length < 8 || request.nonce.length > 64) return fail("badCode");
  const next = clone(snapshot);
  const created: PairingRequest = { uid: request.uid, nonce: request.nonce, at: request.now, expiresAt: offer.expiresAt, epoch: offer.epoch, status: "waiting" };
  next.pairingRequest = created;
  return done(next, created);
}

// ---------------------------------------------------------------------------------------------
// Transferência de Estação

/** A Estação nova pede para assumir. Nada muda até o Controle autorizar. */
export function requestStationTransfer(snapshot: SessionSnapshot, request: { uid: string; nonce: string; now: number }): PairingResult<StationTransferRequest> {
  if (!isValidIdentity(request.uid)) return fail("invalidIdentity");
  if (request.uid === snapshot.station.ownerUid) return fail("sameStation");
  if (!snapshot.controller) return fail("transferNeedsController");
  if (request.uid === snapshot.controller.uid) return fail("stationCannotPair");
  const pending = snapshot.stationTransfer;
  const bond = snapshot.controller.pairedAt ?? null;
  if (pending && request.now < pending.expiresAt && pending.fromEpoch === snapshot.station.epoch && pending.controllerPairedAt === bond) {
    if (pending.uid === request.uid) return done(snapshot, pending);
    return fail("transferPending");
  }
  if (typeof request.nonce !== "string" || request.nonce.length < 8 || request.nonce.length > 64) return fail("badCode");
  const next = clone(snapshot);
  const created: StationTransferRequest = { uid: request.uid, nonce: request.nonce, at: request.now, expiresAt: request.now + TRANSFER_TTL_MS, fromEpoch: snapshot.station.epoch, controllerPairedAt: bond };
  next.stationTransfer = created;
  return done(next, created);
}

/**
 * Autorização no Controle pareado. A época sobe e o dono muda na mesma gravação: a Estação antiga
 * fica impedida de gravar imediatamente. Código e solicitações da Estação antiga são descartados.
 */
export function authorizeStationTransfer(snapshot: SessionSnapshot, auth: { uid: string; now: number }): PairingResult<{ epoch: number }> {
  if (!snapshot.controller || auth.uid !== snapshot.controller.uid) return fail("notController");
  const pending = snapshot.stationTransfer;
  // Só o vínculo em vigor quando o pedido foi feito pode autorizar.
  if (!pending || pending.fromEpoch !== snapshot.station.epoch || pending.controllerPairedAt !== (snapshot.controller.pairedAt ?? null)) return fail("noTransfer");
  if (auth.now >= pending.expiresAt) return fail("transferExpired");
  const next = clone(snapshot);
  const epoch = snapshot.station.epoch + 1;
  next.station = { ownerUid: pending.uid, epoch };
  next.stationTransfer = null;
  next.pairing = null;
  next.pairingRequest = null;
  return done(next, { epoch });
}

export function refuseStationTransfer(snapshot: SessionSnapshot, auth: { uid: string }): PairingResult {
  if (!snapshot.controller || auth.uid !== snapshot.controller.uid) return fail("notController");
  if (!snapshot.stationTransfer) return fail("noTransfer");
  const next = clone(snapshot);
  next.stationTransfer = null;
  return done(next, undefined);
}

/**
 * Primeira gravação da Estação nova: o estado passa a ter o UID dela como administrador, com uma
 * versão a mais e um registro de auditoria sem identificadores. Sem isso o domínio recusaria os
 * comandos que ela injeta em nome próprio.
 */
export function adoptSession(snapshot: SessionSnapshot, auth: StationAuth): PairingResult<{ version: number }> {
  if (!isStation(snapshot, auth)) return fail("notOwner");
  if (snapshot.state.adminUid === auth.by) return fail("nothingToAdopt");
  const next = clone(snapshot);
  const state: SessionState = next.state;
  state.version += 1;
  state.adminUid = auth.by;
  state.events.push({ id: `event-${state.version}-${state.events.length + 1}`, type: "STATION_TRANSFERRED", atMs: auth.now, actor: { kind: "system" }, payload: { epoch: auth.epoch } });
  return done(next, { version: state.version });
}

// ---------------------------------------------------------------------------------------------
// O que cada aparelho mostra

export type ControlPairingView =
  | { kind: "paired" }
  | { kind: "waiting"; digits: string; expiresAt: number }
  | { kind: "refused" }
  | { kind: "other-controller" }
  | { kind: "unpaired" };

/** Situação do celular. Depende só do UID dele: recarregar a página dá o mesmo resultado. */
export function controlPairingView(snapshot: SessionSnapshot, uid: string): ControlPairingView {
  if (snapshot.controller?.uid === uid) return { kind: "paired" };
  if (snapshot.controller) return { kind: "other-controller" };
  const request = snapshot.pairingRequest;
  if (request?.uid === uid) {
    if (request.status === "refused") return { kind: "refused" };
    return { kind: "waiting", digits: verificationDigits({ purpose: "pairing", sessionId: snapshot.state.id, epoch: request.epoch, uid: request.uid, nonce: request.nonce, at: request.at }), expiresAt: request.expiresAt };
  }
  return { kind: "unpaired" };
}

export type StationPairingView =
  | { kind: "paired" }
  | { kind: "open"; code: string; expiresAt: number; request: { digits: string } | null }
  | { kind: "expired" }
  | { kind: "closed" };

/** Situação na tela técnica da Estação. O código só aparece enquanto o pareamento está aberto. */
export function stationPairingView(snapshot: SessionSnapshot, now: number): StationPairingView {
  if (snapshot.controller) return { kind: "paired" };
  const offer = snapshot.pairing;
  if (!offer) return { kind: "closed" };
  if (now >= offer.expiresAt) return { kind: "expired" };
  const request = snapshot.pairingRequest;
  const waiting = request && request.status === "waiting" ? { digits: verificationDigits({ purpose: "pairing", sessionId: snapshot.state.id, epoch: request.epoch, uid: request.uid, nonce: request.nonce, at: request.at }) } : null;
  return { kind: "open", code: offer.code, expiresAt: offer.expiresAt, request: waiting };
}

/** Dígitos do pedido de transferência, iguais na Estação nova e no Controle. */
export function transferDigits(snapshot: SessionSnapshot): string | null {
  const pending = snapshot.stationTransfer;
  if (!pending) return null;
  return verificationDigits({ purpose: "transfer", sessionId: snapshot.state.id, epoch: pending.fromEpoch, uid: pending.uid, nonce: pending.nonce, at: pending.at });
}
