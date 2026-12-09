import { PHASE_LABELS } from "../app/config";
import { AUDIO_CHANNELS } from "../audio/types";
import { createInitialSession, SECTOR_IDS } from "../domain";
import {
  ACK_MESSAGE_MAX_LENGTH,
  GAME_CONTROL_TYPES,
  IDENTIFIER_MAX_LENGTH,
  REASON_MAX_LENGTH,
  RESOURCE_DELTA_MAX,
  STATION_CONTROL_TYPES,
  TIME_STEP_MAX_MS,
  type ControlCommandType,
} from "../remote/controlProtocol";
import { PAIRING_ALPHABET, PAIRING_CODE_LENGTH, PAIRING_TTL_MS, TRANSFER_TTL_MS } from "../remote/pairing";
import { TEAM_COMMAND_TYPES } from "../remote/stationProcessor";

/**
 * Gerador das regras do Realtime Database do Modo Estação (contrato 13, Checkpoint A4).
 *
 * As regras são escritas aqui, a partir das mesmas constantes do protocolo, e gravadas em
 * `database.rules.json` por `npm run rules:generate`. Um teste da suíte normal confere que o
 * arquivo gravado é idêntico ao que este módulo gera.
 *
 * Árvore de uma sessão (`sessions/$sid`):
 * - `state`              estado do jogo; lido por qualquer participante autenticado, gravado só pela Estação.
 * - `run`                execução atual; muda a cada Reiniciar sessão.
 * - `station/lease`      `{ownerUid, epoch}`: quem é a Estação e em que época.
 * - `station/lastWrite`  `{epoch, at}`: carimbo de frescor exigido em toda gravação da Estação.
 * - `station/heartbeatAt`, `station/ready`, `station/audio`: sinais da Estação.
 * - `station/transfer`   pedido de uma Estação nova, que só o Controle autoriza.
 * - `station/lastReset`  confirmação do último Reiniciar sessão (legível por quem pediu).
 * - `pairing`            código aberto (só a Estação lê o código) e `pairing/request`.
 * - `controller`         `{uid, pairedAt}` do Controle pareado.
 * - `controlCommands`    fila administrativa (Controle cria, Estação conclui).
 * - `commands`           fila das equipes (5 comandos de equipe).
 * - `presence/$uid`      presença de cada aparelho, gravada só por ele.
 *
 * Como as regras sabem a época de quem grava: o dono (`station/lease/ownerUid`) só grava se a mesma
 * gravação trouxer `station/lastWrite = {epoch: época atual, at: agora}`. Uma Estação antiga (outro
 * UID) falha no dono; a mesma conta numa época antiga falha no frescor.
 */

export const DATABASE_RULES_FILE = "database.rules.json";

type RuleValue = string | boolean | string[] | RuleNode;
export interface RuleNode {
  [key: string]: RuleValue;
}

// ---------------------------------------------------------------------------------------------
// Pequena álgebra de expressões

const and = (...parts: string[]): string => parts.map((part) => `(${part})`).join(" && ");
const or = (...parts: string[]): string => parts.map((part) => `(${part})`).join(" || ");
const not = (part: string): string => `!(${part})`;
const quote = (value: string): string => `'${value}'`;
const oneOf = (expression: string, values: readonly string[]): string => or(...values.map((value) => `${expression} === ${quote(value)}`));

const PHASES = Object.keys(PHASE_LABELS);
const RESOURCE_KEYS = Object.keys(createInitialSession("rules", "rules").resources);
const PHI_MODES = ["normal", "reduced", "off"];
const ROLES = ["station", "control", "team", "display"];
const VOTE_DECISIONS = ["WELCOME", "DENY"];
const READY_STATES = ["booting", "ready", "degraded"];
const AUDIO_TYPES = STATION_CONTROL_TYPES.filter((type) => type.startsWith("AUDIO_"));
const NOTE_MAX_LENGTH = 120;
const NAME_MAX_LENGTH = 120;
const ATTEMPT_ID_MAX_LENGTH = 200;
const TEAM_ERROR_MAX_LENGTH = 200;
const NONCE_MIN = 8;
const NONCE_MAX = 64;

/** Código de pareamento: 6 símbolos do alfabeto sem caracteres confundíveis. */
export const PAIRING_CODE_REGEX = (() => {
  const classes = PAIRING_ALPHABET.split("").join("");
  return `/^[${classes}]{${PAIRING_CODE_LENGTH}}$/`;
})();

const S_OLD = "root.child('sessions').child($sid)";

