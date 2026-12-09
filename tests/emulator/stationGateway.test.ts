import { afterAll, beforeAll, beforeEach, describe, expect, it } from "vitest";
import { applyCommand, OPENING_DURATION_MS, openingRun, type GameCommand, type TeamActor } from "../../src/domain";
import { createStationGateway, startStationRuntime, type StationGateway } from "../../src/firebase/stationGateway";
import { newControlCommandId, type ControlCommandDraft, type ControlCommandType } from "../../src/remote/controlProtocol";
import { newPairingNonce, PAIRING_MESSAGES, stationPairingView, controlPairingView, transferDigits } from "../../src/remote/pairing";
import { createStationProcessor } from "../../src/remote/stationProcessor";
import { clearDatabase, connect, denied, OBSERVER, peek, PHONE, PHONE_2, ref, seed, setupEnvironment, STATION, STATION_B, TEAM_EN, TEAM_LS, teardownEnvironment, update } from "./support";

/**
 * Gateway Firebase da Estação contra o emulador, com as regras reais carregadas (Checkpoint A4).
 */

const S = "sessao-gateway";
const LEADER: TeamActor = { kind: "team", sectorId: "life_support", deviceId: TEAM_LS };

function gatewayFor(uid: string, sessionId = S, serverNow?: () => number): StationGateway {
  return createStationGateway({ db: connect(uid), sessionId, uid, serverNow });
}

async function createSession(options: { controller?: boolean; serverNow?: () => number } = {}) {
  const station = gatewayFor(STATION, S, options.serverNow);
  const created = await station.createSession();
  expect(created.ok).toBe(true);
  if (options.controller !== false) await seed(`sessions/${S}/controller`, { uid: PHONE, pairedAt: 1000 });
  return station;
}

async function controlDraft(type: ControlCommandType, payload: Record<string, unknown> = {}, by = PHONE): Promise<ControlCommandDraft> {
  const run = await peek(`sessions/${S}/run`);
  const epoch = await peek(`sessions/${S}/station/lease/epoch`);
  return { id: newControlCommandId(), by, epoch, run, type, payload } as ControlCommandDraft;
}

let teamCounter = 0;
function teamEntry(command: Omit<GameCommand, "actor" | "nowMs"> & Record<string, unknown>, actor: TeamActor = LEADER) {
  teamCounter += 1;
  return { id: `team-${Date.now()}-${teamCounter}`, command: { ...command, actor, nowMs: Date.now() } as GameCommand };
}

const registerLeader = () => teamEntry({ type: "REGISTER_LEADER", participantId: "p-ls-1", name: "Ana" });

beforeAll(async () => {
  await setupEnvironment();
});

beforeEach(async () => {
  await clearDatabase();
});

afterAll(async () => {
  await teardownEnvironment();
});

describe("gateway: leitura, gravação atômica e diagnóstico", () => {
  it("lê a sessão inteira só como Estação e diagnostica recusas como o modelo em memória", async () => {
    const station = await createSession();
    const snapshot = await station.read();
    expect(snapshot.station).toEqual({ ownerUid: STATION, epoch: 1 });
    expect(snapshot.state.adminUid).toBe(STATION);
    const next = { ...snapshot.state, version: snapshot.state.version + 1 };
    expect(await station.commit({ writerUid: STATION, writeEpoch: 1, state: { expectedVersion: 1, next } })).toMatchObject({ ok: true });
    // Mesma gravação de novo: a versão já andou.
    expect(await station.commit({ writerUid: STATION, writeEpoch: 1, state: { expectedVersion: 1, next } })).toEqual({ ok: false, reason: "version-conflict" });
    // Época antiga e outra conta.
    expect(await station.commit({ writerUid: STATION, writeEpoch: 0, state: { expectedVersion: 2, next: { ...next, version: 3 } } })).toEqual({ ok: false, reason: "stale-epoch" });
    const intruder = gatewayFor(OBSERVER);
    expect(await intruder.commit({ writerUid: OBSERVER, writeEpoch: 1, state: { expectedVersion: 2, next: { ...next, version: 3 } } })).toEqual({ ok: false, reason: "not-owner" });
    // Quem não é a Estação recebe só a parte pública: sem código, sem filas.
    const publicView = await intruder.read();
    expect(publicView.station.ownerUid).toBe(STATION);
    expect(publicView.controlCommands).toEqual({});
    expect(publicView.pairing).toBeNull();
  });
});

