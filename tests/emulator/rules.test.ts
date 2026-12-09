import { serverTimestamp } from "firebase/database";
import { afterAll, beforeAll, beforeEach, describe, expect, it } from "vitest";
import {
  allowed,
  clearDatabase,
  connect,
  denied,
  fresh,
  get,
  initialState,
  OBSERVER,
  peek,
  PHONE,
  PHONE_2,
  ref,
  RUN,
  seed,
  seedSession,
  set,
  setupEnvironment,
  STATION,
  STATION_B,
  TEAM_EN,
  TEAM_LS,
  teardownEnvironment,
  update,
} from "./support";

/**
 * Regras reais do Modo Estação contra o Emulador do Realtime Database (Checkpoint A4).
 * Cada teste prepara o cenário sem regras e tenta a gravação ou a leitura como um aparelho real.
 */

const S = "sessao-regras";
const S2 = "sessao-vizinha";
const CID = "ctl-AAAAAAAAAAAAAAAAAAAA";
const CID2 = "ctl-BBBBBBBBBBBBBBBBBBBB";
const NEW_RUN = "run-bbbbbbbbbbbb";
const P = (path: string, sid = S) => `sessions/${sid}/${path}`;

function controlRecord(overrides: Record<string, unknown> = {}) {
  return { id: CID, by: PHONE, epoch: 1, run: RUN, type: "PAUSE_GLOBAL", payload: { reason: "Intervalo" }, createdAt: serverTimestamp(), status: "pending", ...overrides };
}

function teamRecord(id: string, command: Record<string, unknown>, by = TEAM_LS) {
  return { id, command, submittedBy: by, submittedAt: serverTimestamp(), status: "pending" };
}

const leaderActor = { kind: "team", sectorId: "life_support", deviceId: TEAM_LS };

/** Estado seguinte (versão + 1) a partir do estado semeado. */
function nextState(state: ReturnType<typeof initialState>, overrides: Record<string, unknown> = {}) {
  return { ...state, version: state.version + 1, ...overrides };
}

function adoptionState(state: ReturnType<typeof initialState>, adminUid = STATION_B, epoch = 2) {
  const version = state.version + 1;
  return nextState(state, {
    adminUid,
    events: [
      ...state.events,
      { id: `event-${version}-${state.events.length + 1}`, type: "STATION_TRANSFERRED", atMs: Date.now(), actor: { kind: "system" }, payload: { epoch } },
    ],
  });
}

function adoptionUpdate(state: ReturnType<typeof initialState>, adminUid = STATION_B, epoch = 2) {
  const adopted = adoptionState(state, adminUid, epoch);
  const event = adopted.events[adopted.events.length - 1];
  return {
    [P("state/adminUid")]: adminUid,
    [P("state/version")]: adopted.version,
    [P(`state/events/${event.id}`)]: event,
  };
}

beforeAll(async () => {
  await setupEnvironment();
});

beforeEach(async () => {
  await clearDatabase();
});

afterAll(async () => {
  await teardownEnvironment();
});

describe("sem autenticação", () => {
  it("não lê nem grava nada", async () => {
    await seedSession(S);
    const anon = connect(null);
    await denied(get(ref(anon, P("state"))));
    await denied(get(ref(anon, P("station/lease"))));
    await denied(get(ref(anon, `sessions/${S}`)));
    await denied(set(ref(anon, P("state/version")), 99));
    await denied(set(ref(anon, P(`controlCommands/${CID}`)), controlRecord()));
    await denied(set(ref(anon, P("commands/t1")), teamRecord("t1", { type: "CAST_VOTE", actor: leaderActor, decision: "WELCOME", nowMs: 1 })));
    await denied(set(ref(anon, P("presence/x")), { role: "display", online: true, lastSeen: serverTimestamp() }));
    await denied(set(ref(anon, "sessions/nova/state"), initialState("nova", "x")));
  });
});

describe("criação e leitura da sessão", () => {
  it("cria a sessão com Estação, execução e estado juntos, uma única vez", async () => {
    const db = connect(STATION);
    const create = (sid: string, owner = STATION, epoch = 1) => update(ref(db), {
      [P("state", sid)]: initialState(sid, owner),
      [P("run", sid)]: RUN,
      [P("station/lease", sid)]: { ownerUid: owner, epoch },
      ...fresh(sid, epoch),
    });
    await denied(create(S, STATION_B));
    await denied(create(S, STATION, 2));
    await denied(update(ref(db), { [P("state")]: initialState(S, STATION), ...fresh(S) }));
    await allowed(create(S));
    // Recriar por cima de uma sessão existente é recusado.
    await denied(create(S));
    expect(await peek(P("station/lease"))).toEqual({ ownerUid: STATION, epoch: 1 });
  });

  it("só a Estação lê a sessão inteira; participantes leem estado, execução e Estação", async () => {
    await seedSession(S);
    await allowed(get(ref(connect(STATION), `sessions/${S}`)));
    for (const uid of [PHONE, PHONE_2, TEAM_LS, OBSERVER]) {
      const db = connect(uid);
      await denied(get(ref(db, `sessions/${S}`)));
      await allowed(get(ref(db, P("state"))));
      await allowed(get(ref(db, P("run"))));
      await allowed(get(ref(db, P("station/lease"))));
    }
  });
});