/** Expressões que dependem da profundidade do nó abaixo de `sessions/$sid`. */
function scope(depth: number) {
  const newSession = `newData${".parent()".repeat(depth)}`;
  const o = (path: string) => `${S_OLD}.child('${path}')`;
  const n = (path: string) => `${newSession}.child('${path}')`;
  const leaseEpoch = `${o("station/lease/epoch")}.val()`;
  const owner = `auth != null && auth.uid === ${o("station/lease/ownerUid")}.val()`;
  const fresh = and(`${n("station/lastWrite/at")}.val() === now`, `${n("station/lastWrite/epoch")}.val() === ${leaseEpoch}`);
  const adopted = `${o("state/adminUid")}.val() === auth.uid`;
  const station = and(owner, fresh);
  const stationAdopted = and(owner, fresh, adopted);
  const controller = `auth != null && auth.uid === ${o("controller/uid")}.val()`;
  const resetCommand = `${o("controlCommands")}.child(${n("station/lastReset/commandId")}.val())`;
  /** Reiniciar sessão completo, pedido pelo Controle pareado e concluído na mesma gravação. */
  const reset = and(
    stationAdopted,
    `${n("run")}.isString()`,
    `${n("run")}.val() !== ${o("run")}.val()`,
    `${n("state/version")}.val() === 1`,
    `${n("state/adminUid")}.val() === auth.uid`,
    `${n("state/id")}.val() === $sid`,
    `!${n("controller")}.exists()`,
    `!${n("controlCommands")}.exists()`,
    `!${n("commands")}.exists()`,
    `!${n("pairing")}.exists()`,
    `!${n("station/transfer")}.exists()`,
    `${n("station/lastReset/at")}.val() === now`,
    `${n("station/lastReset/run")}.val() === ${n("run")}.val()`,
    `${n("station/lastReset/by")}.val() === ${o("controller/uid")}.val()`,
    // Guarda antes do acesso dinâmico: sem id, a regra para aqui em vez de falhar com erro.
    `${n("station/lastReset/commandId")}.isString()`,
    `${resetCommand}.child('type').val() === 'RESET_SESSION'`,
    oneOf(`${resetCommand}.child('status').val()`, ["pending", "processing"]),
    `${resetCommand}.child('by').val() === ${o("controller/uid")}.val()`,
    `${resetCommand}.child('run').val() === ${o("run")}.val()`,
    `${resetCommand}.child('epoch').val() === ${leaseEpoch}`,
  );
  /** Criação da sessão: estado, execução e Estação na mesma gravação, numa sessão vazia. */
  const create = and(
    "auth != null",
    `!${o("station/lease")}.exists()`,
    `!${o("state")}.exists()`,
    `!${o("run")}.exists()`,
    `${n("station/lease/ownerUid")}.val() === auth.uid`,
    `${n("station/lease/epoch")}.val() === 1`,
    `${n("station/lastWrite/at")}.val() === now`,
    `${n("station/lastWrite/epoch")}.val() === 1`,
    `${n("state/adminUid")}.val() === auth.uid`,
    `${n("state/version")}.val() === 1`,
    `${n("state/id")}.val() === $sid`,
    `${n("run")}.isString()`,
  );
  return { o, n, leaseEpoch, owner, fresh, adopted, station, stationAdopted, controller, reset, create };
}

// ---------------------------------------------------------------------------------------------
// Validações de valores

const isString = (min: number, max: number) => and("newData.isString()", `newData.val().length >= ${min}`, `newData.val().length <= ${max}`);
const identifier = (max = IDENTIFIER_MAX_LENGTH) => and(isString(1, max), "!newData.val().matches(/[.#$\\/\\[\\]]/)");
const reason = and(isString(1, REASON_MAX_LENGTH), "newData.val().replace(' ', '').length > 0");
const immutable = "!data.exists() || newData.val() === data.val()";
const level = and("newData.isNumber()", "newData.val() >= 0", "newData.val() <= 1");
const isBoolean = "newData.isBoolean()";

/** Tipo do pedido visto de um campo do conteúdo (`payload/<campo>` ou `payload/mix/<campo>`). */
const payloadType = (depthBelowRecord: number) => `newData${".parent()".repeat(depthBelowRecord)}.child('type').val()`;

