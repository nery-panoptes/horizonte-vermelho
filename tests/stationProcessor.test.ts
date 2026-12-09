import { describe, expect, it, vi } from "vitest";
import { PHASE_DURATIONS_MS } from "../src/app/config";
import { createInitialSession, OPENING_DURATION_MS, SECTOR_IDS, type GameCommand, type SessionState, type TeamActor } from "../src/domain";
import { newControlCommandId, type ControlCommandDraft, type ControlCommandRecord } from "../src/remote/controlProtocol";
import { checkAtomicWrite, createMemorySessionStore, type AtomicWrite, type MemorySessionStore, type SessionStore, type TeamCommandRecord } from "../src/remote/sessionStore";
import { createStationProcessor, INVALID_CONTROL_MESSAGE, INVALID_TEAM_MESSAGE, orderPendingWork, type StationProcessor } from "../src/remote/stationProcessor";
import { dueSystemCommands, dutiesFor, type SessionRole } from "../src/remote/stationDuties";

const STATION = "station-uid";
const CONTROLLER = "controller-uid";
const RUN = "run-1";

function setup(options: { controller?: string | null; state?: SessionState; epoch?: number; startMs?: number } = {}) {
  const clock = { ms: options.startMs ?? 1_000 };
  const now = () => clock.ms;
  const store = createMemorySessionStore(
    { state: options.state ?? createInitialSession("s1", STATION), run: RUN, station: { ownerUid: STATION, epoch: options.epoch ?? 1 }, controller: options.controller === null ? null : { uid: options.controller ?? CONTROLLER } },
    { now },
  );
  const processor = (overrides: Partial<Parameters<typeof createStationProcessor>[0]> = {}) => createStationProcessor({ store, uid: STATION, epoch: options.epoch ?? 1, now, newRunId: () => "run-2", ...overrides });
  return { clock, store, processor };
}

function controlDraft(type: ControlCommandDraft["type"], payload: ControlCommandDraft["payload"] = {}, overrides: Partial<ControlCommandDraft> = {}): ControlCommandDraft {
  return { id: newControlCommandId(), by: CONTROLLER, epoch: 1, run: RUN, type, payload, ...overrides };
}

const leader = (sectorId: TeamActor["sectorId"]): TeamActor => ({ kind: "team", sectorId, deviceId: `phone-${sectorId}` });

function registerLeader(sectorId: TeamActor["sectorId"], nowMs = 1_000) {
  const actor = leader(sectorId);
  const command: GameCommand = { type: "REGISTER_LEADER", actor, participantId: `p-${sectorId}`, name: `Líder ${sectorId}`, nowMs };
  return { id: `team-${sectorId}`, command, submittedBy: actor.deviceId };
}

const control = (store: MemorySessionStore, id: string) => store.peek().controlCommands[id] as ControlCommandRecord;
const team = (store: MemorySessionStore, id: string) => store.peek().teamCommands[id] as TeamCommandRecord;
const eventsOf = (store: MemorySessionStore, type: string) => store.peek().state.events.filter((event) => event.type === type);

/** Envolve o armazenamento e derruba a Estação na n-ésima gravação que altera o estado. */
function crashing(store: SessionStore, when: "before" | "after", nth = 1): SessionStore {
  let seen = 0;
  return {
    read: () => store.read(),
    async commit(write) {
      if (!write.state && !write.reset) return store.commit(write);
      seen += 1;
      if (seen !== nth) return store.commit(write);
      if (when === "before") throw new Error("queda da Estação antes da gravação");
      await store.commit(write);
      throw new Error("queda da Estação depois da gravação");
    },
  };
}

