import { describe, expect, it } from "vitest";
import { clockDisplay } from "../src/components/clockDisplay";
import { availableTimeControls, isSessionLocked, phaseAdvanceLabel, phaseAdvanceMessage } from "../src/features/admin/adminControls";
import { applyCommand, buildMissionReport, createInitialSession, DomainError, getRemainingMs, type AdminActor, type GameCommand, type Phase, type SessionState, type TeamActor } from "../src/domain";
import { throughOpening } from "./helpers/opening";

const admin: AdminActor = { kind: "admin", uid: "admin-1" };
const actors: TeamActor[] = [
  { kind: "team", sectorId: "life_support", deviceId: "d1" },
  { kind: "team", sectorId: "energy", deviceId: "d2" },
  { kind: "team", sectorId: "biohabitat", deviceId: "d3" },
  { kind: "team", sectorId: "communications", deviceId: "d4" },
];
const MIN = 60_000;

function enter(state: SessionState, phase: Phase, durationMs: number | undefined, nowMs: number): SessionState {
  if (phase === "DIAGNOSTIC" && state.phase === "WARMUP") return throughOpening(state, admin, durationMs ?? 0, nowMs);
  return applyCommand(state, { type: "ENTER_PHASE", actor: admin, phase, durationMs, nowMs });
}

function vote(state: SessionState, decisions: Array<"WELCOME" | "DENY">, nowMs: number): SessionState {
  let next = state;
  actors.forEach((actor, index) => { next = applyCommand(next, { type: "CAST_VOTE", actor, decision: decisions[index], nowMs: nowMs + index }); });
  return next;
}

/** Fluxo completo da simulação: empate, Hipátia, segunda votação 3 × 1, acolhimento, até RESULTS. */
function sessionAtResults(): SessionState {
  let state = createInitialSession("finish", admin.uid);
  actors.forEach((actor, index) => { state = applyCommand(state, { type: "REGISTER_LEADER", actor, participantId: `p${index}`, name: `L${index}`, nowMs: index }); });
  state = enter(state, "WARMUP", 18 * MIN, 10);
  state = enter(state, "DIAGNOSTIC", 12 * MIN, 20);
  state = applyCommand(state, { type: "SUBMIT_RESPONSE", actor: actors[1], attemptId: "w1", missionId: "EN-D01", participantId: "p1", answer: 1, correct: false, attemptNumber: 1, nowMs: 30 });
  state = applyCommand(state, { type: "SUBMIT_RESPONSE", actor: actors[1], attemptId: "c1", missionId: "EN-D01", participantId: "p1", answer: 2, correct: true, attemptNumber: 2, nowMs: 40 });
  state = applyCommand(state, { type: "SUBMIT_RESPONSE", actor: actors[0], attemptId: "c2", missionId: "SV-D01", participantId: "p0", answer: 2, correct: true, attemptNumber: 1, nowMs: 50 });
  state = applyCommand(state, { type: "TRIGGER_CONTACT", actor: admin, force: true, durationMs: 5 * MIN, nowMs: 60 });
  state = enter(state, "VOTING", 2 * MIN, 70);
  state = vote(state, ["WELCOME", "WELCOME", "DENY", "DENY"], 80);
  state = applyCommand(state, { type: "RESOLVE_VOTE", actor: admin, nowMs: 90 });
  state = applyCommand(state, { type: "COMPLETE_HIPATIA", actor: admin, solved: true, nowMs: 100 });
  state = vote(state, ["WELCOME", "WELCOME", "WELCOME", "DENY"], 110);
  state = applyCommand(state, { type: "RESOLVE_VOTE", actor: admin, nowMs: 120 });
  state = enter(state, "STABILIZATION", 18 * MIN, 130);
  state = enter(state, "INTEGRATION", 20 * MIN, 140);
  state = enter(state, "APPRECIATION", 6 * MIN, 150);
  state = enter(state, "RESULTS", 12 * MIN, 160);
  return state;
}