/** Campos de conteúdo do pedido administrativo, cada um com os tipos que o usam. */
const PAYLOAD_FIELDS: Record<string, { types: ControlCommandType[]; check: string }> = {
  phase: { types: ["ENTER_PHASE"], check: oneOf("newData.val()", PHASES) },
  reason: { types: ["PAUSE_GLOBAL", "ADJUST_TIME", "ADJUST_RESOURCE", "TRANSFER_LEADER", "PREPARE_DEVICE_TRANSFER", "REMOVE_PARTICIPANT", "RESET_SECTOR", "SKIP_MISSION"], check: reason },
  addTimeMs: { types: ["RESUME_GLOBAL"], check: and("newData.isNumber()", "newData.val() > 0", `newData.val() <= ${TIME_STEP_MAX_MS}`, "newData.val() % 1000 === 0") },
  deltaMs: { types: ["ADJUST_TIME"], check: and("newData.isNumber()", "newData.val() !== 0", `newData.val() >= -${TIME_STEP_MAX_MS}`, `newData.val() <= ${TIME_STEP_MAX_MS}`, "newData.val() % 1000 === 0") },
  resource: { types: ["ADJUST_RESOURCE"], check: oneOf("newData.val()", RESOURCE_KEYS) },
  delta: { types: ["ADJUST_RESOURCE"], check: and("newData.isNumber()", "newData.val() !== 0", `newData.val() >= -${RESOURCE_DELTA_MAX}`, `newData.val() <= ${RESOURCE_DELTA_MAX}`, "newData.val() % 1 === 0") },
  sectorId: { types: ["TRANSFER_LEADER", "PREPARE_DEVICE_TRANSFER", "RESET_SECTOR", "SKIP_MISSION", "MARK_DIAGNOSTIC_COMPLETE"], check: oneOf("newData.val()", SECTOR_IDS) },
  participantId: { types: ["TRANSFER_LEADER", "PREPARE_DEVICE_TRANSFER", "REMOVE_PARTICIPANT"], check: identifier() },
  missionId: { types: ["SKIP_MISSION"], check: identifier() },
  restored: { types: ["SET_RADAR_RESTORED"], check: isBoolean },
  solved: { types: ["COMPLETE_HIPATIA"], check: isBoolean },
  runId: { types: ["SET_OPENING_SCENE", "COMPLETE_OPENING", "SKIP_OPENING", "RESTART_OPENING"], check: identifier() },
  elapsedMs: { types: ["SET_OPENING_SCENE"], check: and("newData.isNumber()", "newData.val() >= 0", "newData.val() < 90000", "newData.val() % 1 === 0") },
  channel: { types: ["AUDIO_TEST"], check: oneOf("newData.val()", AUDIO_CHANNELS) },
};

/** Campos obrigatórios por tipo (o que não aparece aqui não exige conteúdo). */
const REQUIRED_PAYLOAD: Partial<Record<ControlCommandType, string[]>> = {
  ENTER_PHASE: ["phase"],
  PAUSE_GLOBAL: ["reason"],
  ADJUST_TIME: ["deltaMs", "reason"],
  ADJUST_RESOURCE: ["resource", "delta", "reason"],
  TRANSFER_LEADER: ["sectorId", "participantId", "reason"],
  PREPARE_DEVICE_TRANSFER: ["sectorId", "participantId", "reason"],
  REMOVE_PARTICIPANT: ["participantId", "reason"],
  RESET_SECTOR: ["sectorId", "reason"],
  SKIP_MISSION: ["sectorId", "missionId", "reason"],
  MARK_DIAGNOSTIC_COMPLETE: ["sectorId"],
  SET_RADAR_RESTORED: ["restored"],
  COMPLETE_HIPATIA: ["solved"],
  SET_OPENING_SCENE: ["runId", "elapsedMs"],
  COMPLETE_OPENING: ["runId"],
  SKIP_OPENING: ["runId"],
  RESTART_OPENING: ["runId"],
  AUDIO_SET_MIX: ["mix"],
  AUDIO_TEST: ["channel"],
};

const CONTROL_TYPES = [...GAME_CONTROL_TYPES, ...STATION_CONTROL_TYPES] as ControlCommandType[];

function payloadRequirement(): string {
  const type = "newData.child('type').val()";
  const branches = CONTROL_TYPES.map((commandType) => {
    const required = REQUIRED_PAYLOAD[commandType];
    return required ? and(`${type} === ${quote(commandType)}`, `newData.child('payload').hasChildren([${required.map(quote).join(", ")}])`) : `${type} === ${quote(commandType)}`;
  });
  return or(...branches);
}

function controlPayloadRules(): RuleNode {
  const node: RuleNode = {};
  for (const [field, { types, check }] of Object.entries(PAYLOAD_FIELDS)) {
    node[field] = { ".validate": and(oneOf(payloadType(2), types), check, immutable) };
  }
  const mixLeaf = (check: string): RuleNode => ({ ".validate": and(check, immutable) });
  node.mix = {
    ".validate": and(`${payloadType(2)} === 'AUDIO_SET_MIX'`, `newData.hasChildren([${["master", ...AUDIO_CHANNELS, "muted", "phiMode"].map(quote).join(", ")}])`),
    master: mixLeaf(level),
    ...Object.fromEntries(AUDIO_CHANNELS.map((channel) => [channel, mixLeaf(level)])),
    muted: mixLeaf(isBoolean),
    phiMode: mixLeaf(oneOf("newData.val()", PHI_MODES)),
    $other: { ".validate": false },
  };
  node.$other = { ".validate": false };
  return node;
}

/** Transições de status: nasce `pending`; só avança; `done`/`error` são finais. */
const statusTransition = or(
  "!data.exists() && newData.val() === 'pending'",
  "data.val() === 'pending' && (newData.val() === 'processing' || newData.val() === 'done' || newData.val() === 'error')",
  "data.val() === 'processing' && (newData.val() === 'done' || newData.val() === 'error')",
);

// ---------------------------------------------------------------------------------------------
// Nós