describe("idempotência", () => {
  it("id repetido na fila administrativa é aplicado uma única vez", async () => {
    const { store, processor } = setup();
    const draft = controlDraft("ADJUST_RESOURCE", { resource: "oxygen", delta: -5, reason: "Teste" });
    expect(await store.submitControl(draft)).toBe("created");
    expect(await store.submitControl(draft)).toBe("duplicate");
    const station = processor();
    await station.drain();
    await station.drain();
    expect(eventsOf(store, "RESOURCE_ADJUSTED")).toHaveLength(1);
    expect(store.peek().state.resources.oxygen).toBe(95);
    expect(control(store, draft.id)).toMatchObject({ status: "done", ack: { stateVersion: 2, writeEpoch: 1 } });
  });

  it("id repetido na fila das equipes é aplicado uma única vez", async () => {
    const { store, processor } = setup();
    const entry = registerLeader("energy");
    await store.submitTeam(entry);
    expect(await store.submitTeam(entry)).toBe("duplicate");
    await processor().drain();
    await processor().drain();
    expect(eventsOf(store, "LEADER_REGISTERED")).toHaveLength(1);
    expect(team(store, entry.id)).toMatchObject({ status: "done", processedAt: 1_000 });
  });
});

describe("atomicidade: estado e conclusão juntos", () => {
  it("toda gravação que muda o estado leva a conclusão do pedido na mesma operação", async () => {
    const { store, processor } = setup();
    const writes: AtomicWrite[] = [];
    const spy: SessionStore = { read: () => store.read(), commit: (write) => { writes.push(write); return store.commit(write); } };
    await store.submitControl(controlDraft("ENTER_PHASE", { phase: "WARMUP" }));
    await store.submitTeam(registerLeader("biohabitat"));
    await createStationProcessor({ store: spy, uid: STATION, epoch: 1, now: () => 1_000 }).drain();
    const stateWrites = writes.filter((write) => write.state);
    expect(stateWrites).toHaveLength(2);
    for (const write of stateWrites) expect(write.queue?.status).toBe("done");
    const [first] = Object.values(store.peek().controlCommands) as ControlCommandRecord[];
    expect(first.ack!.stateVersion).toBe(2);
    expect(store.peek().state.version).toBe(3);
  });

  it("tudo ou nada: se a conclusão é recusada, o estado também não muda", async () => {
    const { store } = setup();
    const draft = controlDraft("PAUSE_GLOBAL", { reason: "Dúvida" });
    await store.submitControl(draft);
    const before = store.peek();
    const next = { ...before.state, version: 2, pause: { reason: "x", pausedAtMs: 0, pausedBy: STATION } };
    // Conclusão sem confirmação válida: a gravação inteira é recusada.
    const result = await store.commit({ writerUid: STATION, writeEpoch: 1, state: { expectedVersion: 1, next }, queue: { queue: "control", id: draft.id, status: "done" } });
    expect(result).toEqual({ ok: false, reason: "invalid-ack" });
    expect(store.peek()).toEqual(before);
  });

  it("pedido já concluído nunca é regravado, nem com estado novo junto", async () => {
    const { store, processor } = setup();
    const draft = controlDraft("ENTER_PHASE", { phase: "WARMUP" });
    await store.submitControl(draft);
    await processor().drain();
    const before = store.peek();
    const next = { ...before.state, version: before.state.version + 1 };
    const ack = { message: "de novo", stateVersion: next.version, writeEpoch: 1 };
    expect(await store.commit({ writerUid: STATION, writeEpoch: 1, state: { expectedVersion: before.state.version, next }, queue: { queue: "control", id: draft.id, status: "done", ack } })).toEqual({ ok: false, reason: "already-final" });
    expect(await store.commit({ writerUid: STATION, writeEpoch: 1, queue: { queue: "control", id: draft.id, status: "error", ack: { ...ack, stateVersion: null } } })).toEqual({ ok: false, reason: "already-final" });
    expect(store.peek()).toEqual(before);
  });

  it("erro e 'executando' nunca carregam estado novo; versão só avança de um em um", () => {
    const { store } = setup();
    const snapshot = store.peek();
    snapshot.controlCommands["ctl-x"] = { status: "pending" };
    const next = { ...snapshot.state, version: 2 };
    expect(checkAtomicWrite(snapshot, { writerUid: STATION, writeEpoch: 1, state: { expectedVersion: 1, next }, queue: { queue: "control", id: "ctl-x", status: "error", ack: { message: "x", stateVersion: null, writeEpoch: 1 } } })).toBe("invalid-write");
    expect(checkAtomicWrite(snapshot, { writerUid: STATION, writeEpoch: 1, state: { expectedVersion: 1, next: { ...next, version: 3 } } })).toBe("invalid-state");
    expect(checkAtomicWrite(snapshot, { writerUid: STATION, writeEpoch: 1, state: { expectedVersion: 0, next } })).toBe("version-conflict");
    expect(checkAtomicWrite(snapshot, { writerUid: STATION, writeEpoch: 1, state: { expectedVersion: 1, next: { ...next, adminUid: CONTROLLER } } })).toBe("invalid-state");
  });
});

