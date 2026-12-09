import { describe, expect, it } from "vitest";
import { CUES } from "../src/audio/cues";
import { CueTracker, deriveLoops, type TrackResult } from "../src/audio/director";
import { applyCommand, createInitialSession, OPENING_DURATION_MS, openingRun, type AdminActor, type GameCommand, type Phase, type SessionState, type TeamActor } from "../src/domain";
import { MemoryStorage } from "./helpers/fakeAudio";

const admin: AdminActor = { kind: "admin", uid: "admin-1" };
const actors: TeamActor[] = [
  { kind: "team", sectorId: "life_support", deviceId: "d1" },
  { kind: "team", sectorId: "energy", deviceId: "d2" },
  { kind: "team", sectorId: "biohabitat", deviceId: "d3" },
  { kind: "team", sectorId: "communications", deviceId: "d4" },
];
const MIN = 60_000;
const T0 = 1_800_000_000_000;
/** Omit distributivo: preserva cada variante do comando. */
type CommandInput = GameCommand extends infer C ? C extends GameCommand ? Omit<C, "nowMs"> : never : never;

/** Aplica um comando e devolve o novo estado e o que a TV tocaria. */
class Harness {
  state: SessionState;
  tracker: CueTracker;
  now: number;
  log: TrackResult[] = [];
  constructor(id = "audio", storage: MemoryStorage | null = null) {
    this.now = T0;
    this.state = createInitialSession(id, admin.uid);
    this.tracker = new CueTracker(this.state, { nowMs: this.now, storage });
  }
  run(command: CommandInput): TrackResult {
    this.now += 1_000;
    this.state = applyCommand(this.state, { ...command, nowMs: this.now } as GameCommand);
    const result = this.tracker.track(this.state, this.now);
    this.log.push(result);
    return result;
  }
  enter(phase: Phase, durationMs?: number) {
    // Do treinamento ao diagnóstico, pelo caminho canônico: a abertura de 90 s termina sozinha.
    if (phase === "DIAGNOSTIC" && this.state.phase === "WARMUP") {
      this.run({ type: "ENTER_PHASE", actor: admin, phase: "OPENING" });
      this.now += OPENING_DURATION_MS;
      return this.run({ type: "COMPLETE_OPENING", actor: { kind: "system" }, runId: openingRun(this.state)!.runId, diagnosticDurationMs: durationMs ?? 0 });
    }
    return this.run({ type: "ENTER_PHASE", actor: admin, phase, durationMs });
  }
}

const ids = (result: TrackResult) => result.cues.map((cue) => cue.cueId);

function registered(id = "audio", storage: MemoryStorage | null = null): Harness {
  const h = new Harness(id, storage);
  actors.forEach((actor, index) => h.run({ type: "REGISTER_LEADER", actor, participantId: `p${index}`, name: `L${index}` }));
  return h;
}