describe("estado: Estação dona, época e versão", () => {
  it("a Estação dona e adotada grava a versão seguinte, sempre com o carimbo de frescor", async () => {
    const state = await seedSession(S);
    const db = connect(STATION);
    await denied(set(ref(db, P("state")), nextState(state)));
    await allowed(update(ref(db), { [P("state")]: nextState(state), ...fresh(S) }));
    expect(await peek(P("state/version"))).toBe(2);
  });

  it("versão pulada ou regressiva é recusada", async () => {
    const state = await seedSession(S);
    const db = connect(STATION);
    await denied(update(ref(db), { [P("state")]: { ...state, version: state.version + 2 }, ...fresh(S) }));
    await denied(update(ref(db), { [P("state")]: { ...state, version: state.version }, ...fresh(S) }));
    await denied(update(ref(db), { [P("state")]: { ...state, version: state.version - 1 }, ...fresh(S) }));
    await denied(update(ref(db), { [P("state")]: { ...nextState(state), id: "outra" }, ...fresh(S) }));
    await denied(update(ref(db), { [P("state")]: { ...nextState(state), adminUid: PHONE }, ...fresh(S) }));
    // Mudar a execução fora do Reiniciar sessão também é recusado.
    await denied(update(ref(db), { [P("run")]: NEW_RUN, ...fresh(S) }));
  });

  it("Estação antiga (outro UID) não grava nem confirma", async () => {
    const state = await seedSession(S, { owner: STATION_B, epoch: 2, adminUid: STATION_B });
    await seed(P(`controlCommands/${CID}`), { ...controlRecord({ epoch: 2 }), createdAt: 1 });
    const old = connect(STATION);
    await denied(update(ref(old), { [P("state")]: nextState(state), ...fresh(S, 2) }));
    await denied(update(ref(old), { [P(`controlCommands/${CID}/status`)]: "error", [P(`controlCommands/${CID}/ack`)]: { at: serverTimestamp(), message: "x", writeEpoch: 2 }, ...fresh(S, 2) }));
    await denied(update(ref(old), { [P("station/heartbeatAt")]: serverTimestamp(), ...fresh(S, 2) }));
  });

  it("a mesma conta numa época antiga não grava nem confirma", async () => {
    // A Estação A voltou a ser dona na época 3; uma aba antiga dela ainda acha que está na época 1.
    const state = await seedSession(S, { owner: STATION, epoch: 3 });
    await seed(P(`controlCommands/${CID}`), { ...controlRecord({ epoch: 3 }), createdAt: 1 });
    const db = connect(STATION);
    await denied(update(ref(db), { [P("state")]: nextState(state), ...fresh(S, 1) }));
    await denied(update(ref(db), { [P(`controlCommands/${CID}/status`)]: "processing", ...fresh(S, 1) }));
    await denied(update(ref(db), { [P("station/heartbeatAt")]: serverTimestamp(), ...fresh(S, 1) }));
    await allowed(update(ref(db), { [P("state")]: nextState(state), ...fresh(S, 3) }));
  });

  it("aguardando adoção: nenhuma fila nem evento automático anda; a adoção libera", async () => {
    const state = await seedSession(S, { owner: STATION_B, epoch: 2, adminUid: STATION });
    await seed(P(`controlCommands/${CID}`), { ...controlRecord({ epoch: 2 }), createdAt: 1 });
    await seed(P("commands/t1"), { ...teamRecord("t1", { type: "CAST_VOTE", actor: leaderActor, decision: "WELCOME", nowMs: 1 }), submittedAt: 1 });
    const db = connect(STATION_B);
    // Fila administrativa e fila das equipes paradas.
    await denied(update(ref(db), { [P(`controlCommands/${CID}/status`)]: "processing", ...fresh(S, 2) }));
    await denied(update(ref(db), { [P("commands/t1/status")]: "error", [P("commands/t1/processedAt")]: serverTimestamp(), [P("commands/t1/error")]: "x", ...fresh(S, 2) }));
    // Evento automático (fim da abertura muda a fase) disfarçado de adoção.
    await denied(update(ref(db), { ...adoptionUpdate(state), [P("state/phase")]: "DIAGNOSTIC", ...fresh(S, 2) }));
    // Adoção junto com a fila também é recusada.
    await denied(update(ref(db), { ...adoptionUpdate(state), [P(`controlCommands/${CID}/status`)]: "processing", ...fresh(S, 2) }));
    // Adoção pura: aceita.
    await allowed(update(ref(db), { ...adoptionUpdate(state), ...fresh(S, 2) }));
    await allowed(update(ref(db), { [P(`controlCommands/${CID}/status`)]: "processing", ...fresh(S, 2) }));
  });

  it("adoção preserva integralmente a partida e aceita somente o evento de transferência", async () => {
    const state = await seedSession(S, { owner: STATION_B, epoch: 2, adminUid: STATION });
    const db = connect(STATION_B);
    const base = adoptionUpdate(state);
    const corruptions: Array<[string, unknown]> = [
      ["resources/oxygen", 1],
      ["sectors/energy/integrity", 1],
      ["participants", null],
      ["responses/forged", { correct: true }],
      ["processedAttemptIds/forged", true],
      ["votes/energy", "WELCOME"],
      ["voteRound", 2],
      ["hipatiaSolved", true],
      ["branch", "phi_denied"],
      ["pause", { reason: "forjada", pausedAtMs: 1, pausedBy: STATION_B }],
    ];
    for (const [path, value] of corruptions) {
      await denied(update(ref(db), { ...base, [P(`state/${path}`)]: value, ...fresh(S, 2) }));
    }
    await denied(update(ref(db), { ...base, [P("state/injected")]: true, ...fresh(S, 2) }));
    const forgedEvent = adoptionState(state).events[0];
    await denied(update(ref(db), { ...base, [P(`state/events/${forgedEvent.id}`)]: { ...forgedEvent, type: "CONTACT_TRIGGERED" }, ...fresh(S, 2) }));
    await allowed(update(ref(db), { ...base, ...fresh(S, 2) }));
  });
});