describe("queda e recuperação", () => {
  it("queda antes da gravação atômica: o pedido é retomado e aplicado uma vez", async () => {
    const { store } = setup();
    const draft = controlDraft("ADJUST_RESOURCE", { resource: "energy", delta: -1, reason: "Ajuste" });
    await store.submitControl(controlDraft("ENTER_PHASE", { phase: "WARMUP" }));
    await createStationProcessor({ store, uid: STATION, epoch: 1, now: () => 1_000 }).drain();
    await store.submitControl(draft);
    const first = createStationProcessor({ store: crashing(store, "before"), uid: STATION, epoch: 1, now: () => 2_000 });
    await expect(first.drain()).rejects.toThrow(/antes da gravação/);
    expect(control(store, draft.id).status).toBe("processing");
    expect(eventsOf(store, "RESOURCE_ADJUSTED")).toHaveLength(0);

    await createStationProcessor({ store, uid: STATION, epoch: 1, now: () => 3_000 }).drain();
    expect(eventsOf(store, "RESOURCE_ADJUSTED")).toHaveLength(1);
    expect(control(store, draft.id).status).toBe("done");
  });

  it("queda depois da gravação atômica: estado e conclusão já estão gravados e nada se repete", async () => {
    const { store } = setup();
    const draft = controlDraft("ENTER_PHASE", { phase: "WARMUP" });
    await store.submitControl(draft);
    await expect(createStationProcessor({ store: crashing(store, "after"), uid: STATION, epoch: 1, now: () => 1_000 }).drain()).rejects.toThrow(/depois da gravação/);
    expect(store.peek().state.phase).toBe("WARMUP");
    expect(control(store, draft.id)).toMatchObject({ status: "done", ack: { stateVersion: 2 } });
    const report = await createStationProcessor({ store, uid: STATION, epoch: 1, now: () => 2_000 }).drain();
    expect(report.processed).toEqual([]);
    expect(eventsOf(store, "PHASE_ENTERED")).toHaveLength(1);
  });

  it("pedido abandonado em 'executando' é recuperado sem duplicar o efeito", async () => {
    const { store, processor } = setup();
    const draft = controlDraft("ADJUST_RESOURCE", { resource: "hull", delta: -10, reason: "Teste" });
    store.putRaw("control", draft.id, { ...draft, createdAt: 500, status: "processing" });
    const entry = registerLeader("communications");
    store.putRaw("team", entry.id, { ...entry, submittedAt: 600, status: "processing" });
    await processor().drain();
    expect(store.peek().state.resources.hull).toBe(90);
    expect(eventsOf(store, "LEADER_REGISTERED")).toHaveLength(1);
    expect(control(store, draft.id).status).toBe("done");
    expect(team(store, entry.id).status).toBe("done");
  });
});