describe("eventos da partida viram sons, uma única vez", () => {
  it("cobre todos os eventos mínimos da delegação numa partida com acolhimento", () => {
    const h = registered();
    expect(deriveLoops(h.state)).toEqual({ loop_base: 1 }); // base estável
    h.enter("WARMUP", 18 * MIN);
    // A onda precursora e a contagem já tocaram na abertura (openingAudio); a Missão 1 não repete nada.
    expect(ids(h.enter("DIAGNOSTIC", 10.5 * MIN))).toEqual([]);
    const loops = deriveLoops(h.state);
    expect(Object.keys(loops).sort()).toEqual(["loop_base", "loop_biohabitat", "loop_comms", "loop_energy", "loop_life_support", "loop_storm"]);

    expect(ids(h.run({ type: "SUBMIT_RESPONSE", actor: actors[1], attemptId: "w1", missionId: "EN-D01", participantId: "p1", answer: 1, correct: false, attemptNumber: 1 }))).toEqual(["answer_wrong"]);
    expect(ids(h.run({ type: "SUBMIT_RESPONSE", actor: actors[1], attemptId: "c1", missionId: "EN-D01", participantId: "p1", answer: 2, correct: true, attemptNumber: 2 }))).toEqual(["answer_correct"]);

    expect(ids(h.run({ type: "SET_RADAR_RESTORED", actor: admin, restored: true }))).toEqual(["radar_online"]);
    expect(deriveLoops(h.state).loop_radar).toBeGreaterThan(0);

    actors.forEach((actor, index) => {
      const result = h.run({ type: "MARK_DIAGNOSTIC_COMPLETE", actor: admin, sectorId: actor.sectorId });
      expect(ids(result)).toEqual(index === actors.length - 1 ? ["pause_chime"] : []);
    });
    h.now += 10_000;
    expect(ids(h.run({ type: "EVALUATE_CONTACT", actor: { kind: "system" }, investigationElapsedMs: 10_000 }))).toEqual(["alarm_short", "epsilon_detect"]);

    const contact = h.run({ type: "TRIGGER_CONTACT", actor: admin, durationMs: 5 * MIN });
    expect(ids(contact)).toEqual(["alarm_short", "phi_open", "phi_translation"]);
    expect(contact.controls.map((control) => control.kind)).toEqual(["phi-transmission"]);

    expect(ids(h.enter("VOTING", 2 * MIN))).toEqual(["vote_open"]);
    const decisions = ["WELCOME", "WELCOME", "DENY", "DENY"] as const;
    actors.forEach((actor, index) => expect(ids(h.run({ type: "CAST_VOTE", actor, decision: decisions[index] }))).toEqual(["vote_click"]));
    expect(ids(h.run({ type: "RESOLVE_VOTE", actor: admin }))).toEqual(["vote_close", "hipatia_tie"]);
    expect(ids(h.run({ type: "COMPLETE_HIPATIA", actor: admin, solved: true }))).toEqual(["vote_open"]);
    const second = ["WELCOME", "WELCOME", "WELCOME", "DENY"] as const;
    actors.forEach((actor, index) => h.run({ type: "CAST_VOTE", actor, decision: second[index] }));
    const resolved = h.run({ type: "RESOLVE_VOTE", actor: admin });
    expect(ids(resolved)).toEqual(["vote_close", "quarantine_seal", "alarm_short"]);
    const welcomedLoops = deriveLoops(h.state);
    expect(welcomedLoops.loop_contamination).toBeGreaterThan(0);
    expect(welcomedLoops.loop_shield).toBeUndefined();

    expect(ids(h.enter("STABILIZATION", 18 * MIN))).toEqual(["storm_approach", "clock_start"]);
    expect(ids(h.run({ type: "SUBMIT_RESPONSE", actor: actors[1], attemptId: "phi-analysis", missionId: "EVENT:ENERGY-PHI", participantId: "p1", answer: 1, correct: true, attemptNumber: 1 }))).toEqual(["answer_correct"]);
    const integrated = h.run({ type: "SUBMIT_RESPONSE", actor: actors[1], attemptId: "phi-coupling", missionId: "EVENT:ENERGY-SHIELD", participantId: "p1", answer: 1, correct: true, attemptNumber: 1 });
    expect(ids(integrated)).toEqual(["answer_correct", "mission_complete", "shield_charge"]);
    expect(deriveLoops(h.state).loop_shield).toBeGreaterThan(0);

    expect(ids(h.run({ type: "ADJUST_RESOURCE", actor: admin, resource: "shield", delta: 20, reason: "teste" }))).toEqual(["shield_charge"]);
    expect(ids(h.run({ type: "ADJUST_RESOURCE", actor: admin, resource: "contamination", delta: 10, reason: "teste" }))).toEqual(["alarm_short"]);

    expect(deriveLoops(h.state).loop_storm).toBeGreaterThan(loops.loop_storm!);

    const paused = h.run({ type: "PAUSE_GLOBAL", actor: admin, reason: "Dúvida" });
    expect(paused.controls).toEqual([expect.objectContaining({ kind: "pause", caption: "[Pausa pedagógica]" })]);
    expect(deriveLoops(h.state)).toEqual({});
    const resumed = h.run({ type: "RESUME_GLOBAL", actor: admin });
    expect(resumed.controls.map((control) => control.kind)).toEqual(["resume"]);
    expect(Object.keys(deriveLoops(h.state)).length).toBeGreaterThan(0);

    h.enter("INTEGRATION", 20 * MIN);
    h.enter("APPRECIATION", 6 * MIN);
    const results = h.enter("RESULTS", 12 * MIN);
    expect(ids(results)).toHaveLength(1);
    expect(["outcome_full", "outcome_critical"]).toContain(ids(results)[0]);
    expect(deriveLoops(h.state)).toEqual({ loop_base: 0.5 });
    expect(ids(h.enter("FINISHED"))).toEqual([]);
    expect(deriveLoops(h.state)).toEqual({});
  });

  it("recusa e impacto externo na partida com entrada negada", () => {
    const h = registered();
    h.enter("WARMUP", 18 * MIN);
    h.enter("DIAGNOSTIC", 12 * MIN);
    h.run({ type: "TRIGGER_CONTACT", actor: admin, force: true, durationMs: 5 * MIN });
    h.enter("VOTING", 2 * MIN);
    actors.forEach((actor) => h.run({ type: "CAST_VOTE", actor, decision: "DENY" }));
    const result = h.run({ type: "RESOLVE_VOTE", actor: admin });
    expect(ids(result)).toEqual(["vote_close", "refusal", "impact_external"]);
    expect(result.cues[2].delayMs).toBeGreaterThan(result.cues[1].delayMs);
    expect(deriveLoops(h.state).loop_contamination).toBeUndefined();
  });

  it("Hipátia não concluído também leva à recusa", () => {
    const h = registered();
    h.enter("WARMUP", 18 * MIN);
    h.enter("DIAGNOSTIC", 12 * MIN);
    h.run({ type: "TRIGGER_CONTACT", actor: admin, force: true, durationMs: 5 * MIN });
    h.enter("VOTING", 2 * MIN);
    (["WELCOME", "WELCOME", "DENY", "DENY"] as const).forEach((decision, index) => h.run({ type: "CAST_VOTE", actor: actors[index], decision }));
    h.run({ type: "RESOLVE_VOTE", actor: admin });
    expect(ids(h.run({ type: "COMPLETE_HIPATIA", actor: admin, solved: false }))).toEqual(["refusal", "impact_external"]);
  });

  it("tempo esgotado e alarme de recurso baixo têm legendas próprias", () => {
    const h = registered();
    h.enter("WARMUP", 18 * MIN);
    h.enter("DIAGNOSTIC", 12 * MIN);
    h.state = { ...h.state, resources: { ...h.state.resources, oxygen: 26 } };
    const result = h.run({ type: "SUBMIT_RESPONSE", actor: actors[0], attemptId: "timeout-DIAGNOSTIC-SV-D01-p0", missionId: "SV-D01", participantId: "p0", answer: null, correct: false, attemptNumber: 3 });
    expect(ids(result)).toEqual(["answer_wrong", "alarm_short"]);
    expect(result.cues[0].caption).toBe("[Tempo esgotado · Suporte à Vida]");
    expect(result.cues[1].caption).toBe("[Alarme: oxigênio em 21%]");
  });

  it("re-renderizar com o mesmo estado não repete nada", () => {
    const h = registered();
    h.enter("WARMUP", 18 * MIN);
    h.enter("DIAGNOSTIC", 12 * MIN);
    const first = h.run({ type: "TRIGGER_CONTACT", actor: admin, force: true, durationMs: 5 * MIN });
    expect(first.cues).toHaveLength(3);
    for (let i = 0; i < 5; i += 1) {
      const again = h.tracker.track(h.state, h.now);
      expect(again.cues).toHaveLength(0);
      expect(again.controls).toHaveLength(0);
    }
  });

  it("chaves únicas por sessão, evento e horário", () => {
    const h = registered();
    h.enter("WARMUP", 18 * MIN);
    h.enter("DIAGNOSTIC", 12 * MIN);
    const cues = h.run({ type: "TRIGGER_CONTACT", actor: admin, force: true, durationMs: 5 * MIN }).cues;
    expect(new Set(cues.map((cue) => cue.key)).size).toBe(cues.length);
    expect(cues[0].key.startsWith(`audio:${h.state.events.at(-1)!.id}:`)).toBe(true);
  });
});