describe("pareamento", () => {
  async function openOffer(code = "ABC234", expiresInMs = 60_000) {
    await seedSession(S, { controller: null });
    await seed(P("pairing"), { code, openedAt: Date.now(), expiresAt: Date.now() + expiresInMs, epoch: 1, run: RUN });
  }
  const request = (db: ReturnType<typeof connect>, uid: string, overrides: Record<string, unknown> = {}) =>
    set(ref(db, P("pairing/request")), { uid, nonce: "abcdef0123456789", at: serverTimestamp(), expiresAt: overrides.expiresAt, epoch: 1, status: "waiting", code: "ABC234", ...overrides });

  it("a Estação abre um código; ninguém mais abre", async () => {
    await seedSession(S, { controller: null });
    const offer = (code = "ABC234") => ({ code, openedAt: serverTimestamp(), expiresAt: Date.now() + 60_000, epoch: 1, run: RUN });
    await denied(update(ref(connect(PHONE)), { [P("pairing")]: offer() }));
    await denied(update(ref(connect(STATION)), { [P("pairing")]: offer("ABC23I"), ...fresh(S) }));
    await denied(update(ref(connect(STATION)), { [P("pairing")]: { ...offer(), expiresAt: Date.now() + 10 * 60_000 }, ...fresh(S) }));
    await allowed(update(ref(connect(STATION)), { [P("pairing")]: offer(), ...fresh(S) }));
  });

  it("código lido só pela Estação; o prazo é público", async () => {
    await openOffer();
    for (const uid of [PHONE, TEAM_LS, OBSERVER]) {
      const db = connect(uid);
      await denied(get(ref(db, P("pairing"))));
      await denied(get(ref(db, P("pairing/code"))));
      await allowed(get(ref(db, P("pairing/expiresAt"))));
    }
    await allowed(get(ref(connect(STATION), P("pairing/code"))));
  });

  it("código correto cria uma única solicitação; incorreto é recusado", async () => {
    await openOffer();
    const expiresAt = await peek(P("pairing/expiresAt"));
    const phone = connect(PHONE);
    await denied(request(phone, PHONE, { expiresAt, code: "ABC235" }));
    await denied(request(phone, PHONE, { expiresAt, code: "abc234" }));
    await allowed(request(phone, PHONE, { expiresAt }));
    await allowed(get(ref(phone, P("pairing/request"))));
    // Segundo celular disputando a vez e o mesmo celular repetindo: recusados.
    await denied(request(connect(PHONE_2), PHONE_2, { expiresAt }));
    await denied(request(phone, PHONE, { expiresAt }));
    await denied(get(ref(connect(PHONE_2), P("pairing/request"))));
  });

  it("UID, época, prazo e hora vêm da autenticação e do servidor", async () => {
    await openOffer();
    const expiresAt = await peek(P("pairing/expiresAt"));
    const phone = connect(PHONE);
    await denied(request(phone, PHONE_2, { expiresAt }));
    await denied(request(phone, PHONE, { expiresAt, at: Date.now() - 5_000 }));
    await denied(request(phone, PHONE, { expiresAt, epoch: 2 }));
    await denied(request(phone, PHONE, { expiresAt: expiresAt + 60_000 }));
    await denied(request(phone, PHONE, { expiresAt, status: "refused" }));
    await denied(request(phone, PHONE, { expiresAt, extra: true }));
    // A própria Estação não pode se parear.
    await denied(request(connect(STATION), STATION, { expiresAt }));
  });

  it("código vencido é recusado", async () => {
    await openOffer("ABC234", -1_000);
    const expiresAt = await peek(P("pairing/expiresAt"));
    await denied(request(connect(PHONE), PHONE, { expiresAt }));
  });

  it("confirmação só na Estação, com a solicitação válida; o código não pode ser reutilizado", async () => {
    await openOffer();
    const expiresAt = await peek(P("pairing/expiresAt"));
    await allowed(request(connect(PHONE), PHONE, { expiresAt }));
    const confirm = (db: ReturnType<typeof connect>, uid = PHONE, extra: Record<string, unknown> = {}) =>
      update(ref(db), { [P("controller")]: { uid, pairedAt: serverTimestamp() }, [P("pairing")]: null, [P("station/transfer")]: null, ...fresh(S), ...extra });
    // O celular não se confirma; a Estação não pareia outro UID nem mantém o código.
    await denied(update(ref(connect(PHONE)), { [P("controller")]: { uid: PHONE, pairedAt: serverTimestamp() } }));
    await denied(confirm(connect(STATION), PHONE_2));
    await denied(confirm(connect(STATION), PHONE, { [P("pairing")]: { code: "ABC234", openedAt: 1, expiresAt, epoch: 1, run: RUN } }));
    await allowed(confirm(connect(STATION)));
    // Código reutilizado depois da confirmação.
    await denied(request(connect(PHONE_2), PHONE_2, { expiresAt }));
    expect(await peek(P("pairing"))).toBeNull();
    await allowed(get(ref(connect(PHONE), P("controller"))));
    await denied(get(ref(connect(PHONE_2), P("controller"))));
    await allowed(get(ref(connect(PHONE_2), P("controller/pairedAt"))));
  });

  it("recusa na Estação invalida o código", async () => {
    await openOffer();
    const expiresAt = await peek(P("pairing/expiresAt"));
    await allowed(request(connect(PHONE), PHONE, { expiresAt }));
    await denied(update(ref(connect(PHONE)), { [P("pairing/request/status")]: "refused" }));
    await allowed(update(ref(connect(STATION)), {
      ...Object.fromEntries(["code", "openedAt", "expiresAt", "epoch", "run"].map((field) => [P(`pairing/${field}`), null])),
      [P("pairing/request/status")]: "refused",
      [P("pairing/request/code")]: null,
      ...fresh(S),
    }));
    await denied(request(connect(PHONE_2), PHONE_2, { expiresAt }));
  });
});