describe("época e execução", () => {
  it("época antiga não processa nem confirma depois que outra Estação assume", async () => {
    const { store, processor } = setup();
    const onSuperseded = vi.fn();
    const old = processor({ onSuperseded });
    await store.submitControl(controlDraft("ENTER_PHASE", { phase: "WARMUP" }));
    store.setStation({ ownerUid: STATION, epoch: 2 });
    const report = await old.drain();
    expect(report).toMatchObject({ processed: [], superseded: true });
    expect(old.superseded).toBe(true);
    expect(onSuperseded).toHaveBeenCalledTimes(1);
    expect(store.peek().state.phase).toBe("SETUP");
    expect(await store.commit({ writerUid: STATION, writeEpoch: 1, state: { expectedVersion: 1, next: { ...store.peek().state, version: 2 } } })).toEqual({ ok: false, reason: "stale-epoch" });
    expect((await old.tick()).superseded).toBe(true);
  });

  it("troca de Estação no meio do pedido: a gravação final da época antiga é recusada", async () => {
    const { store } = setup();
    const draft = controlDraft("PAUSE_GLOBAL", { reason: "Dúvida" });
    await store.submitControl(controlDraft("ENTER_PHASE", { phase: "WARMUP" }));
    await createStationProcessor({ store, uid: STATION, epoch: 1, now: () => 1_000 }).drain();
    await store.submitControl(draft);
    const takeover: SessionStore = {
      read: () => store.read(),
      async commit(write) {
        const result = await store.commit(write);
        if (write.queue?.status === "processing") store.setStation({ ownerUid: "outra-estacao", epoch: 2 });
        return result;
      },
    };
    const report = await createStationProcessor({ store: takeover, uid: STATION, epoch: 1, now: () => 2_000 }).drain();
    expect(report.superseded).toBe(true);
    expect(store.peek().state.pause).toBeNull();
    expect(control(store, draft.id).status).toBe("processing");
  });

  it("pedido feito numa época anterior recebe erro, sem alterar o estado", async () => {
    const { store, processor } = setup({ epoch: 2 });
    const draft = controlDraft("ENTER_PHASE", { phase: "WARMUP" }, { epoch: 1 });
    await store.submitControl(draft);
    await processor().drain();
    expect(control(store, draft.id)).toMatchObject({ status: "error", ack: { stateVersion: null, writeEpoch: 2 } });
    expect(control(store, draft.id).ack!.message).toMatch(/troca de Estação/);
    expect(store.peek().state.version).toBe(1);
  });

  it("pedido de uma execução anterior ao reinício é recusado", async () => {
    const { store, processor } = setup();
    const draft = controlDraft("ENTER_PHASE", { phase: "WARMUP" }, { run: "run-0" });
    await store.submitControl(draft);
    await processor().drain();
    expect(control(store, draft.id)).toMatchObject({ status: "error", ack: { message: "Pedido de uma execução anterior ao reinício da sessão." } });
    expect(store.peek().state.phase).toBe("SETUP");
  });

  it("Reiniciar sessão: estado novo, execução nova, filas apagadas e pareamento desfeito numa só gravação", async () => {
    const { store, processor } = setup();
    await store.submitControl(controlDraft("ENTER_PHASE", { phase: "WARMUP" }));
    await store.submitTeam(registerLeader("energy"));
    await processor().drain();
    const reset = controlDraft("RESET_SESSION");
    await store.submitControl(reset);
    await processor().drain();
    const after = store.peek();
    expect(after).toMatchObject({ run: "run-2", controller: null, teamCommands: {} });
    expect(after.state).toEqual(createInitialSession("s1", STATION));
    expect(Object.keys(after.controlCommands)).toEqual([reset.id]);
    expect(control(store, reset.id)).toMatchObject({ status: "done", ack: { stateVersion: 1 } });
  });

  it("pausar, retomar e mudar de fase mantêm o pareamento", async () => {
    const { clock, store, processor } = setup();
    for (const draft of [controlDraft("ENTER_PHASE", { phase: "WARMUP" }), controlDraft("ENTER_PHASE", { phase: "OPENING" }), controlDraft("PAUSE_GLOBAL", { reason: "Dúvida" }), controlDraft("RESUME_GLOBAL")]) {
      await store.submitControl(draft);
      clock.ms += 10;
    }
    await processor().drain();
    expect(store.peek().controller).toEqual({ uid: CONTROLLER });
    expect(Object.values(store.peek().controlCommands).every((record) => (record as ControlCommandRecord).status === "done")).toBe(true);
  });

  it("aparelho que não é o controle pareado recebe erro", async () => {
    const { store, processor } = setup();
    const draft = controlDraft("ENTER_PHASE", { phase: "WARMUP" }, { by: "intruso" });
    await store.submitControl(draft);
    await processor().drain();
    expect(control(store, draft.id)).toMatchObject({ status: "error", ack: { message: "Este aparelho não é o controle pareado." } });
  });
});