describe("recarga sem repetir eventos antigos", () => {
  it("uma TV recarregada não toca nada do que já aconteceu", () => {
    const h = registered();
    h.enter("WARMUP", 18 * MIN);
    h.enter("DIAGNOSTIC", 12 * MIN);
    h.run({ type: "PAUSE_GLOBAL", actor: admin, reason: "Dúvida" });

    const reloaded = new CueTracker(h.state, { nowMs: h.now });
    const result = reloaded.track(h.state, h.now);
    expect(result.cues).toHaveLength(0);
    expect(result.controls).toHaveLength(0);
  });

  it("depois da recarga, só os eventos novos tocam", () => {
    const h = registered();
    h.enter("WARMUP", 18 * MIN);
    h.enter("DIAGNOSTIC", 12 * MIN);
    h.tracker = new CueTracker(h.state, { nowMs: h.now });
    expect(ids(h.run({ type: "TRIGGER_CONTACT", actor: admin, force: true, durationMs: 5 * MIN }))).toHaveLength(3);
  });

  it("a lista de eventos vistos sobrevive à recarga mesmo se o estado chegar atrasado", () => {
    const storage = new MemoryStorage();
    const h = registered("persist", storage);
    h.enter("WARMUP", 18 * MIN);
    h.enter("DIAGNOSTIC", 12 * MIN);

    // A nova TV abre com um estado vazio e recebe o estado real logo depois.
    const empty = createInitialSession("persist", admin.uid);
    const reloaded = new CueTracker(empty, { nowMs: h.now, storage });
    expect(reloaded.track(h.state, h.now).cues).toHaveLength(0);
  });

  it("estado muito antigo recebido tarde não toca", () => {
    const h = registered();
    h.enter("WARMUP", 18 * MIN);
    h.enter("DIAGNOSTIC", 12 * MIN);
    const late = new CueTracker(createInitialSession("audio", admin.uid), { nowMs: h.now, windowMs: 20_000 });
    h.run({ type: "TRIGGER_CONTACT", actor: admin, force: true, durationMs: 5 * MIN });
    expect(late.track(h.state, h.now + 60_000).cues).toHaveLength(0);
  });

  it("reiniciar a sessão (ids repetidos, horários novos) toca de novo", () => {
    const h = registered();
    h.enter("WARMUP", 18 * MIN);
    const before = h.state.events.map((event) => event.id);
    h.state = createInitialSession("audio", admin.uid);
    actors.forEach((actor, index) => h.run({ type: "REGISTER_LEADER", actor, participantId: `p${index}`, name: `L${index}` }));
    h.enter("WARMUP", 18 * MIN);
    h.enter("DIAGNOSTIC", 12 * MIN);
    const replay = h.run({ type: "TRIGGER_CONTACT", actor: admin, force: true, durationMs: 5 * MIN });
    expect(h.state.events.slice(0, before.length).map((event) => event.id)).toEqual(before);
    expect(ids(replay)).toHaveLength(3);
  });
});