describe("fila administrativa", () => {
  it("o Controle pareado cria pedidos; não pareado e segundo celular não", async () => {
    await seedSession(S);
    await allowed(set(ref(connect(PHONE), P(`controlCommands/${CID}`)), controlRecord()));
    await denied(set(ref(connect(PHONE_2), P(`controlCommands/${CID2}`)), controlRecord({ id: CID2, by: PHONE_2 })));
    await denied(set(ref(connect(PHONE_2), P(`controlCommands/${CID2}`)), controlRecord({ id: CID2 })));
    await denied(set(ref(connect(STATION), P(`controlCommands/${CID2}`)), controlRecord({ id: CID2, by: STATION })));
    await denied(set(ref(connect(OBSERVER), P(`controlCommands/${CID2}`)), controlRecord({ id: CID2, by: OBSERVER })));
  });

  it("sem Controle pareado, ninguém cria pedidos", async () => {
    await seedSession(S, { controller: null });
    await denied(set(ref(connect(PHONE), P(`controlCommands/${CID}`)), controlRecord()));
  });

  it("o pedido nasce pendente, sem confirmação, em nome próprio, na execução e época atuais", async () => {
    await seedSession(S);
    const phone = connect(PHONE);
    const attempt = (overrides: Record<string, unknown>) => set(ref(phone, P(`controlCommands/${CID}`)), controlRecord(overrides));
    await denied(attempt({ status: "processing" }));
    await denied(attempt({ status: "done", ack: { at: serverTimestamp(), message: "ok", writeEpoch: 1 } }));
    await denied(attempt({ by: PHONE_2 }));
    await denied(attempt({ run: "run-antiga" }));
    await denied(attempt({ epoch: 2 }));
    await denied(attempt({ createdAt: Date.now() - 1_000 }));
    await denied(attempt({ id: CID2 }));
    await denied(set(ref(phone, P("controlCommands/ctl-curto")), controlRecord({ id: "ctl-curto" })));
    await allowed(attempt({}));
  });

  it("campos extras, ator, relógio, duração e aparelho vindos do Controle são recusados", async () => {
    await seedSession(S);
    const phone = connect(PHONE);
    const attempt = (overrides: Record<string, unknown>) => set(ref(phone, P(`controlCommands/${CID}`)), controlRecord(overrides));
    await denied(attempt({ extra: 1 }));
    await denied(attempt({ actor: { kind: "admin", uid: PHONE } }));
    await denied(attempt({ nowMs: Date.now() }));
    await denied(attempt({ type: "ENTER_PHASE", payload: { phase: "DIAGNOSTIC", durationMs: 1 } }));
    await denied(attempt({ type: "TRIGGER_CONTACT", payload: { durationMs: 1 } }));
    await denied(attempt({ type: "TRANSFER_LEADER", payload: { sectorId: "life_support", participantId: "p-ls-1", reason: "troca", newDeviceId: "x" } }));
    await denied(attempt({ type: "PAUSE_GLOBAL", payload: { reason: "ok", nowMs: 1 } }));
    // Tipos fora do protocolo e conteúdo inválido.
    await denied(attempt({ type: "EVALUATE_CONTACT", payload: null }));
    await denied(attempt({ type: "COMPLETE_OPENING", payload: null }));
    await denied(attempt({ type: "REGISTER_LEADER", payload: null }));
    await denied(attempt({ type: "PAUSE_GLOBAL", payload: { reason: "   " } }));
    await denied(attempt({ type: "ADJUST_TIME", payload: { deltaMs: 1_500, reason: "x" } }));
    await denied(attempt({ type: "ADJUST_RESOURCE", payload: { resource: "oxygen", delta: 500, reason: "x" } }));
    await denied(attempt({ type: "TRANSFER_LEADER", payload: { sectorId: "life_support", participantId: "a/b", reason: "x" } }));
    await denied(attempt({ type: "SKIP_MISSION", payload: { sectorId: "energy", missionId: "EN/D01", reason: "x" } }));
    await denied(attempt({ type: "SKIP_MISSION", payload: { sectorId: "energy", missionId: "EN-D01", reason: "   " } }));
    await denied(attempt({ type: "ENTER_PHASE", payload: { phase: "NOPE" } }));
    await denied(attempt({ type: "AUDIO_SET_MIX", payload: { mix: { master: 2, ambience: 1, effects: 1, alarms: 1, phi: 1, muted: false, phiMode: "normal" } } }));
    // Formas válidas.
    await allowed(attempt({ type: "TRANSFER_LEADER", payload: { sectorId: "life_support", participantId: "p-ls-1", reason: "troca" } }));
  });

  it("aceita cada formato válido do protocolo", async () => {
    await seedSession(S);
    const phone = connect(PHONE);
    const valid: Array<[string, Record<string, unknown> | null]> = [
      ["ENTER_PHASE", { phase: "DIAGNOSTIC" }],
      ["RESUME_GLOBAL", null],
      ["RESUME_GLOBAL", { addTimeMs: 60_000 }],
      ["ADJUST_TIME", { deltaMs: -30_000, reason: "ajuste" }],
      ["ADJUST_RESOURCE", { resource: "oxygen", delta: -5, reason: "ajuste" }],
      ["PREPARE_DEVICE_TRANSFER", { sectorId: "energy", participantId: "p1", reason: "novo aparelho" }],
      ["REMOVE_PARTICIPANT", { participantId: "p1", reason: "saiu" }],
      ["RESET_SECTOR", { sectorId: "energy", reason: "falha" }],
      ["SKIP_MISSION", { sectorId: "energy", missionId: "EN-D01·DIA-1", reason: "falha técnica" }],
      ["MARK_DIAGNOSTIC_COMPLETE", { sectorId: "energy" }],
      ["SET_RADAR_RESTORED", { restored: true }],
      ["ARM_CONTACT", null],
      ["COMPLETE_HIPATIA", { solved: false }],
      ["SKIP_OPENING", { runId: "opening-1" }],
      ["AUDIO_SET_MIX", { mix: { master: 0.8, ambience: 0.5, effects: 1, alarms: 0, phi: 0.7, muted: false, phiMode: "reduced" } }],
      ["AUDIO_TEST", { channel: "phi" }],
      ["AUDIO_STOP_ALL", null],
      ["RESET_SESSION", null],
    ];
    let index = 0;
    for (const [type, payload] of valid) {
      index += 1;
      const id = `ctl-${String(index).padStart(20, "0")}`;
      await allowed(set(ref(phone, P(`controlCommands/${id}`)), controlRecord({ id, type, payload })));
    }
  });

  it("depois de criado, ninguém muda autor, tipo ou conteúdo", async () => {
    await seedSession(S);
    await seed(P(`controlCommands/${CID}`), { ...controlRecord(), createdAt: 1 });
    const phone = connect(PHONE);
    const station = connect(STATION);
    await denied(set(ref(phone, P(`controlCommands/${CID}/by`)), PHONE_2));
    await denied(set(ref(phone, P(`controlCommands/${CID}/status`)), "done"));
    await denied(set(ref(phone, P(`controlCommands/${CID}`)), controlRecord({ type: "RESET_SESSION", payload: null })));
    await denied(update(ref(station), { [P(`controlCommands/${CID}/by`)]: PHONE_2, ...fresh(S) }));
    await denied(update(ref(station), { [P(`controlCommands/${CID}/type`)]: "RESET_SESSION", ...fresh(S) }));
    await denied(update(ref(station), { [P(`controlCommands/${CID}/payload/reason`)]: "outra", ...fresh(S) }));
    await denied(update(ref(station), { [P(`controlCommands/${CID}/payload/reason`)]: null, ...fresh(S) }));
    await denied(update(ref(station), { [P(`controlCommands/${CID}`)]: null, ...fresh(S) }));
  });

  it("o Controle lê só os próprios pedidos e confirmações", async () => {
    await seedSession(S);
    await seed(P(`controlCommands/${CID}`), { ...controlRecord(), createdAt: 1 });
    const phone = connect(PHONE);
    await allowed(get(ref(phone, P(`controlCommands/${CID}`))));
    await denied(get(ref(phone, P("controlCommands"))));
    for (const uid of [PHONE_2, TEAM_LS, OBSERVER]) await denied(get(ref(connect(uid), P(`controlCommands/${CID}`))));
  });

  it("estado novo e conclusão vão juntos; conclusão sem estado é recusada", async () => {
    const state = await seedSession(S);
    await seed(P(`controlCommands/${CID}`), { ...controlRecord(), createdAt: 1 });
    const station = connect(STATION);
    const done = (stateVersion: number | null, extra: Record<string, unknown> = {}) => update(ref(station), {
      [P(`controlCommands/${CID}/status`)]: "done",
      [P(`controlCommands/${CID}/ack`)]: { at: serverTimestamp(), message: "Executado pela Estação.", writeEpoch: 1, ...(stateVersion === null ? {} : { stateVersion }) },
      ...fresh(S),
      ...extra,
    });
    // Confirma a versão seguinte sem gravar o estado: recusado.
    await denied(done(state.version + 1));
    // Conclusão sem confirmação, confirmação de outra época, confirmação em "executando".
    await denied(update(ref(station), { [P(`controlCommands/${CID}/status`)]: "done", ...fresh(S) }));
    await denied(update(ref(station), { [P(`controlCommands/${CID}/status`)]: "done", [P(`controlCommands/${CID}/ack`)]: { at: serverTimestamp(), message: "ok", writeEpoch: 2, stateVersion: 1 }, ...fresh(S) }));
    await denied(update(ref(station), { [P(`controlCommands/${CID}/status`)]: "processing", [P(`controlCommands/${CID}/ack`)]: { at: serverTimestamp(), message: "ok", writeEpoch: 1 }, ...fresh(S) }));
    // Comando do jogo concluído sem versão: recusado.
    await denied(done(null));
    // Juntos: aceito.
    await allowed(done(state.version + 1, { [P("state")]: nextState(state) }));
    // Final é final.
    await denied(update(ref(station), { [P(`controlCommands/${CID}/status`)]: "error", ...fresh(S) }));
    await denied(update(ref(station), { [P(`controlCommands/${CID}/ack/message`)]: "outra", ...fresh(S) }));
  });

  it("erro não traz versão; áudio concluído não traz versão; Reiniciar sessão não conclui pela fila", async () => {
    await seedSession(S);
    await seed(P(`controlCommands/${CID}`), { ...controlRecord({ type: "AUDIO_STOP_ALL", payload: null }), createdAt: 1 });
    await seed(P(`controlCommands/${CID2}`), { ...controlRecord({ id: CID2, type: "RESET_SESSION", payload: null }), createdAt: 1 });
    const station = connect(STATION);
    const finish = (id: string, status: string, stateVersion?: number) => update(ref(station), {
      [P(`controlCommands/${id}/status`)]: status,
      [P(`controlCommands/${id}/ack`)]: { at: serverTimestamp(), message: "m", writeEpoch: 1, ...(stateVersion === undefined ? {} : { stateVersion }) },
      ...fresh(S),
    });
    await denied(finish(CID, "done", 1));
    await denied(finish(CID, "error", 1));
    await allowed(finish(CID, "done"));
    await denied(finish(CID2, "done", 1));
    await allowed(finish(CID2, "error"));
  });
});