describe("fila das equipes sem o Controle", () => {
  it("processa cadastro e respostas com o controle desligado e sem pareamento", async () => {
    const { clock, store, processor } = setup({ controller: null });
    for (const sectorId of ["life_support", "energy", "biohabitat", "communications"] as const) {
      await store.submitTeam(registerLeader(sectorId));
      clock.ms += 10;
    }
    const add: GameCommand = { type: "ADD_PARTICIPANT", actor: leader("energy"), participantId: "p-extra", name: "Iara", nowMs: 1_100 };
    await store.submitTeam({ id: "team-add", command: add, submittedBy: leader("energy").deviceId });
    const report = await processor().drain();
    expect(report.processed.map((item) => item.outcome)).toEqual(["done", "done", "done", "done", "done"]);
    expect(eventsOf(store, "LEADER_REGISTERED")).toHaveLength(4);
    expect(store.peek().state.sectors.energy.participantIds).toEqual(["p-energy", "p-extra"]);
  });
});

describe("eventos automáticos só na Estação", () => {
  it("só a Estação (e o /admin dono até o A5) dispara eventos e processa filas no modo remoto", () => {
    const remote = (role: SessionRole) => dutiesFor(role, { remote: true });
    expect(remote("station")).toEqual({ processQueues: true, systemTicks: ["COMPLETE_OPENING", "EVALUATE_CONTACT"] });
    for (const role of ["control", "team", "display"] as const) expect(remote(role), role).toEqual({ processQueues: false, systemTicks: [] });
  });

  it("o Controle não executa nada nem no protótipo local; o local mantém o comportamento atual", () => {
    expect(dutiesFor("control", { remote: false })).toEqual({ processQueues: false, systemTicks: [] });
    expect(dutiesFor("display", { remote: false }).systemTicks).toEqual(["COMPLETE_OPENING"]);
    expect(dutiesFor("admin", { remote: false })).toEqual({ processQueues: false, systemTicks: ["COMPLETE_OPENING", "EVALUATE_CONTACT"] });
  });

  it("a Estação conclui a abertura aos 90 s pelo próprio relógio, seguindo aula → credenciamento → abertura", async () => {
    const { clock, store, processor } = setup();
    const station = processor();
    await store.submitControl(controlDraft("ENTER_PHASE", { phase: "WARMUP" }));
    await station.drain();
    expect(store.peek().state.clock).toMatchObject({ status: "idle", durationMs: 0 });
    clock.ms = 2_000;
    await store.submitControl(controlDraft("ENTER_PHASE", { phase: "OPENING" }));
    await station.drain();
    expect(store.peek().state.phase).toBe("OPENING");
    clock.ms = 2_000 + OPENING_DURATION_MS - 1;
    expect((await station.tick()).applied).toEqual([]);
    clock.ms = 2_000 + OPENING_DURATION_MS;
    expect((await station.tick()).applied).toEqual(["COMPLETE_OPENING"]);
    expect(store.peek().state).toMatchObject({ phase: "DIAGNOSTIC", clock: { durationMs: PHASE_DURATIONS_MS.DIAGNOSTIC } });
    expect((await station.tick()).applied).toEqual([]);
    expect(eventsOf(store, "OPENING_COMPLETED")).toHaveLength(1);
  });

  it("a Estação arma o contato dez segundos após a conclusão dos quatro setores, uma única vez", async () => {
    const { clock, store, processor } = setup();
    const station = processor();
    for (const phase of ["WARMUP", "OPENING"] as const) {
      await store.submitControl(controlDraft("ENTER_PHASE", { phase }));
      clock.ms += 10;
    }
    await station.drain();
    clock.ms += OPENING_DURATION_MS;
    await station.tick();
    for (const sectorId of SECTOR_IDS) await store.submitControl(controlDraft("MARK_DIAGNOSTIC_COMPLETE", { sectorId }));
    await station.drain();
    const completedAt = [...store.peek().state.events].reverse().find((event) => event.type === "DIAGNOSTICS_ALL_COMPLETED")!.atMs;
    expect(dueSystemCommands(store.peek().state, completedAt + 9_999)).toEqual([]);
    expect(dueSystemCommands(store.peek().state, completedAt + 10_000)).toEqual([expect.objectContaining({ type: "EVALUATE_CONTACT" })]);
    clock.ms = completedAt + 10_000;
    expect((await station.tick()).applied).toEqual(["EVALUATE_CONTACT"]);
    expect((await station.tick()).applied).toEqual([]);
    expect(store.peek().state).toMatchObject({ phase: "CONTACT_ARMED", contactArmed: true });
  });

  it("duas Estações disparando o mesmo evento: só uma gravação é aceita", async () => {
    const { clock, store, processor } = setup();
    for (const phase of ["WARMUP", "OPENING"] as const) {
      await store.submitControl(controlDraft("ENTER_PHASE", { phase }));
      clock.ms += 10;
    }
    await processor().drain();
    clock.ms += OPENING_DURATION_MS;
    await Promise.all([processor().tick(), processor().tick()]);
    expect(eventsOf(store, "OPENING_COMPLETED")).toHaveLength(1);
  });
});