describe("gateway: pareamento", () => {
  it("abre, solicita, mostra os mesmos dígitos, confirma e o código não serve mais", async () => {
    const station = await createSession({ controller: false });
    const opened = await station.pair.open({ by: STATION, epoch: 1 });
    expect(opened.ok).toBe(true);
    if (!opened.ok) return;
    const phone = gatewayFor(PHONE);
    expect((await phone.pair.request({ uid: PHONE, code: opened.value.code === "AAAAAA" ? "BBBBBB" : "AAAAAA", nonce: newPairingNonce() })).ok).toBe(false);
    const requested = await phone.pair.request({ uid: PHONE, code: opened.value.code, nonce: newPairingNonce() });
    expect(requested.ok).toBe(true);
    // Repetir do mesmo aparelho devolve a mesma solicitação; outro aparelho não entra.
    const again = await phone.pair.request({ uid: PHONE, code: opened.value.code, nonce: newPairingNonce() });
    expect(again.ok && requested.ok && again.value.nonce === requested.value.nonce).toBe(true);
    expect(await gatewayFor(PHONE_2).pair.request({ uid: PHONE_2, code: opened.value.code, nonce: newPairingNonce() })).toMatchObject({ ok: false });

    const seenByStation = stationPairingView(await station.read(), station.serverNow());
    expect(seenByStation.kind).toBe("open");
    const stationSnapshot = await station.read();
    const phoneDigits = controlPairingView(stationSnapshot, PHONE);
    expect(seenByStation.kind === "open" && phoneDigits.kind === "waiting" && seenByStation.request?.digits === phoneDigits.digits).toBe(true);

    expect(await station.pair.confirm({ by: STATION, epoch: 1 })).toEqual({ ok: true, value: { uid: PHONE } });
    expect(await peek(`sessions/${S}/pairing`)).toBeNull();
    expect(await gatewayFor(PHONE_2).pair.request({ uid: PHONE_2, code: opened.value.code, nonce: newPairingNonce() })).toMatchObject({ ok: false, reason: "alreadyPaired" });
    // O Controle pede e a Estação executa.
    const energy = (await station.read()).state.resources.energy;
    const draft = await controlDraft("ADJUST_RESOURCE", { resource: "energy", delta: -4, reason: "Teste" });
    expect(await phone.submitControl(draft)).toBe("created");
    expect(await phone.submitControl(draft)).toBe("duplicate");
    const report = await createStationProcessor({ store: station, uid: STATION, epoch: 1 }).drain();
    expect(report.processed).toEqual([{ queue: "control", id: draft.id, outcome: "done" }]);
    const own = await new Promise<Record<string, any>>((resolve) => {
      const stop = phone.subscribeOwnControlCommands((records) => {
        if ((records[draft.id] as { status?: string } | undefined)?.status === "done") {
          stop();
          resolve(records);
        }
      });
    });
    expect(own[draft.id].ack).toMatchObject({ message: "Executado pela Estação.", writeEpoch: 1, stateVersion: 2 });
    expect((await station.read()).state.resources.energy).toBe(energy - 4);
  });

  it("revogação: comandos abertos falham e o celular perde a fila", async () => {
    const station = await createSession();
    const phone = gatewayFor(PHONE);
    const draft = await controlDraft("PAUSE_GLOBAL", { reason: "Intervalo" });
    expect(await phone.submitControl(draft)).toBe("created");
    expect(await station.pair.revoke({ by: STATION, epoch: 1 })).toEqual({ ok: true, value: undefined });
    const record = await peek(`sessions/${S}/controlCommands/${draft.id}`);
    expect(record.status).toBe("error");
    expect(record.ack.message).toBe(PAIRING_MESSAGES.revoked);
    expect(await phone.submitControl(await controlDraft("RESUME_GLOBAL"))).toBe("denied");
  });
});