describe("fila das equipes", () => {
  it("o terminal do líder envia os comandos de equipe", async () => {
    await seedSession(S);
    const team = connect(TEAM_LS);
    await allowed(set(ref(team, P("commands/t1")), teamRecord("t1", { type: "ADD_PARTICIPANT", actor: leaderActor, participantId: "p-ls-2", name: "Bia", nowMs: 1 })));
    await allowed(set(ref(team, P("commands/t2")), teamRecord("t2", { type: "SUBMIT_RESPONSE", actor: leaderActor, attemptId: "a-1", missionId: "m-1", participantId: "p-ls-1", answer: { valor: 3 }, correct: true, attemptNumber: 1, nowMs: 1 })));
    await allowed(set(ref(team, P("commands/t3")), teamRecord("t3", { type: "SUBMIT_RESPONSE", actor: leaderActor, attemptId: "timeout-r1-m-1-p-ls-1", missionId: "m-1", participantId: "p-ls-1", correct: false, attemptNumber: 3, nowMs: 1 })));
    await allowed(set(ref(team, P("commands/t4")), teamRecord("t4", { type: "CAST_VOTE", actor: leaderActor, decision: "DENY", nowMs: 1 })));
  });

  it("registro inicial e retomada do terminal seguem o estado do setor", async () => {
    await seedSession(S);
    const energy = { kind: "team", sectorId: "energy", deviceId: TEAM_EN };
    await allowed(set(ref(connect(TEAM_EN), P("commands/r1")), teamRecord("r1", { type: "REGISTER_LEADER", actor: energy, participantId: "p-en-1", name: "Caio", nowMs: 1 }, TEAM_EN)));
    // Setor já registrado não aceita novo registro.
    await denied(set(ref(connect(TEAM_EN), P("commands/r2")), teamRecord("r2", { type: "REGISTER_LEADER", actor: { ...energy, sectorId: "life_support" }, participantId: "p-x", name: "X", nowMs: 1 }, TEAM_EN)));
    // Retomada só quando o terminal foi liberado e para o líder indicado.
    await denied(set(ref(connect(TEAM_EN), P("commands/c1")), teamRecord("c1", { type: "CLAIM_LEADER_DEVICE", actor: { ...energy, sectorId: "life_support" }, participantId: "p-ls-1", nowMs: 1 }, TEAM_EN)));
    await seed(P("state/sectors/life_support/leaderDeviceId"), null);
    await denied(set(ref(connect(TEAM_EN), P("commands/c2")), teamRecord("c2", { type: "CLAIM_LEADER_DEVICE", actor: { ...energy, sectorId: "life_support" }, participantId: "p-outro", nowMs: 1 }, TEAM_EN)));
    await allowed(set(ref(connect(TEAM_EN), P("commands/c3")), teamRecord("c3", { type: "CLAIM_LEADER_DEVICE", actor: { ...energy, sectorId: "life_support" }, participantId: "p-ls-1", nowMs: 1 }, TEAM_EN)));
  });

  it("equipe de outro setor e aparelho trocado são recusados", async () => {
    await seedSession(S);
    const energyPosingAsLeader = { kind: "team", sectorId: "life_support", deviceId: TEAM_EN };
    await denied(set(ref(connect(TEAM_EN), P("commands/x1")), teamRecord("x1", { type: "ADD_PARTICIPANT", actor: energyPosingAsLeader, participantId: "p-x", name: "X", nowMs: 1 }, TEAM_EN)));
    await denied(set(ref(connect(TEAM_LS), P("commands/x2")), teamRecord("x2", { type: "CAST_VOTE", actor: { ...leaderActor, sectorId: "energy" }, decision: "WELCOME", nowMs: 1 })));
    // UID autenticado diferente do aparelho declarado.
    await denied(set(ref(connect(TEAM_EN), P("commands/x3")), teamRecord("x3", { type: "CAST_VOTE", actor: leaderActor, decision: "WELCOME", nowMs: 1 }, TEAM_LS)));
    await denied(set(ref(connect(TEAM_EN), P("commands/x4")), teamRecord("x4", { type: "CAST_VOTE", actor: leaderActor, decision: "WELCOME", nowMs: 1 }, TEAM_EN)));
  });

  it("comando administrativo forjado na fila das equipes é recusado", async () => {
    await seedSession(S);
    const team = connect(TEAM_LS);
    await denied(set(ref(team, P("commands/f1")), teamRecord("f1", { type: "ENTER_PHASE", actor: leaderActor, phase: "FINISHED", nowMs: 1 })));
    await denied(set(ref(team, P("commands/f2")), teamRecord("f2", { type: "COMPLETE_OPENING", actor: leaderActor, nowMs: 1 })));
    await denied(set(ref(team, P("commands/f3")), teamRecord("f3", { type: "CAST_VOTE", actor: { kind: "admin", uid: TEAM_LS }, decision: "WELCOME", nowMs: 1 })));
    await denied(set(ref(team, P("commands/f4")), teamRecord("f4", { type: "CAST_VOTE", actor: leaderActor, decision: "WELCOME", nowMs: 1, extra: true })));
    await denied(set(ref(team, P("commands/f5")), { ...teamRecord("f5", { type: "CAST_VOTE", actor: leaderActor, decision: "WELCOME", nowMs: 1 }), status: "done", processedAt: serverTimestamp() }));
    await denied(set(ref(team, P("commands/f6")), { ...teamRecord("f6", { type: "CAST_VOTE", actor: leaderActor, decision: "WELCOME", nowMs: 1 }), submittedAt: 5 }));
  });

  it("só a Estação adotada conclui; a equipe não muda o próprio pedido", async () => {
    const state = await seedSession(S);
    await seed(P("commands/t1"), { ...teamRecord("t1", { type: "CAST_VOTE", actor: leaderActor, decision: "WELCOME", nowMs: 1 }), submittedAt: 1 });
    await denied(set(ref(connect(TEAM_LS), P("commands/t1/status")), "done"));
    await denied(set(ref(connect(TEAM_LS), P("commands/t1/command/decision")), "DENY"));
    const station = connect(STATION);
    await denied(update(ref(station), { [P("commands/t1/status")]: "done", ...fresh(S) }));
    await allowed(update(ref(station), { [P("state")]: nextState(state), [P("commands/t1/status")]: "done", [P("commands/t1/processedAt")]: serverTimestamp(), ...fresh(S) }));
    await denied(update(ref(station), { [P("commands/t1/status")]: "error", [P("commands/t1/error")]: "x", ...fresh(S) }));
  });
});