describe("processadoras concorrentes", () => {
  it("duas processadoras na mesma fila não aplicam a mesma ação duas vezes", async () => {
    const { store, processor } = setup();
    const drafts = [1, 2, 3].map((n) => controlDraft("ADJUST_RESOURCE", { resource: "energy", delta: -n, reason: `Ajuste ${n}` }));
    for (const draft of drafts) await store.submitControl(draft);
    for (const sectorId of ["life_support", "energy", "biohabitat", "communications"] as const) await store.submitTeam(registerLeader(sectorId));
    const [a, b] = [processor(), processor()];
    await Promise.all([a.drain(), b.drain(), a.drain(), b.drain()]);
    const state = store.peek().state;
    expect(eventsOf(store, "RESOURCE_ADJUSTED")).toHaveLength(3);
    expect(eventsOf(store, "LEADER_REGISTERED")).toHaveLength(4);
    expect(state.resources.energy).toBe(94);
    expect(state.version).toBe(1 + 7);
    expect(store.commits()).toBeGreaterThanOrEqual(7);
  });

  it("gravação calculada sobre estado velho é recusada e refeita (sem perda de atualização)", async () => {
    const { clock, store, processor } = setup();
    for (const phase of ["WARMUP", "OPENING"] as const) {
      await store.submitControl(controlDraft("ENTER_PHASE", { phase }));
      clock.ms += 10;
    }
    await processor().drain();
    clock.ms += OPENING_DURATION_MS;
    await store.submitTeam(registerLeader("energy", clock.ms));
    const stale = await store.read();
    // A Estação B lê o estado antes do cadastro; a Estação A grava o cadastro nesse intervalo.
    let first = true;
    const lagging: SessionStore = { read: async () => (first ? ((first = false), stale) : store.read()), commit: (write) => store.commit(write) };
    await processor().drain();
    const report = await createStationProcessor({ store: lagging, uid: STATION, epoch: 1, now: () => clock.ms }).tick();
    expect(report.applied).toEqual(["COMPLETE_OPENING"]);
    const state = store.peek().state;
    expect(state.phase).toBe("DIAGNOSTIC");
    expect(state.sectors.energy.leaderParticipantId).toBe("p-energy");
    expect(eventsOf(store, "OPENING_COMPLETED")).toHaveLength(1);
  });

  it("processadora antiga e nova ao mesmo tempo: só a época atual grava", async () => {
    const { store } = setup({ epoch: 2 });
    for (const sectorId of ["life_support", "energy"] as const) await store.submitTeam(registerLeader(sectorId));
    const old = createStationProcessor({ store, uid: STATION, epoch: 1, now: () => 1_000 });
    const current = createStationProcessor({ store, uid: STATION, epoch: 2, now: () => 1_000 });
    const [oldReport, currentReport] = await Promise.all([old.drain(), current.drain()]);
    expect(oldReport).toMatchObject({ processed: [], superseded: true });
    expect(currentReport.processed).toHaveLength(2);
    expect(eventsOf(store, "LEADER_REGISTERED")).toHaveLength(2);
  });
});