describe("gateway: processadora contra o emulador", () => {
  it("aplica o prólogo dirigido com a linha do tempo aceita pelas regras reais", async () => {
    const station = await createSession();
    const team = gatewayFor(TEAM_LS);
    const phone = gatewayFor(PHONE);
    expect(await team.submitTeam(registerLeader())).toBe("created");
    await createStationProcessor({ store: station, uid: STATION, epoch: 1 }).drain();

    const warmup = await controlDraft("ENTER_PHASE", { phase: "WARMUP" });
    expect(await phone.submitControl(warmup)).toBe("created");
    await createStationProcessor({ store: station, uid: STATION, epoch: 1 }).drain();

    const draft = await controlDraft("START_DIRECTED_OPENING");
    expect(await phone.submitControl(draft)).toBe("created");
    const report = await createStationProcessor({ store: station, uid: STATION, epoch: 1 }).drain();
    expect(report.processed).toEqual([{ queue: "control", id: draft.id, outcome: "done" }]);

    const after = await station.read();
    expect(after.state.phase).toBe("OPENING");
    expect(after.state.openingTimelineMs).toBe(0);
    expect((after.controlCommands[draft.id] as { status?: string }).status).toBe("done");
  });

  it("duas processadoras concorrentes aplicam cada pedido exatamente uma vez", async () => {
    const station = await createSession();
    const team = gatewayFor(TEAM_LS);
    const phone = gatewayFor(PHONE);
    expect(await team.submitTeam(registerLeader())).toBe("created");
    const first = createStationProcessor({ store: station, uid: STATION, epoch: 1 });
    await first.drain();
    const before = await station.read();
    const oxygen = before.state.resources.oxygen;

    for (let index = 2; index <= 4; index += 1) expect(await team.submitTeam(teamEntry({ type: "ADD_PARTICIPANT", participantId: `p-ls-${index}`, name: `Pessoa ${index}` }))).toBe("created");
    for (let index = 0; index < 2; index += 1) expect(await phone.submitControl(await controlDraft("ADJUST_RESOURCE", { resource: "oxygen", delta: -1, reason: "teste" }))).toBe("created");

    const secondConnection = gatewayFor(STATION);
    const a = createStationProcessor({ store: station, uid: STATION, epoch: 1 });
    const b = createStationProcessor({ store: secondConnection, uid: STATION, epoch: 1 });
    await Promise.all([a.drain(), b.drain()]);
    await Promise.all([a.drain(), b.drain()]);

    const after = await station.read();
    expect(after.state.version).toBe(before.state.version + 5);
    expect(after.state.sectors.life_support.participantIds).toHaveLength(4);
    expect(after.state.resources.oxygen).toBe(oxygen - 2);
    const statuses = [...Object.values(after.controlCommands), ...Object.values(after.teamCommands)].map((record: any) => record.status);
    expect(statuses.every((status) => status === "done")).toBe(true);
  });

  it("queda antes da confirmação: o pedido em 'executando' é retomado e aplicado uma vez", async () => {
    const station = await createSession();
    const phone = gatewayFor(PHONE);
    const draft = await controlDraft("ADJUST_RESOURCE", { resource: "energy", delta: -3, reason: "teste" });
    await phone.submitControl(draft);
    const start = await station.read();
    // A processadora anterior marcou "executando" e caiu antes do done.
    expect(await station.commit({ writerUid: STATION, writeEpoch: 1, queue: { queue: "control", id: draft.id, status: "processing" } })).toMatchObject({ ok: true });
    const team = gatewayFor(TEAM_LS);
    const entry = registerLeader();
    await team.submitTeam(entry);
    expect(await station.commit({ writerUid: STATION, writeEpoch: 1, queue: { queue: "team", id: entry.id, status: "processing" } })).toMatchObject({ ok: true });

    const recovered = createStationProcessor({ store: gatewayFor(STATION), uid: STATION, epoch: 1 });
    const report = await recovered.drain();
    expect(report.processed.map((item) => item.outcome)).toEqual(["done", "done"]);
    const after = await station.read();
    expect(after.state.version).toBe(start.state.version + 2);
    expect(after.state.resources.energy).toBe(start.state.resources.energy - 3);
    expect(after.state.sectors.life_support.leaderDeviceId).toBe(TEAM_LS);
  });

  it("queda depois da confirmação: nada é reaplicado", async () => {
    const station = await createSession();
    const phone = gatewayFor(PHONE);
    await phone.submitControl(await controlDraft("ADJUST_RESOURCE", { resource: "energy", delta: -3, reason: "teste" }));
    await createStationProcessor({ store: station, uid: STATION, epoch: 1 }).drain();
    const done = await station.read();
    const restarted = createStationProcessor({ store: gatewayFor(STATION), uid: STATION, epoch: 1 });
    const report = await restarted.drain();
    expect(report.processed).toEqual([]);
    const after = await station.read();
    expect(after.state.version).toBe(done.state.version);
    expect(after.state.resources.energy).toBe(done.state.resources.energy);
  });

  it("a fila das equipes anda sem Controle pareado", async () => {
    const station = await createSession({ controller: false });
    const team = gatewayFor(TEAM_LS);
    const other = gatewayFor(TEAM_EN);
    await team.submitTeam(registerLeader());
    await other.submitTeam(teamEntry({ type: "REGISTER_LEADER", participantId: "p-en-1", name: "Caio" }, { kind: "team", sectorId: "energy", deviceId: TEAM_EN }));
    const report = await createStationProcessor({ store: station, uid: STATION, epoch: 1 }).drain();
    expect(report.processed.map((item) => item.outcome)).toEqual(["done", "done"]);
    const after = await station.read();
    expect(after.controller).toBeNull();
    expect(after.state.sectors.energy.leaderDeviceId).toBe(TEAM_EN);
    // Depois do registro, o terminal do líder segue enviando; outro aparelho não.
    expect(await team.submitTeam(teamEntry({ type: "ADD_PARTICIPANT", participantId: "p-ls-2", name: "Bia" }))).toBe("created");
    expect(await other.submitTeam(teamEntry({ type: "ADD_PARTICIPANT", participantId: "p-x", name: "X" }, { kind: "team", sectorId: "life_support", deviceId: TEAM_EN }))).toBe("denied");
  });

  it("eventos automáticos só pela Estação", async () => {
    const clock = { ms: Date.now() };
    const station = await createSession({ serverNow: () => clock.ms });
    const phone = gatewayFor(PHONE);
    const processor = createStationProcessor({ store: station, uid: STATION, epoch: 1, now: () => clock.ms });
    for (const phase of ["WARMUP", "OPENING"]) {
      await phone.submitControl(await controlDraft("ENTER_PHASE", { phase }));
      await processor.drain();
    }
    const opening = await station.read();
    expect(opening.state.phase).toBe("OPENING");
    clock.ms += OPENING_DURATION_MS;
    // Fora da Estação, ninguém grava o fim da abertura, nem com o carimbo de frescor.
    const run = openingRun(opening.state)!;
    const completed = applyCommand(opening.state, { type: "COMPLETE_OPENING", actor: { kind: "system" }, runId: run.runId, diagnosticDurationMs: 0, nowMs: clock.ms });
    for (const uid of [PHONE, OBSERVER, TEAM_LS]) {
      await denied(update(ref(connect(uid)), { [`sessions/${S}/state`]: JSON.parse(JSON.stringify(completed)), [`sessions/${S}/station/lastWrite`]: { epoch: 1, at: { ".sv": "timestamp" } } }));
    }
    expect((await processor.tick()).applied).toEqual(["COMPLETE_OPENING"]);
    const after = await station.read();
    expect(after.state.phase).toBe("DIAGNOSTIC");
    expect(after.state.events.filter((event) => event.type === "OPENING_COMPLETED")).toHaveLength(1);
    expect((await processor.tick()).applied).toEqual([]);
  });

  it("Reiniciar sessão pelo Controle: execução nova, filas apagadas, pareamento desfeito e confirmação legível", async () => {
    const station = await createSession();
    const phone = gatewayFor(PHONE);
    const team = gatewayFor(TEAM_LS);
    await team.submitTeam(registerLeader());
    const processor = createStationProcessor({ store: station, uid: STATION, epoch: 1 });
    await processor.drain();
    const before = await station.read();
    const reset = await controlDraft("RESET_SESSION");
    await phone.submitControl(reset);
    await team.submitTeam(teamEntry({ type: "ADD_PARTICIPANT", participantId: "p-ls-2", name: "Bia" }));
    const report = await processor.drain();
    expect(report.processed[0]).toEqual({ queue: "control", id: reset.id, outcome: "done" });
    const after = await station.read();
    expect(after.run).not.toBe(before.run);
    expect(after.state.version).toBe(1);
    expect(after.controller).toBeNull();
    expect(after.controlCommands).toEqual({});
    expect(after.teamCommands).toEqual({});
    expect(await phone.readLastReset()).toMatchObject({ commandId: reset.id, by: PHONE, run: after.run, stateVersion: 1, writeEpoch: 1 });
    expect(await phone.submitControl(await controlDraft("PAUSE_GLOBAL", { reason: "x" }))).toBe("denied");
  });
});