describe("observador e presença", () => {
  const audioSignal = (overrides: Record<string, unknown> = {}) => ({
    epoch: 1,
    at: serverTimestamp(),
    unlocked: true,
    status: "running",
    silentByChoice: false,
    mix: { master: 0.8, ambience: 0.7, effects: 0.8, alarms: 0.75, phi: 0.85, muted: false, phiMode: "normal" },
    paused: false,
    halted: false,
    finished: false,
    missingAssets: 0,
    ...overrides,
  });
  it("o observador lê o estado e não altera estado, filas, pareamento nem áudio", async () => {
    const state = await seedSession(S);
    const observer = connect(OBSERVER);
    await allowed(get(ref(observer, P("state"))));
    await denied(update(ref(observer), { [P("state")]: nextState(state), ...fresh(S) }));
    await denied(set(ref(observer, P(`controlCommands/${CID}`)), controlRecord({ by: OBSERVER })));
    await denied(set(ref(observer, P("pairing")), { code: "ABC234", openedAt: serverTimestamp(), expiresAt: Date.now() + 1_000, epoch: 1, run: RUN }));
    await denied(set(ref(observer, P("station/audio")), audioSignal()));
    await denied(set(ref(observer, P("station/heartbeatAt")), serverTimestamp()));
    await denied(set(ref(observer, P("controller")), { uid: OBSERVER, pairedAt: serverTimestamp() }));
  });

  it("cada aparelho grava só a própria presença, no papel que de fato tem", async () => {
    await seedSession(S);
    const presence = (role: string, extra: Record<string, unknown> = {}) => ({ role, online: true, lastSeen: serverTimestamp(), ...extra });
    await allowed(set(ref(connect(OBSERVER), P(`presence/${OBSERVER}`)), presence("display")));
    await allowed(set(ref(connect(TEAM_LS), P(`presence/${TEAM_LS}`)), presence("team", { sectorId: "life_support" })));
    await allowed(set(ref(connect(PHONE), P(`presence/${PHONE}`)), presence("control")));
    await allowed(set(ref(connect(STATION), P(`presence/${STATION}`)), presence("station")));
    await denied(set(ref(connect(OBSERVER), P(`presence/${TEAM_LS}`)), presence("display")));
    await denied(set(ref(connect(OBSERVER), P(`presence/${OBSERVER}`)), presence("station")));
    await denied(set(ref(connect(PHONE_2), P(`presence/${PHONE_2}`)), presence("control")));
    await denied(set(ref(connect(OBSERVER), P(`presence/${OBSERVER}`)), presence("display", { sectorId: "energy" })));
    await denied(set(ref(connect(OBSERVER), P(`presence/${OBSERVER}`)), presence("display", { extra: 1 })));
  });

  it("sinais da Estação: só a dona na época atual, com carimbo do servidor", async () => {
    await seedSession(S);
    const station = connect(STATION);
    await allowed(update(ref(station), { [P("station/heartbeatAt")]: serverTimestamp(), ...fresh(S) }));
    await allowed(update(ref(station), { [P("station/ready")]: { epoch: 1, at: serverTimestamp(), status: "ready" }, ...fresh(S) }));
    await allowed(update(ref(station), { [P("station/audio")]: audioSignal(), ...fresh(S) }));
    await denied(update(ref(station), { [P("station/heartbeatAt")]: Date.now() + 60_000, ...fresh(S) }));
    await denied(update(ref(station), { [P("station/ready")]: { epoch: 2, at: serverTimestamp(), status: "ready" }, ...fresh(S) }));
    await denied(update(ref(station), { [P("station/audio")]: audioSignal({ volume: 3 }), ...fresh(S) }));
    await denied(set(ref(connect(PHONE), P("station/audio")), audioSignal({ unlocked: false })));
  });
});