describe("pedidos inválidos", () => {
  it("pedido administrativo malformado gera erro sem alterar o estado", async () => {
    const { store, processor } = setup();
    const base = controlDraft("TRANSFER_LEADER", { sectorId: "energy", participantId: "p1", reason: "x" });
    store.putRaw("control", base.id, { ...base, payload: { ...base.payload, newDeviceId: "phone-intruso" }, createdAt: 1, status: "pending" });
    store.putRaw("control", "ctl-tipoinexistente0000", { ...controlDraft("ARM_CONTACT"), id: "ctl-tipoinexistente0000", type: "SUBMIT_RESPONSE", createdAt: 2, status: "pending" });
    await processor().drain();
    expect(control(store, base.id)).toMatchObject({ status: "error", ack: { message: INVALID_CONTROL_MESSAGE, stateVersion: null } });
    expect(control(store, "ctl-tipoinexistente0000").status).toBe("error");
    expect(store.peek().state.version).toBe(1);
  });

  it("comando recusado pelo domínio gera erro com a mensagem do domínio e o estado não muda", async () => {
    const { store, processor } = setup();
    const draft = controlDraft("RESOLVE_VOTE");
    await store.submitControl(draft);
    await processor().drain();
    expect(control(store, draft.id)).toMatchObject({ status: "error", ack: { message: "A votação não está aberta.", stateVersion: null } });
    expect(store.peek().state.version).toBe(1);
  });

  it("comando administrativo na fila das equipes é recusado (sem escalada de privilégio)", async () => {
    const { store, processor } = setup();
    const forged = { type: "ENTER_PHASE", actor: { kind: "admin", uid: STATION }, phase: "WARMUP", durationMs: 1, nowMs: 1 } as GameCommand;
    await store.submitTeam({ id: "team-forjado", command: forged, submittedBy: "phone-x" });
    const spoofed: GameCommand = { ...registerLeader("energy").command, actor: { ...leader("energy"), deviceId: "outro-aparelho" } };
    await store.submitTeam({ id: "team-falsificado", command: spoofed, submittedBy: "phone-energy" });
    await processor().drain();
    expect(team(store, "team-forjado")).toMatchObject({ status: "error", error: INVALID_TEAM_MESSAGE });
    expect(team(store, "team-falsificado")).toMatchObject({ status: "error", error: INVALID_TEAM_MESSAGE });
    expect(store.peek().state).toMatchObject({ phase: "SETUP", version: 1 });
  });

  it("erro do domínio na fila das equipes também não altera o estado", async () => {
    const { store, processor } = setup();
    const add: GameCommand = { type: "ADD_PARTICIPANT", actor: leader("energy"), participantId: "p-x", name: "Iara", nowMs: 1 };
    await store.submitTeam({ id: "team-sem-lider", command: add, submittedBy: leader("energy").deviceId });
    await processor().drain();
    expect(team(store, "team-sem-lider")).toMatchObject({ status: "error", error: "Somente o aparelho do líder pode executar esta ação." });
    expect(store.peek().state.version).toBe(1);
  });
});