function stateNode(): RuleNode {
  const s = scope(1);
  const sameRun = `${s.n("run")}.val() === ${s.o("run")}.val()`;
  const nextVersion = "newData.child('version').val() === data.child('version').val() + 1";
  const normal = and(s.stationAdopted, "data.exists()", sameRun, nextVersion, "newData.child('adminUid').val() === auth.uid", "newData.child('id').val() === $sid");
  // A adoção não recebe permissão no nó `state`: somente os três filhos explícitos abaixo podem
  // ser gravados. Assim, nem mapas dinâmicos (participantes/respostas) podem ser trocados ou
  // apagados junto com a adoção.
  const adoptionScope = scope(2);
  const adoptionFields = and(
    adoptionScope.station,
    not(adoptionScope.adopted),
    `${adoptionScope.n("run")}.val() === ${adoptionScope.o("run")}.val()`,
    `${adoptionScope.n("state/adminUid")}.val() === auth.uid`,
    `${adoptionScope.n("state/version")}.val() === ${adoptionScope.o("state/version")}.val() + 1`,
  );
  const eventScope = scope(3);
  const transferEvent = and(
    eventScope.station,
    not(eventScope.adopted),
    "!data.exists()",
    "newData.hasChildren(['id', 'type', 'atMs', 'actor', 'payload'])",
    "newData.child('id').isString()",
    "newData.child('type').val() === 'STATION_TRANSFERRED'",
    "newData.child('atMs').isNumber()",
    "newData.child('atMs').val() <= now + 5000",
    "newData.child('actor/kind').val() === 'system'",
    `newData.child('payload/epoch').val() === ${eventScope.leaseEpoch}`,
  );
  const permittedStateKeys = [
    "id",
    "adminUid",
    "version",
    "phase",
    "branch",
    "clock",
    "pause",
    "resources",
    "sectors",
    "participants",
    "responses",
    "processedAttemptIds",
    "votes",
    "voteRound",
    "hipatiaSolved",
    "contactArmed",
    "openingTimelineMs",
  ];
  return {
    ".read": "auth != null",
    ".write": or(s.create, normal, s.reset),
    ".validate": and("newData.hasChildren(['id', 'adminUid', 'version', 'phase', 'clock', 'resources', 'sectors'])", "newData.child('version').isNumber()"),
    ...Object.fromEntries(permittedStateKeys.map((key) => [key, {
      ".validate": true,
      ...(key === "adminUid" || key === "version" ? { ".write": adoptionFields } : {}),
    }])),
    events: {
      "$eventId": {
        ".write": transferEvent,
        ".validate": or(eventScope.adopted, and(not(eventScope.adopted), "data.exists()", "newData.val() === data.val()"), transferEvent),
      },
    },
    $other: { ".validate": false },
  };
}

function runNode(): RuleNode {
  const s = scope(1);
  return {
    ".read": "auth != null",
    ".write": or(s.create, s.reset),
    ".validate": "newData.isString() && newData.val().matches(/^[A-Za-z0-9_-]{1,80}$/)",
  };
}