describe("encerramento em FINISHED", () => {
  it("ENTER_PHASE FINISHED para o relógio no domínio, com o tempo congelado", () => {
    const results = sessionAtResults();
    const finished = enter(results, "FINISHED", undefined, 170 + 2 * MIN);
    expect(finished.phase).toBe("FINISHED");
    expect(finished.clock.status).toBe("finished");
    expect(finished.clock.startedAtMs).toBeNull();
    expect(finished.clock.remainingMs).toBe(10 * MIN - 10);
    expect(finished.events.at(-1)).toMatchObject({ type: "PHASE_ENTERED", payload: { phase: "FINISHED", durationMs: null } });
  });

  it("o tempo não diminui depois de FINISHED (equivalente ao TICK, que este motor não tem)", () => {
    const finished = enter(sessionAtResults(), "FINISHED", undefined, 200_000);
    const frozen = getRemainingMs(finished, 200_000);
    for (const later of [201_000, 260_000, 3_600_000, 86_400_000]) expect(getRemainingMs(finished, later)).toBe(frozen);
  });

  it("uma duração enviada por engano não reativa o relógio", () => {
    const finished = enter(sessionAtResults(), "FINISHED", 10 * MIN, 200_000);
    expect(finished.clock.status).toBe("finished");
    expect(getRemainingMs(finished, 900_000)).toBe(getRemainingMs(finished, 200_000));
  });

  it("encerrar durante uma pausa também para o relógio e fecha a pausa", () => {
    let state = sessionAtResults();
    state = applyCommand(state, { type: "PAUSE_GLOBAL", actor: admin, reason: "dúvida", nowMs: 200_000 });
    state = enter(state, "FINISHED", undefined, 250_000);
    expect(state.clock.status).toBe("finished");
    expect(state.pause).toBeNull();
  });

  it("recarregar a aba (estado serializado) mantém FINISHED e o relógio parado", () => {
    const finished = enter(sessionAtResults(), "FINISHED", undefined, 200_000);
    const reloaded = JSON.parse(JSON.stringify(finished)) as SessionState;
    expect(reloaded.phase).toBe("FINISHED");
    expect(reloaded.clock.status).toBe("finished");
    expect(getRemainingMs(reloaded, 9_000_000)).toBe(getRemainingMs(finished, 200_000));
    expect(clockDisplay(reloaded, 9_000_000).value).toBe("MISSÃO ENCERRADA");
  });

  it("comandos tardios não reativam o cronômetro nem alteram o resultado", () => {
    const finished = enter(sessionAtResults(), "FINISHED", undefined, 200_000);
    const late: GameCommand[] = [
      { type: "PAUSE_GLOBAL", actor: admin, reason: "tarde", nowMs: 300_000 },
      { type: "RESUME_GLOBAL", actor: admin, addTimeMs: 60_000, nowMs: 300_000 },
      { type: "ADJUST_TIME", actor: admin, deltaMs: 60_000, reason: "tarde", nowMs: 300_000 },
      { type: "ADJUST_RESOURCE", actor: admin, resource: "shield", delta: 5, reason: "tarde", nowMs: 300_000 },
      { type: "SUBMIT_RESPONSE", actor: actors[1], attemptId: "late", missionId: "EN-D01", participantId: "p1", answer: 2, correct: true, attemptNumber: 1, nowMs: 300_000 },
      { type: "REMOVE_PARTICIPANT", actor: admin, participantId: "p2", reason: "tarde", nowMs: 300_000 },
      { type: "ENTER_PHASE", actor: admin, phase: "RESULTS", durationMs: 12 * MIN, nowMs: 300_000 },
    ];
    for (const command of late) {
      expect(() => applyCommand(finished, command)).toThrowError(DomainError);
      try { applyCommand(finished, command); } catch (error) { expect((error as DomainError).code).toBe("SESSION_FINISHED"); }
    }
    expect(finished.clock.status).toBe("finished");
  });

  it("o relatório final e os recursos finais continuam iguais depois do encerramento", () => {
    const results = sessionAtResults();
    const finished = enter(results, "FINISHED", undefined, 200_000);
    expect(buildMissionReport(finished)).toEqual(buildMissionReport(results));
    expect(finished.resources).toEqual(results.resources);
  });
});

describe("telas no encerramento", () => {
  it("o cronômetro mostra MISSÃO ENCERRADA, nunca RUNNING", () => {
    const finished = enter(sessionAtResults(), "FINISHED", undefined, 200_000);
    const display = clockDisplay(finished, 400_000);
    expect(display.value).toBe("MISSÃO ENCERRADA");
    expect(display.statusLabel).toBe("Encerrada");
    expect(display.ticking).toBe(false);
    expect(`${display.value} ${display.statusLabel} ${display.ariaLabel}`).not.toMatch(/running/i);
  });

  it("os rótulos do relógio estão em português nas demais fases", () => {
    const results = sessionAtResults();
    expect(clockDisplay(results, 200).statusLabel).toBe("Em andamento");
    expect(clockDisplay(createInitialSession("x", admin.uid), 0)).toMatchObject({ value: "--:--", statusLabel: "Aguardando" });
  });

  it("os controles temporais ficam indisponíveis e a mesa fica só em consulta", () => {
    const results = sessionAtResults();
    expect(availableTimeControls(results)).toEqual({ pause: true, resume: false, resumeWithExtra: false, addMinute: true });
    const finished = enter(results, "FINISHED", undefined, 200_000);
    expect(availableTimeControls(finished)).toEqual({ pause: false, resume: false, resumeWithExtra: false, addMinute: false });
    expect(isSessionLocked(finished)).toBe(true);
  });

  it("a mensagem do administrador diz “Missão encerrada.” e nunca “iniciada”", () => {
    expect(phaseAdvanceMessage("FINISHED")).toBe("Missão encerrada.");
    expect(phaseAdvanceMessage("FINISHED")).not.toMatch(/iniciad/i);
    expect(phaseAdvanceLabel("FINISHED")).toBe("Encerrar missão");
    expect(phaseAdvanceMessage("RESULTS")).toBe("Fase iniciada: Relatório da missão.");
  });
});