describe("transferência de Estação", () => {
  const transferRequest = (uid: string, overrides: Record<string, unknown> = {}) => ({ uid, nonce: "fedcba9876543210", at: serverTimestamp(), expiresAt: Date.now() + 60_000, fromEpoch: 1, controllerPairedAt: 1000, ...overrides });
  const authorize = (db: ReturnType<typeof connect>, owner = STATION_B, epoch = 2) => update(ref(db), { [P("station/lease")]: { ownerUid: owner, epoch }, [P("station/transfer")]: null, [P("pairing")]: null });

  it("pedido da Estação nova, autorização no Controle e a antiga bloqueada na hora", async () => {
    const state = await seedSession(S);
    const newStation = connect(STATION_B);
    await allowed(set(ref(newStation, P("station/transfer")), transferRequest(STATION_B)));
    // Um segundo pedido não substitui o primeiro enquanto vale.
    await denied(set(ref(connect(OBSERVER), P("station/transfer")), transferRequest(OBSERVER)));
    // Só o Controle pareado autoriza, e só para o UID que pediu, uma época acima.
    await denied(authorize(connect(STATION_B)));
    await denied(authorize(connect(PHONE_2)));
    await denied(authorize(connect(PHONE), OBSERVER));
    await denied(authorize(connect(PHONE), STATION_B, 3));
    await allowed(authorize(connect(PHONE)));
    expect(await peek(P("station/lease"))).toEqual({ ownerUid: STATION_B, epoch: 2 });
    // A Estação antiga deixa de gravar imediatamente, inclusive com a época nova.
    const old = connect(STATION);
    await denied(update(ref(old), { [P("state")]: nextState(state), ...fresh(S, 1) }));
    await denied(update(ref(old), { [P("state")]: nextState(state), ...fresh(S, 2) }));
    await denied(get(ref(old, `sessions/${S}`)));
    // A nova só grava depois de adotar.
    await denied(update(ref(newStation), { [P("state")]: nextState(state), ...fresh(S, 2) }));
    await allowed(update(ref(newStation), { ...adoptionUpdate(state), ...fresh(S, 2) }));
  });

  it("sem Controle pareado não há transferência; pedido do próprio Controle ou da dona é recusado", async () => {
    await seedSession(S, { controller: null });
    await denied(set(ref(connect(STATION_B), P("station/transfer")), transferRequest(STATION_B, { controllerPairedAt: null })));
    await seedSession(S);
    await denied(set(ref(connect(STATION), P("station/transfer")), transferRequest(STATION)));
    await denied(set(ref(connect(PHONE), P("station/transfer")), transferRequest(PHONE)));
    await denied(set(ref(connect(STATION_B), P("station/transfer")), transferRequest(STATION_B, { fromEpoch: 2 })));
    await denied(set(ref(connect(STATION_B), P("station/transfer")), transferRequest(STATION_B, { controllerPairedAt: 999 })));
    await denied(set(ref(connect(STATION_B), P("station/transfer")), transferRequest(STATION_B, { expiresAt: Date.now() + 10 * 60_000 })));
  });

  it("pedido vencido não é autorizado; um Controle pareado depois não herda o pedido", async () => {
    await seedSession(S);
    await seed(P("station/transfer"), { uid: STATION_B, nonce: "fedcba9876543210", at: 1, expiresAt: Date.now() - 1_000, fromEpoch: 1, controllerPairedAt: 1000 });
    await denied(authorize(connect(PHONE)));
    await seed(P("station/transfer"), { uid: STATION_B, nonce: "fedcba9876543210", at: 1, expiresAt: Date.now() + 60_000, fromEpoch: 1, controllerPairedAt: 1000 });
    await seed(P("controller"), { uid: PHONE_2, pairedAt: 2000 });
    await denied(authorize(connect(PHONE_2)));
  });
});