describe("gateway: transferência e adoção automática", () => {
  it("a Estação antiga para na hora e a nova adota antes de processar qualquer fila", async () => {
    const stationA = await createSession();
    const oldProcessor = createStationProcessor({ store: stationA, uid: STATION, epoch: 1 });
    const team = gatewayFor(TEAM_LS);
    await team.submitTeam(registerLeader());

    const stationB = gatewayFor(STATION_B);
    const phone = gatewayFor(PHONE);
    const requested = await stationB.pair.requestTransfer({ uid: STATION_B, nonce: newPairingNonce() });
    expect(requested.ok).toBe(true);
    // Mesmos dígitos na Estação nova e no Controle.
    const digitsSnapshot = await stationA.read();
    expect(transferDigits(digitsSnapshot)).not.toBeNull();
    expect(await phone.pair.authorizeTransfer({ uid: PHONE })).toEqual({ ok: true, value: { epoch: 2 } });

    // Antiga: nem processa, nem grava, nem lê a sessão.
    const oldReport = await oldProcessor.drain();
    expect(oldReport.superseded).toBe(true);
    expect(oldReport.processed).toEqual([]);
    const current = await stationA.read();
    expect(await stationA.commit({ writerUid: STATION, writeEpoch: 1, state: { expectedVersion: current.state.version, next: { ...current.state, version: current.state.version + 1 } } })).toEqual({ ok: false, reason: "not-owner" });

    // Nova: antes de adotar, a processadora só espera.
    const waiting = createStationProcessor({ store: stationB, uid: STATION_B, epoch: 2 });
    const waitReport = await waiting.drain();
    expect(waitReport.awaitingAdoption).toBe(true);
    expect(waitReport.processed).toEqual([]);

    const runtime = await startStationRuntime({ gateway: stationB, tickMs: 60_000, heartbeatMs: 60_000 });
    expect(runtime.status).toBe("running");
    runtime.stop();
    const after = await stationB.read();
    expect(after.state.adminUid).toBe(STATION_B);
    const types = after.state.events.map((event) => event.type);
    expect(types.indexOf("STATION_TRANSFERRED")).toBeGreaterThanOrEqual(0);
    expect(types.indexOf("STATION_TRANSFERRED")).toBeLessThan(types.indexOf("LEADER_REGISTERED"));
    expect(Object.values(after.teamCommands).map((record: any) => record.status)).toEqual(["done"]);
    expect(await peek(`sessions/${S}/station/heartbeatAt`)).toEqual(expect.any(Number));
  });

  it("a Estação substituída nem chega a ligar", async () => {
    await createSession();
    const runtime = await startStationRuntime({ gateway: gatewayFor(STATION_B) });
    expect(runtime.status).toBe("superseded");
  });
});