describe("regressão narrativa", () => {
  it("empate leva a Hipátia; Hipátia concluído abre a segunda votação", () => {
    let state = createInitialSession("tie", admin.uid);
    actors.forEach((actor, index) => { state = applyCommand(state, { type: "REGISTER_LEADER", actor, participantId: `p${index}`, name: `L${index}`, nowMs: index }); });
    state = enter(state, "WARMUP", 18 * MIN, 10);
    state = enter(state, "DIAGNOSTIC", 12 * MIN, 20);
    state = applyCommand(state, { type: "TRIGGER_CONTACT", actor: admin, force: true, durationMs: 5 * MIN, nowMs: 30 });
    state = enter(state, "VOTING", 2 * MIN, 40);
    state = vote(state, ["WELCOME", "DENY", "WELCOME", "DENY"], 50);
    state = applyCommand(state, { type: "RESOLVE_VOTE", actor: admin, nowMs: 60 });
    expect(state.phase).toBe("HIPATIA");
    state = applyCommand(state, { type: "COMPLETE_HIPATIA", actor: admin, solved: true, nowMs: 70 });
    expect(state.phase).toBe("VOTING");
    expect(state.voteRound).toBe(2);
  });

  it("acolhimento contamina; só a rodada exclusiva de Energia libera +120 s e +25 de escudo", () => {
    let state = createInitialSession("welcome", admin.uid);
    actors.forEach((actor, index) => { state = applyCommand(state, { type: "REGISTER_LEADER", actor, participantId: `p${index}`, name: `L${index}`, nowMs: index }); });
    state = enter(state, "WARMUP", 18 * MIN, 10);
    state = enter(state, "DIAGNOSTIC", 12 * MIN, 20);
    state = applyCommand(state, { type: "TRIGGER_CONTACT", actor: admin, force: true, durationMs: 5 * MIN, nowMs: 30 });
    state = enter(state, "VOTING", 2 * MIN, 1_000);
    state = vote(state, ["WELCOME", "WELCOME", "WELCOME", "DENY"], 1_000);
    const before = getRemainingMs(state, 31_000);
    state = applyCommand(state, { type: "RESOLVE_VOTE", actor: admin, nowMs: 31_000 });
    expect(state.phase).toBe("PHI_WELCOMED");
    expect(getRemainingMs(state, 31_000) - before).toBe(0);
    expect(state.resources.shield).toBe(0);
    expect(state.resources.contamination).toBe(15);

    state = enter(state, "STABILIZATION", 14 * MIN, 32_000);
    state = applyCommand(state, { type: "SUBMIT_RESPONSE", actor: actors[1], attemptId: "phi-tech-analysis", missionId: "EVENT:ENERGY-PHI", participantId: "p1", answer: 1, correct: true, attemptNumber: 1, nowMs: 33_000 });
    expect(state.resources.shield).toBe(0);
    const beforeCoupling = getRemainingMs(state, 34_000);
    state = applyCommand(state, { type: "SUBMIT_RESPONSE", actor: actors[1], attemptId: "phi-tech-coupling", missionId: "EVENT:ENERGY-SHIELD", participantId: "p1", answer: 1, correct: true, attemptNumber: 1, nowMs: 34_000 });
    expect(getRemainingMs(state, 34_000) - beforeCoupling).toBe(120_000);
    expect(state.resources.shield).toBe(25);

    state = applyCommand(state, { type: "SUBMIT_RESPONSE", actor: actors[1], attemptId: "phi-tech-coupling-repeat", missionId: "EVENT:ENERGY-SHIELD", participantId: "p1", answer: 1, correct: true, attemptNumber: 2, nowMs: 35_000 });
    expect(getRemainingMs(state, 35_000) - beforeCoupling).toBe(119_000);
    expect(state.resources.shield).toBe(25);
    expect(state.events.filter((event) => event.type === "PHI_TECHNOLOGY_INTEGRATED")).toHaveLength(1);
  });

  it("o relatório contabiliza acertos, erros, tempo sacrificado e a decisão sobre Phi", () => {
    const report = buildMissionReport(enter(sessionAtResults(), "FINISHED", undefined, 200_000));
    expect(report.totalCorrect).toBe(2);
    expect(report.totalWrong).toBe(1);
    expect(report.totalTimeLostMs).toBe(15_000);
    expect(report.sectors.energy).toMatchObject({ correct: 1, wrong: 1, timeLostMs: 15_000 });
    expect(report.decision).toBe("WELCOME");
  });
});
