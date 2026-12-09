import { describe, expect, it } from "vitest";
import { currentSectorMission, planQuestions } from "../src/app/questions";
import { applyCommand, createInitialSession, sectorProgress, type AdminActor, type SessionState, type TeamActor } from "../src/domain";
import { throughOpening } from "./helpers/opening";

const admin: AdminActor = { kind: "admin", uid: "admin-1" };
const energy: TeamActor = { kind: "team", sectorId: "energy", deviceId: "phone-energy" };
const others: TeamActor[] = [
  { kind: "team", sectorId: "life_support", deviceId: "phone-life" },
  { kind: "team", sectorId: "biohabitat", deviceId: "phone-bio" },
  { kind: "team", sectorId: "communications", deviceId: "phone-comms" },
];

let attempt = 0;
function submit(state: SessionState, participantId: string, correct: boolean, attemptId = `a-${attempt++}`, actor = energy): SessionState {
  return applyCommand(state, { type: "SUBMIT_RESPONSE", actor, attemptId, missionId: `EN-D01-${participantId}`, participantId, answer: correct ? 44 : 40, correct, attemptNumber: 1, nowMs: 100 + attempt });
}

/** Energia com quatro participantes (e1…e4) e os outros setores com um líder cada, na fase de diagnóstico. */
function diagnosticSession(): SessionState {
  let state = createInitialSession("progress", admin.uid);
  state = applyCommand(state, { type: "REGISTER_LEADER", actor: energy, participantId: "e1", name: "Ana", nowMs: 1 });
  for (const id of ["e2", "e3", "e4"]) state = applyCommand(state, { type: "ADD_PARTICIPANT", actor: energy, participantId: id, name: id, nowMs: 2 });
  others.forEach((actor, index) => { state = applyCommand(state, { type: "REGISTER_LEADER", actor, participantId: `o${index}`, name: `O${index}`, nowMs: 3 }); });
  state = applyCommand(state, { type: "ENTER_PHASE", actor: admin, phase: "WARMUP", durationMs: 18 * 60_000, nowMs: 10 });
  state = throughOpening(state, admin, 12 * 60_000, 20);
  return state;
}

const percent = (state: SessionState) => sectorProgress(state, "energy")?.percent;