describe("revogação e Reiniciar sessão", () => {
  it("a Estação revoga o Controle; o celular perde a fila na hora", async () => {
    await seedSession(S);
    await denied(set(ref(connect(PHONE), P("controller")), null));
    await allowed(update(ref(connect(STATION)), { [P("controller")]: null, [P("pairing")]: null, [P("station/transfer")]: null, ...fresh(S) }));
    await denied(set(ref(connect(PHONE), P(`controlCommands/${CID}`)), controlRecord()));
  });

  function resetUpdate(overrides: Record<string, unknown> = {}, omit: string[] = []) {
    const values: Record<string, unknown> = {
      [P("state")]: initialState(S, STATION),
      [P("run")]: NEW_RUN,
      [P("controller")]: null,
      [P("pairing")]: null,
      [P("station/transfer")]: null,
      [P("controlCommands")]: null,
      [P("commands")]: null,
      [P("station/lastReset")]: { commandId: CID, by: PHONE, run: NEW_RUN, at: serverTimestamp(), message: "Executado pela Estação.", stateVersion: 1, writeEpoch: 1 },
      ...fresh(S),
      ...overrides,
    };
    for (const key of omit) delete values[P(key)];
    return values;
  }

  async function seedResetScenario() {
    const state = await seedSession(S);
    await seed(P("state"), { ...state, version: 7, phase: "DIAGNOSTIC" });
    await seed(P(`controlCommands/${CID}`), { ...controlRecord({ type: "RESET_SESSION", payload: null }), createdAt: 1 });
    await seed(P(`controlCommands/${CID2}`), { ...controlRecord({ id: CID2 }), createdAt: 2 });
    await seed(P("commands/t1"), { ...teamRecord("t1", { type: "CAST_VOTE", actor: leaderActor, decision: "WELCOME", nowMs: 1 }), submittedAt: 1 });
  }

  it("reinício completo e atômico: execução nova, versão 1, filas apagadas, Controle invalidado", async () => {
    await seedResetScenario();
    const station = connect(STATION);
    // Faltando qualquer parte, recusado.
    await denied(update(ref(station), resetUpdate({}, ["commands"])));
    await denied(update(ref(station), resetUpdate({}, ["controlCommands"])));
    await denied(update(ref(station), resetUpdate({}, ["controller"])));
    await denied(update(ref(station), resetUpdate({}, ["station/lastReset"])));
    await denied(update(ref(station), resetUpdate({}, ["run"])));
    await denied(update(ref(station), resetUpdate({ [P("run")]: RUN })));
    await denied(update(ref(station), resetUpdate({ [P("state")]: { ...initialState(S, STATION), version: 2 } })));
    await denied(update(ref(station), resetUpdate({ [P("controlCommands")]: { [CID2]: { ...controlRecord({ id: CID2 }), createdAt: 2 } } })));
    await denied(update(ref(station), resetUpdate({}, ["station/lastWrite"])));
    // Sem um pedido Reiniciar sessão do Controle, não há reinício.
    await denied(update(ref(station), resetUpdate({ [P("station/lastReset")]: { commandId: CID2, by: PHONE, run: NEW_RUN, at: serverTimestamp(), message: "x", stateVersion: 1, writeEpoch: 1 } })));
    // Ninguém além da Estação reinicia.
    await denied(update(ref(connect(PHONE)), resetUpdate()));
    await allowed(update(ref(station), resetUpdate()));
    expect(await peek(P("run"))).toBe(NEW_RUN);
    expect(await peek(P("state/version"))).toBe(1);
    expect(await peek(P("controlCommands"))).toBeNull();
    expect(await peek(P("commands"))).toBeNull();
    expect(await peek(P("controller"))).toBeNull();
    // O celular que pediu lê a confirmação, mas não cria mais nada.
    await allowed(get(ref(connect(PHONE), P("station/lastReset"))));
    await denied(get(ref(connect(PHONE_2), P("station/lastReset"))));
    await denied(set(ref(connect(PHONE), P(`controlCommands/${CID2}`)), controlRecord({ id: CID2, run: NEW_RUN })));
  });

  it("apagar as filas fora do reinício é recusado", async () => {
    await seedResetScenario();
    const station = connect(STATION);
    await denied(update(ref(station), { [P("controlCommands")]: null, ...fresh(S) }));
    await denied(update(ref(station), { [P("commands")]: null, ...fresh(S) }));
    await denied(update(ref(station), { [P("commands/t1")]: null, ...fresh(S) }));
  });
});

describe("isolamento entre sessões", () => {
  it("dono, Controle e equipe de uma sessão não agem na outra", async () => {
    await seedSession(S);
    const other = await seedSession(S2, { owner: STATION_B, controller: PHONE_2, leader: false });
    await denied(get(ref(connect(STATION), `sessions/${S2}`)));
    await denied(update(ref(connect(STATION)), { [P("state", S2)]: nextState(other), ...fresh(S2) }));
    await denied(set(ref(connect(PHONE), P(`controlCommands/${CID}`, S2)), controlRecord()));
    await denied(get(ref(connect(PHONE), P("controller", S2))));
    await denied(set(ref(connect(TEAM_LS), P("commands/t1", S2)), teamRecord("t1", { type: "CAST_VOTE", actor: leaderActor, decision: "WELCOME", nowMs: 1 })));
    await denied(update(ref(connect(PHONE)), { [P("station/lease", S2)]: { ownerUid: PHONE, epoch: 2 } }));
    // E o dono da vizinha também não age nesta.
    await denied(update(ref(connect(STATION_B)), { [P("controller")]: null, ...fresh(S) }));
  });
});