describe("gateway: sinais e presença", () => {
  it("prontidão, áudio e presença da Estação; o observador só lê", async () => {
    const station = await createSession();
    const audio = { status: "running" as const, silentByChoice: false, mix: { master: 0.9, ambience: 0.7, effects: 0.8, alarms: 0.75, phi: 0.85, muted: false, phiMode: "normal" as const }, paused: false, halted: false, finished: false, missingAssets: 0, unlocked: true };
    expect(await station.setReady(1, { status: "ready" })).toBe(true);
    expect(await station.setAudioStatus(1, audio)).toBe(true);
    expect(await station.setReady(0, { status: "ready" })).toBe(false);
    const leave = await station.connectPresence("station");
    expect(await peek(`sessions/${S}/presence/${STATION}`)).toMatchObject({ role: "station", online: true });
    await leave();
    expect(await peek(`sessions/${S}/presence/${STATION}`)).toBeNull();
    const observer = gatewayFor(OBSERVER);
    expect(await observer.setAudioStatus(1, { ...audio, status: "locked", unlocked: false, mix: { ...audio.mix, muted: true } })).toBe(false);
    await observer.connectPresence("display");
    await expect(observer.connectPresence("station")).rejects.toThrow();
    const state = await new Promise((resolve) => {
      const stop = observer.subscribeState((value) => {
        stop();
        resolve(value);
      });
    });
    expect(state).toMatchObject({ id: S, version: 1 });
  });
});