describe("progresso do setor", () => {
  it("0 de 4 = 0%, 1 de 4 = 25%, 4 de 4 = 100%", () => {
    let state = diagnosticSession();
    expect(sectorProgress(state, "energy")).toEqual({ round: "DIAGNOSTIC", completed: 0, skipped: 0, resolved: 0, total: 4, percent: 0 });
    state = submit(state, "e1", true);
    expect(percent(state)).toBe(25);
    state = submit(state, "e2", true);
    expect(percent(state)).toBe(50);
    state = submit(state, "e3", true);
    expect(percent(state)).toBe(75);
    state = submit(state, "e4", true);
    expect(sectorProgress(state, "energy")).toEqual({ round: "DIAGNOSTIC", completed: 4, skipped: 0, resolved: 4, total: 4, percent: 100 });
    expect(state.sectors.energy.diagnosticComplete).toBe(true);
  });

  it("erro seguido de acerto conta uma única conclusão", () => {
    let state = diagnosticSession();
    state = submit(state, "e1", false);
    expect(percent(state)).toBe(0);
    state = submit(state, "e1", false);
    state = submit(state, "e1", true);
    expect(sectorProgress(state, "energy")?.completed).toBe(1);
    state = submit(state, "e1", true);
    expect(sectorProgress(state, "energy")?.completed).toBe(1);
  });

  it("o mesmo attemptId repetido (recarga, reenvio) não conta duas vezes", () => {
    let state = diagnosticSession();
    state = submit(state, "e2", true, "same-attempt");
    const again = submit(state, "e2", true, "same-attempt");
    expect(again).toBe(state);
    expect(sectorProgress(again, "energy")?.completed).toBe(1);
    const reloaded = JSON.parse(JSON.stringify(again)) as SessionState;
    expect(sectorProgress(reloaded, "energy")).toEqual(sectorProgress(again, "energy"));
  });

  it("a resposta de um tripulante não altera a conclusão de outro", () => {
    let state = diagnosticSession();
    state = submit(state, "e1", true);
    state = submit(state, "e2", false);
    state = submit(state, "e3", false);
    expect(sectorProgress(state, "energy")?.completed).toBe(1);
    state = submit(state, "e2", true);
    expect(sectorProgress(state, "energy")?.completed).toBe(2);
  });

  it("armar o contato não reinicia a rodada do diagnóstico nem troca a missão", () => {
    let state = diagnosticSession();
    state = submit(state, "e1", true);
    const missionsBefore = planQuestions(state);
    for (const [index, sectorId] of (["life_support", "energy", "biohabitat", "communications"] as const).entries()) {
      state = applyCommand(state, { type: "MARK_DIAGNOSTIC_COMPLETE", actor: admin, sectorId, nowMs: 500 + index });
    }
    state = applyCommand(state, { type: "EVALUATE_CONTACT", actor: { kind: "system" }, investigationElapsedMs: 10_000, nowMs: 10_503 });
    expect(state.phase).toBe("CONTACT_ARMED");
    expect(percent(state)).toBe(25);
    const missionsAfter = planQuestions(state);
    expect(Object.fromEntries(Object.entries(missionsAfter).map(([id, question]) => [id, question.id]))).toEqual(Object.fromEntries(Object.entries(missionsBefore).map(([id, question]) => [id, question.id])));
  });

  it("uma nova fase com missões usa só as próprias conclusões e preserva o histórico", () => {
    let state = diagnosticSession();
    for (const id of ["e1", "e2", "e3", "e4"]) state = submit(state, id, true);
    expect(percent(state)).toBe(100);
    state = applyCommand(state, { type: "TRIGGER_CONTACT", actor: admin, force: true, durationMs: 5 * 60_000, nowMs: 600 });
    expect(sectorProgress(state, "energy")).toBeNull();
    state = applyCommand(state, { type: "ENTER_PHASE", actor: admin, phase: "VOTING", durationMs: 2 * 60_000, nowMs: 700 });
    for (const actor of [energy, ...others]) state = applyCommand(state, { type: "CAST_VOTE", actor, decision: "WELCOME", nowMs: 710 });
    state = applyCommand(state, { type: "RESOLVE_VOTE", actor: admin, nowMs: 720 });
    state = applyCommand(state, { type: "ENTER_PHASE", actor: admin, phase: "STABILIZATION", durationMs: 14 * 60_000, nowMs: 730 });
    expect(sectorProgress(state, "energy")).toEqual({ round: "STABILIZATION", completed: 0, skipped: 0, resolved: 0, total: 4, percent: 0 });
    state = submit(state, "e3", true);
    expect(percent(state)).toBe(25);
    const diagnosticCorrect = Object.values(state.responses).filter((response) => response.phase === "DIAGNOSTIC" && response.correct).length;
    expect(diagnosticCorrect).toBe(4);
  });

  it("remover participante não altera a carga fixa do setor", () => {
    let state = diagnosticSession();
    for (const id of ["e1", "e2", "e3"]) state = submit(state, id, true);
    expect(sectorProgress(state, "energy")).toMatchObject({ completed: 3, total: 4, percent: 75 });
    state = applyCommand(state, { type: "REMOVE_PARTICIPANT", actor: admin, participantId: "e4", reason: "saiu", nowMs: 800 });
    expect(sectorProgress(state, "energy")).toMatchObject({ completed: 3, total: 4, percent: 75 });
    state = applyCommand(state, { type: "REMOVE_PARTICIPANT", actor: admin, participantId: "e3", reason: "saiu", nowMs: 801 });
    expect(sectorProgress(state, "energy")).toMatchObject({ completed: 3, total: 4, percent: 75 });
  });

  it("quem entra durante a rodada participa do rodízio sem aumentar a carga", () => {
    let state = diagnosticSession();
    for (const id of ["e1", "e2", "e3", "e4"]) state = submit(state, id, true);
    state = applyCommand(state, { type: "ADD_PARTICIPANT", actor: energy, participantId: "e5", name: "Novo", nowMs: 900 });
    expect(sectorProgress(state, "energy")).toMatchObject({ completed: 4, total: 4, percent: 100 });
  });

  it("substitui somente a questão atual, avança a fila e não cria resposta nem penalidade", () => {
    const before = diagnosticSession();
    const mission = currentSectorMission(before, "energy");
    expect(mission).not.toBeNull();
    const state = applyCommand(before, {
      type: "SKIP_MISSION",
      actor: admin,
      sectorId: "energy",
      missionId: mission!.question.id,
      reason: "Falha técnica no enunciado",
      nowMs: 950,
    });
    expect(currentSectorMission(state, "energy")?.slot).toBe(1);
    expect(sectorProgress(state, "energy")).toMatchObject({ completed: 0, skipped: 1, resolved: 1, total: 4, percent: 25 });
    expect(state.responses).toEqual(before.responses);
    expect(state.resources).toEqual(before.resources);
    expect(state.sectors.energy.integrity).toBe(before.sectors.energy.integrity);
    expect(state.clock).toEqual(before.clock);
    expect(state.events.at(-1)).toMatchObject({ type: "MISSION_SKIPPED", payload: { sectorId: "energy", missionId: mission!.question.id, round: "DIAGNOSTIC" } });
  });

  it("fases sem missão nominal não exibem 0% enganoso", () => {
    const state = createInitialSession("no-missions", admin.uid);
    expect(sectorProgress(state, "energy")).toBeNull();
  });
});