function stationNode(): RuleNode {
  const s = scope(2);
  const epochNow = and(`newData.child('epoch').val() === ${s.leaseEpoch}`, "newData.child('at').val() === now");
  const optionalNote = { ".validate": isString(1, NOTE_MAX_LENGTH) };
  const transferRequest = and(
    "auth != null",
    `auth.uid !== ${s.o("station/lease/ownerUid")}.val()`,
    `${s.o("controller")}.exists()`,
    `auth.uid !== ${s.o("controller/uid")}.val()`,
    or(
      "!data.exists()",
      "now >= data.child('expiresAt').val()",
      `data.child('fromEpoch').val() !== ${s.leaseEpoch}`,
      `data.child('controllerPairedAt').val() !== ${s.o("controller/pairedAt")}.val()`,
    ),
  );
  const transferAuthorization = and(
    s.controller,
    "data.exists()",
    `${s.o("station/transfer")}.exists()`,
    `now < ${s.o("station/transfer/expiresAt")}.val()`,
    `${s.o("station/transfer/fromEpoch")}.val() === data.child('epoch').val()`,
    `${s.o("station/transfer/controllerPairedAt")}.val() === ${s.o("controller/pairedAt")}.val()`,
    `newData.child('ownerUid').val() === ${s.o("station/transfer/uid")}.val()`,
    "newData.child('epoch').val() === data.child('epoch').val() + 1",
    `!${s.n("station/transfer")}.exists()`,
    `!${s.n("pairing")}.exists()`,
  );
  return {
    lease: {
      ".read": "auth != null",
      ".write": or(s.create, transferAuthorization),
      ".validate": "newData.hasChildren(['ownerUid', 'epoch'])",
      ownerUid: { ".validate": identifier(128) },
      epoch: { ".validate": "newData.isNumber() && newData.val() >= 1 && newData.val() % 1 === 0" },
      $other: { ".validate": false },
    },
    lastWrite: {
      ".read": "auth != null",
      ".write": or(and(s.owner, "newData.exists()"), and("auth != null", `!${s.o("station/lease")}.exists()`, `${s.n("station/lease/ownerUid")}.val() === auth.uid`)),
      ".validate": and(
        "newData.hasChildren(['epoch', 'at'])",
        "newData.child('at').val() === now",
        or(`newData.child('epoch').val() === ${s.leaseEpoch}`, and(`!${s.o("station/lease")}.exists()`, `newData.child('epoch').val() === ${s.n("station/lease/epoch")}.val()`)),
      ),
      epoch: { ".validate": "newData.isNumber()" },
      at: { ".validate": "newData.isNumber()" },
      $other: { ".validate": false },
    },
    heartbeatAt: {
      ".read": "auth != null",
      ".write": and(s.station, "newData.exists()"),
      ".validate": "newData.val() === now",
    },
    ready: {
      ".read": "auth != null",
      ".write": and(s.station, "newData.exists()"),
      ".validate": and("newData.hasChildren(['epoch', 'at', 'status'])", epochNow),
      epoch: { ".validate": "newData.isNumber()" },
      at: { ".validate": "newData.isNumber()" },
      status: { ".validate": oneOf("newData.val()", READY_STATES) },
      note: optionalNote,
      $other: { ".validate": false },
    },
    audio: {
      ".read": "auth != null",
      ".write": and(s.station, "newData.exists()"),
      ".validate": and("newData.hasChildren(['epoch', 'at', 'unlocked', 'status', 'silentByChoice', 'mix', 'paused', 'halted', 'finished', 'missingAssets'])", epochNow),
      epoch: { ".validate": "newData.isNumber()" },
      at: { ".validate": "newData.isNumber()" },
      unlocked: { ".validate": isBoolean },
      status: { ".validate": oneOf("newData.val()", ["locked", "loading", "running", "suspended", "unsupported"]) },
      silentByChoice: { ".validate": isBoolean },
      mix: {
        ".validate": `newData.hasChildren([${["master", ...AUDIO_CHANNELS, "muted", "phiMode"].map(quote).join(", ")}])`,
        master: { ".validate": level },
        ...Object.fromEntries(AUDIO_CHANNELS.map((channel) => [channel, { ".validate": level }])),
        muted: { ".validate": isBoolean },
        phiMode: { ".validate": oneOf("newData.val()", PHI_MODES) },
        $other: { ".validate": false },
      },
      paused: { ".validate": isBoolean },
      halted: { ".validate": isBoolean },
      finished: { ".validate": isBoolean },
      missingAssets: { ".validate": "newData.isNumber() && newData.val() >= 0 && newData.val() % 1 === 0" },
      note: optionalNote,
      $other: { ".validate": false },
    },
    transfer: {
      ".read": or(s.owner, s.controller, "auth != null && data.child('uid').val() === auth.uid"),
      ".write": or(and("newData.exists()", transferRequest), and("!newData.exists()", or(s.controller, s.station))),
      ".validate": and(
        "newData.hasChildren(['uid', 'nonce', 'at', 'expiresAt', 'fromEpoch', 'controllerPairedAt'])",
        "newData.child('uid').val() === auth.uid",
        "newData.child('at').val() === now",
        "newData.child('expiresAt').val() > now",
        `newData.child('expiresAt').val() <= now + ${TRANSFER_TTL_MS}`,
        `newData.child('fromEpoch').val() === ${s.leaseEpoch}`,
        `newData.child('controllerPairedAt').val() === ${s.o("controller/pairedAt")}.val()`,
      ),
      uid: { ".validate": identifier(128) },
      nonce: { ".validate": isString(NONCE_MIN, NONCE_MAX) },
      at: { ".validate": "newData.isNumber()" },
      expiresAt: { ".validate": "newData.isNumber()" },
      fromEpoch: { ".validate": "newData.isNumber()" },
      controllerPairedAt: { ".validate": "newData.isNumber()" },
      $other: { ".validate": false },
    },
    lastReset: {
      ".read": or(s.owner, "auth != null && data.child('by').val() === auth.uid"),
      ".write": s.reset,
      ".validate": and(
        "newData.hasChildren(['commandId', 'by', 'run', 'at', 'message', 'stateVersion', 'writeEpoch'])",
        "newData.child('stateVersion').val() === 1",
        `newData.child('writeEpoch').val() === ${s.leaseEpoch}`,
      ),
      commandId: { ".validate": "newData.isString() && newData.val().matches(/^ctl-[A-Za-z0-9_-]{16,40}$/)" },
      by: { ".validate": identifier(128) },
      run: { ".validate": "newData.isString()" },
      at: { ".validate": "newData.isNumber()" },
      message: { ".validate": isString(1, ACK_MESSAGE_MAX_LENGTH) },
      stateVersion: { ".validate": "newData.isNumber()" },
      writeEpoch: { ".validate": "newData.isNumber()" },
      $other: { ".validate": false },
    },
    $other: { ".validate": false },
  };
}