describe("áudio na fila administrativa", () => {
  it("a Estação aplica o comando de áudio e só então confirma", async () => {
    const { store, processor } = setup();
    const calls: string[] = [];
    const draft = controlDraft("AUDIO_STOP_ALL");
    await store.submitControl(draft);
    await processor({ effects: { audio: (action) => { calls.push(`${action.type}:${control(store, draft.id).status}`); } } }).drain();
    expect(calls).toEqual(["stop-all:processing"]);
    expect(control(store, draft.id)).toMatchObject({ status: "done", ack: { stateVersion: null } });
    expect(store.peek().state.version).toBe(1);
  });

  it("sem motor de áudio a Estação responde com erro, nunca com sucesso", async () => {
    const { store, processor } = setup();
    const draft = controlDraft("AUDIO_TEST", { channel: "alarms" });
    await store.submitControl(draft);
    await processor().drain();
    expect(control(store, draft.id)).toMatchObject({ status: "error", ack: { message: "Áudio da Estação indisponível." } });
  });
});

describe("ordem determinística das duas filas", () => {
  const records = {
    controlCommands: {
      "ctl-b": { createdAt: 200, status: "pending" },
      "ctl-a": { createdAt: 200, status: "pending" },
      "ctl-velho": { createdAt: 50, status: "processing" },
      "ctl-feito": { createdAt: 10, status: "done" },
    },
    teamCommands: {
      "team-1": { submittedAt: 100, status: "pending" },
      "team-2": { submittedAt: 200, status: "pending" },
      "team-erro": { submittedAt: 5, status: "error" },
    },
  };

  it("horário do servidor, depois fila administrativa, depois id; finalizados ficam de fora", () => {
    expect(orderPendingWork(records).map((item) => item.id)).toEqual(["ctl-velho", "team-1", "ctl-a", "ctl-b", "team-2"]);
  });

  it("a ordem não depende da ordem de inserção", () => {
    const reversed = {
      controlCommands: Object.fromEntries(Object.entries(records.controlCommands).reverse()),
      teamCommands: Object.fromEntries(Object.entries(records.teamCommands).reverse()),
    };
    expect(orderPendingWork(reversed)).toEqual(orderPendingWork(records));
  });

  it("a Estação executa as duas filas nessa ordem", async () => {
    const { clock, store, processor } = setup();
    const order: string[] = [];
    clock.ms = 100;
    await store.submitTeam(registerLeader("energy", 100));
    clock.ms = 200;
    const pause = controlDraft("ADJUST_RESOURCE", { resource: "oxygen", delta: -1, reason: "a" });
    await store.submitControl(pause);
    await store.submitTeam(registerLeader("biohabitat", 200));
    clock.ms = 300;
    const report = await processor().drain();
    for (const item of report.processed) order.push(item.queue === "control" ? "controle" : item.id);
    expect(order).toEqual(["team-energy", "controle", "team-biohabitat"]);
  });
});

describe("garantia de serialização", () => {
  it("drenagens e verificações da mesma Estação não se sobrepõem", async () => {
    const { store } = setup();
    let active = 0;
    let maxActive = 0;
    const tracked: SessionStore = {
      async read() {
        active += 1;
        maxActive = Math.max(maxActive, active);
        const snapshot = await store.read();
        await Promise.resolve();
        active -= 1;
        return snapshot;
      },
      commit: (write) => store.commit(write),
    };
    for (const sectorId of ["life_support", "energy", "biohabitat"] as const) await store.submitTeam(registerLeader(sectorId));
    const station: StationProcessor = createStationProcessor({ store: tracked, uid: STATION, epoch: 1, now: () => 1_000 });
    await Promise.all([station.drain(), station.tick(), station.drain()]);
    expect(maxActive).toBe(1);
    expect(eventsOf(store, "LEADER_REGISTERED")).toHaveLength(3);
  });
});