describe("laços derivados do estado", () => {
  it("o setor em foco na TV fica mais alto e os vizinhos continuam audíveis", () => {
    const h = registered();
    h.enter("WARMUP", 18 * MIN);
    h.enter("DIAGNOSTIC", 12 * MIN);
    const focused = deriveLoops(h.state, "energy");
    expect(focused.loop_energy).toBeGreaterThan(focused.loop_comms!);
    expect(focused.loop_comms).toBeGreaterThan(0);
  });

  it("setores sem ninguém não tocam ambiente próprio", () => {
    const h = new Harness();
    h.run({ type: "REGISTER_LEADER", actor: actors[0], participantId: "p0", name: "L0" });
    h.enter("WARMUP", 18 * MIN);
    h.enter("DIAGNOSTIC", 12 * MIN);
    const loops = deriveLoops(h.state);
    expect(loops.loop_life_support).toBeGreaterThan(0);
    expect(loops.loop_energy).toBeUndefined();
  });
});

describe("legendas", () => {
  it("todo cue narrativo tem legenda", () => {
    for (const cue of Object.values(CUES)) {
      if (cue.narrative) expect(cue.caption, cue.id).toMatch(/^\[.+\]$/);
    }
  });

  it("todo som produzido numa partida narrativa sai com legenda", () => {
    const h = registered();
    h.enter("WARMUP", 18 * MIN);
    h.enter("DIAGNOSTIC", 12 * MIN);
    h.run({ type: "SUBMIT_RESPONSE", actor: actors[2], attemptId: "a", missionId: "BIO-D01", participantId: "p2", answer: 1, correct: true, attemptNumber: 1 });
    h.run({ type: "TRIGGER_CONTACT", actor: admin, force: true, durationMs: 5 * MIN });
    h.enter("VOTING", 2 * MIN);
    actors.forEach((actor) => h.run({ type: "CAST_VOTE", actor, decision: "WELCOME" }));
    h.run({ type: "RESOLVE_VOTE", actor: admin });
    const cues = h.log.flatMap((result) => result.cues);
    expect(cues.length).toBeGreaterThan(10);
    for (const cue of cues) {
      if (CUES[cue.cueId].narrative) expect(cue.caption, cue.cueId).toBeTruthy();
    }
    const controls = h.log.flatMap((result) => result.controls);
    expect(controls.some((control) => control.kind === "phi-transmission")).toBe(true);
  });
});