function pairingNode(): RuleNode {
  const s = scope(1);
  const r = scope(2);
  const phoneRequest = and(
    "auth != null",
    `auth.uid !== ${r.o("station/lease/ownerUid")}.val()`,
    `!${r.o("controller")}.exists()`,
    `${r.o("pairing/code")}.exists()`,
    `now < ${r.o("pairing/expiresAt")}.val()`,
    `${r.o("pairing/epoch")}.val() === ${r.leaseEpoch}`,
    `${r.o("pairing/run")}.val() === ${r.o("run")}.val()`,
  );
  const createdOnce = (check: string) => or(and("!data.exists()", check), "newData.val() === data.val()");
  return {
    // Só a Estação lê o nó inteiro (vem da leitura da sessão); aqui ficam as exceções.
    ".write": or(s.station, and(s.controller, "!newData.exists()")),
    ".validate": or("!newData.child('code').exists()", "newData.hasChildren(['code', 'openedAt', 'expiresAt', 'epoch', 'run'])"),
    code: {
      ".validate": and(
        `newData.isString() && newData.val().matches(${PAIRING_CODE_REGEX})`,
        or("newData.val() === data.val()", and(`!${r.o("controller")}.exists()`, "!newData.parent().child('request').exists()", "newData.parent().child('openedAt').val() === now")),
      ),
    },
    openedAt: { ".validate": or("newData.val() === data.val()", "newData.val() === now") },
    expiresAt: {
      ".read": "auth != null",
      ".validate": or("newData.val() === data.val()", and("newData.isNumber()", "newData.val() > now", `newData.val() <= now + ${PAIRING_TTL_MS}`)),
    },
    epoch: { ".validate": `newData.val() === ${r.leaseEpoch}` },
    run: { ".validate": `newData.val() === ${r.o("run")}.val()` },
    request: {
      ".read": "auth != null && data.child('uid').val() === auth.uid",
      ".write": and("!data.exists()", "newData.exists()", phoneRequest),
      ".validate": "newData.hasChildren(['uid', 'nonce', 'at', 'expiresAt', 'epoch', 'status'])",
      uid: { ".validate": createdOnce(and("newData.val() === auth.uid", identifier(128))) },
      nonce: { ".validate": createdOnce(isString(NONCE_MIN, NONCE_MAX)) },
      at: { ".validate": createdOnce("newData.val() === now") },
      expiresAt: { ".validate": createdOnce(`newData.val() === ${scope(3).o("pairing/expiresAt")}.val()`) },
      epoch: { ".validate": createdOnce(`newData.val() === ${scope(3).leaseEpoch}`) },
      status: {
        ".validate": or(
          "!data.exists() && newData.val() === 'waiting'",
          "newData.val() === data.val()",
          and("data.val() === 'waiting'", "newData.val() === 'refused'", scope(3).owner),
        ),
      },
      // O celular prova que leu o QR gravando o código exato; a Estação o apaga ao decidir.
      code: { ".validate": and("!data.exists()", `newData.val() === ${scope(3).o("pairing/code")}.val()`) },
      $other: { ".validate": false },
    },
    $other: { ".validate": false },
  };
}

function controllerNode(): RuleNode {
  const s = scope(1);
  const confirm = and(
    "!data.exists()",
    `${s.o("pairing/request/status")}.val() === 'waiting'`,
    `newData.child('uid').val() === ${s.o("pairing/request/uid")}.val()`,
    `newData.child('uid').val() !== ${s.o("station/lease/ownerUid")}.val()`,
    `${s.o("pairing/request/epoch")}.val() === ${s.leaseEpoch}`,
    `${s.o("pairing/code")}.exists()`,
    `now < ${s.o("pairing/expiresAt")}.val()`,
    `${s.o("pairing/epoch")}.val() === ${s.leaseEpoch}`,
    `${s.o("pairing/run")}.val() === ${s.o("run")}.val()`,
    `!${s.n("pairing")}.exists()`,
    `!${s.n("station/transfer")}.exists()`,
  );
  return {
    ".read": "auth != null && data.child('uid').val() === auth.uid",
    ".write": and(s.station, or("!newData.exists()", confirm)),
    ".validate": "newData.hasChildren(['uid', 'pairedAt'])",
    uid: { ".validate": identifier(128) },
    pairedAt: { ".read": "auth != null", ".validate": "newData.val() === now" },
    $other: { ".validate": false },
  };
}

function controlCommandsNode(): RuleNode {
  const q = scope(1);
  const s = scope(2);
  const a = scope(3);
  const type = "newData.child('type').val()";
  const status = "newData.child('status').val()";
  const terminal = `(${status} === 'done' || ${status} === 'error')`;
  const creation = and(
    `${status} === 'pending'`,
    "!newData.child('ack').exists()",
    "newData.child('by').val() === auth.uid",
    `newData.child('epoch').val() === ${s.leaseEpoch}`,
    `newData.child('run').val() === ${s.o("run")}.val()`,
    "newData.child('createdAt').val() === now",
  );
  const ackVersion = and(
    or(`${status} !== 'error'`, "!newData.child('ack/stateVersion').exists()"),
    or(
      `${status} !== 'done'`,
      and(oneOf(type, GAME_CONTROL_TYPES), `newData.child('ack/stateVersion').val() === ${s.n("state/version")}.val()`),
      and(oneOf(type, AUDIO_TYPES), "!newData.child('ack/stateVersion').exists()"),
    ),
  );
  const leaf = (check: string): RuleNode => ({ ".validate": and(check, immutable) });
  return {
    ".read": or(q.owner, and(q.controller, "query.orderByChild === 'by'", "query.equalTo === auth.uid")),
    ".indexOn": ["by"],
    // Apagar a fila inteira só no Reiniciar sessão.
    ".write": and("!newData.exists()", q.reset),
    $id: {
      ".read": and(s.controller, "data.child('by').val() === auth.uid"),
      ".write": or(and("!data.exists()", "newData.exists()", s.controller), and("data.exists()", "newData.exists()", s.stationAdopted)),
      ".validate": and(
        "newData.hasChildren(['id', 'by', 'epoch', 'run', 'type', 'createdAt', 'status'])",
        "$id.matches(/^ctl-[A-Za-z0-9_-]{16,40}$/)",
        `${terminal} === newData.child('ack').exists()`,
        or("data.exists()", creation),
        payloadRequirement(),
        ackVersion,
      ),
      id: leaf("newData.val() === $id"),
      by: leaf(identifier(128)),
      epoch: leaf("newData.isNumber()"),
      run: leaf("newData.isString()"),
      type: leaf(oneOf("newData.val()", CONTROL_TYPES)),
      createdAt: leaf("newData.isNumber()"),
      status: { ".validate": statusTransition },
      payload: controlPayloadRules(),
      ack: {
        ".validate": and(
          "!data.exists()",
          "newData.hasChildren(['at', 'message', 'writeEpoch'])",
          "newData.child('at').val() === now",
          `newData.child('writeEpoch').val() === ${a.leaseEpoch}`,
        ),
        at: { ".validate": "newData.isNumber()" },
        message: { ".validate": isString(1, ACK_MESSAGE_MAX_LENGTH) },
        stateVersion: { ".validate": "newData.isNumber() && newData.val() >= 1 && newData.val() % 1 === 0" },
        writeEpoch: { ".validate": "newData.isNumber()" },
        $other: { ".validate": false },
      },
      $other: { ".validate": false },
    },
  };
}

/** Campos do comando de equipe e os tipos que os usam. */
const TEAM_FIELDS: Record<string, { types: string[]; check: string }> = {
  participantId: { types: ["REGISTER_LEADER", "ADD_PARTICIPANT", "CLAIM_LEADER_DEVICE", "SUBMIT_RESPONSE"], check: identifier() },
  name: { types: ["REGISTER_LEADER", "ADD_PARTICIPANT"], check: and(isString(1, NAME_MAX_LENGTH), "newData.val().replace(' ', '').length > 0") },
  attemptId: { types: ["SUBMIT_RESPONSE"], check: identifier(ATTEMPT_ID_MAX_LENGTH) },
  missionId: { types: ["SUBMIT_RESPONSE"], check: identifier() },
  correct: { types: ["SUBMIT_RESPONSE"], check: isBoolean },
  attemptNumber: { types: ["SUBMIT_RESPONSE"], check: "newData.isNumber() && newData.val() >= 1 && newData.val() <= 10 && newData.val() % 1 === 0" },
  decision: { types: ["CAST_VOTE"], check: oneOf("newData.val()", VOTE_DECISIONS) },
};

const TEAM_REQUIRED: Record<string, string[]> = {
  REGISTER_LEADER: ["participantId", "name"],
  ADD_PARTICIPANT: ["participantId", "name"],
  CLAIM_LEADER_DEVICE: ["participantId"],
  SUBMIT_RESPONSE: ["attemptId", "missionId", "participantId", "correct", "attemptNumber"],
  CAST_VOTE: ["decision"],
};

function teamCommandsNode(): RuleNode {
  const q = scope(1);
  const s = scope(2);
  const type = "newData.child('command/type').val()";
  const sectorIdValue = "newData.child('command/actor/sectorId').val()";
  const sector = `${s.o("state/sectors")}.child(${sectorIdValue})`;
  const leaderDevice = `${sector}.child('leaderDeviceId').val()`;
  const leaderParticipant = `${sector}.child('leaderParticipantId').val()`;
  // Depois do registro inicial, só o terminal do líder do setor envia pedidos.
  const leaderCondition = or(
    and(`${type} === 'REGISTER_LEADER'`, `${leaderParticipant} === null`, `${leaderDevice} === null`),
    and(`${type} === 'CLAIM_LEADER_DEVICE'`, `${leaderDevice} === null`, `${leaderParticipant} === newData.child('command/participantId').val()`),
    and(oneOf(type, ["ADD_PARTICIPANT", "SUBMIT_RESPONSE", "CAST_VOTE"]), `${leaderDevice} === auth.uid`),
  );
  const teamCreate = and(
    "auth != null",
    `${s.o("state")}.exists()`,
    "newData.child('submittedBy').val() === auth.uid",
    "newData.child('command/actor/deviceId').val() === auth.uid",
    // Guarda antes do acesso dinâmico ao setor.
    oneOf(sectorIdValue, SECTOR_IDS),
    leaderCondition,
  );
  const status = "newData.child('status').val()";
  const terminal = `(${status} === 'done' || ${status} === 'error')`;
  const creation = and(
    `${status} === 'pending'`,
    "newData.child('submittedAt').val() === now",
    "!newData.child('processedAt').exists()",
    "!newData.child('error').exists()",
  );
  const commandType = "newData.parent().child('type').val()";
  const commandFields: RuleNode = {};
  for (const [field, { types, check }] of Object.entries(TEAM_FIELDS)) commandFields[field] = { ".validate": and(oneOf(commandType, types), check, immutable) };
  const requirement = or(...Object.entries(TEAM_REQUIRED).map(([commandTypeName, fields]) => and(`newData.child('type').val() === ${quote(commandTypeName)}`, `newData.hasChildren([${fields.map(quote).join(", ")}])`)));
  const leaf = (check: string): RuleNode => ({ ".validate": and(check, immutable) });
  return {
    ".write": and("!newData.exists()", q.reset),
    $id: {
      ".read": "auth != null && data.child('submittedBy').val() === auth.uid",
      ".write": or(and("!data.exists()", "newData.exists()", teamCreate), and("data.exists()", "newData.exists()", s.stationAdopted)),
      ".validate": and(
        "newData.hasChildren(['id', 'command', 'submittedBy', 'submittedAt', 'status'])",
        `$id.length <= ${IDENTIFIER_MAX_LENGTH}`,
        `${terminal} === newData.child('processedAt').exists()`,
        or(`${status} === 'error'`, "!newData.child('error').exists()"),
        or("data.exists()", creation),
      ),
      id: leaf("newData.val() === $id"),
      submittedBy: leaf(identifier(128)),
      submittedAt: leaf("newData.isNumber()"),
      status: { ".validate": statusTransition },
      processedAt: { ".validate": and("!data.exists()", "newData.val() === now") },
      error: { ".validate": and("!data.exists()", isString(1, TEAM_ERROR_MAX_LENGTH)) },
      command: {
        ".validate": and("newData.hasChildren(['type', 'actor', 'nowMs'])", requirement),
        type: leaf(oneOf("newData.val()", TEAM_COMMAND_TYPES)),
        actor: {
          ".validate": "newData.hasChildren(['kind', 'sectorId', 'deviceId'])",
          kind: leaf("newData.val() === 'team'"),
          sectorId: leaf(oneOf("newData.val()", SECTOR_IDS)),
          deviceId: leaf(identifier(128)),
          $other: { ".validate": false },
        },
        nowMs: leaf("newData.isNumber()"),
        ...commandFields,
        // Resposta livre (texto, número, lista ou objeto), só em SUBMIT_RESPONSE.
        answer: { ".validate": `${commandType} === 'SUBMIT_RESPONSE'` },
        $other: { ".validate": false },
      },
      $other: { ".validate": false },
    },
  };
}

function presenceNode(): RuleNode {
  const p = scope(3);
  const role = "newData.parent().child('role').val()";
  return {
    ".read": "auth != null",
    $uid: {
      ".write": "auth != null && auth.uid === $uid",
      ".validate": "newData.hasChildren(['role', 'online', 'lastSeen'])",
      role: {
        ".validate": and(
          oneOf("newData.val()", ROLES),
          or("newData.val() !== 'station'", `auth.uid === ${p.o("station/lease/ownerUid")}.val()`),
          or("newData.val() !== 'control'", `auth.uid === ${p.o("controller/uid")}.val()`),
        ),
      },
      sectorId: { ".validate": and(`${role} === 'team'`, oneOf("newData.val()", SECTOR_IDS)) },
      online: { ".validate": isBoolean },
      lastSeen: { ".validate": "newData.isNumber() && newData.val() <= now" },
      $other: { ".validate": false },
    },
  };
}

export function buildDatabaseRules(): { rules: RuleNode } {
  return {
    rules: {
      ".read": false,
      ".write": false,
      sessions: {
        $sid: {
          // Leitura da sessão inteira só para a Estação: o código de pareamento fica dentro dela.
          ".read": "auth != null && auth.uid === data.child('station/lease/ownerUid').val()",
          state: stateNode(),
          run: runNode(),
          station: stationNode(),
          pairing: pairingNode(),
          controller: controllerNode(),
          controlCommands: controlCommandsNode(),
          commands: teamCommandsNode(),
          presence: presenceNode(),
          $other: { ".validate": false },
        },
      },
    },
  };
}

/** Conteúdo exato de `database.rules.json`. */
export function databaseRulesJson(): string {
  return `${JSON.stringify(buildDatabaseRules(), null, 2)}\n`;
}
