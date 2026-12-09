import { describe, expect, it } from "vitest";
import { currentSectorMission, planQuestions, questionByMissionId, selectQuestion } from "../src/app/questions";
import { createInitialSession, SECTOR_IDS } from "../src/domain";

function sessionWithTwentyParticipants() {
  const state = createInitialSession("allocation", "admin");
  state.phase = "DIAGNOSTIC";
  let joinedAtMs = 0;
  SECTOR_IDS.forEach((sectorId) => {
    for (let index = 0; index < 5; index += 1) {
      const id = `${sectorId}-${index}`;
      state.participants[id] = { id, name: id, sectorId, joinedAtMs: joinedAtMs++, active: true };
      state.sectors[sectorId].participantIds.push(id);
    }
  });
  return state;
}

describe("distribuição de missões", () => {
  it("aplica 120 segundos às questões regulares e preserva 150 nas multietapas", () => {
    expect(questionByMissionId("AQ-002")?.timeSeconds).toBe(120);
    expect(questionByMissionId("SV-D06")?.timeSeconds).toBe(150);
    expect(questionByMissionId("SV-D19")?.timeSeconds).toBe(150);
  });

  it("distribui vinte questões diagnósticas sem repetição", () => {
    const state = sessionWithTwentyParticipants();
    const assignments = planQuestions(state);
    const ids = Object.values(assignments).map((question) => question.id);
    expect(ids).toHaveLength(20);
    expect(new Set(ids).size).toBe(20);
  });

  it("suporta vinte participantes concentrados no mesmo setor", () => {
    const state = createInitialSession("unbalanced", "admin");
    state.phase = "DIAGNOSTIC";
    for (let index = 0; index < 20; index += 1) {
      const id = `life-${index}`;
      state.participants[id] = { id, name: `Pessoa ${index + 1}`, sectorId: "life_support", joinedAtMs: index, active: true };
      state.sectors.life_support.participantIds.push(id);
    }
    const ids = Object.values(planQuestions(state)).map((question) => question.id);
    expect(ids).toHaveLength(20);
    expect(new Set(ids).size).toBe(20);
    expect(ids.every((id) => id.startsWith("SV-D"))).toBe(true);
  });

  it("respeita o setor e permanece estável ao recalcular", () => {
    const state = sessionWithTwentyParticipants();
    const participantId = "communications-2";
    const first = selectQuestion(state, "communications", participantId);
    const second = selectQuestion(state, "communications", participantId);
    expect(first?.sector).toBe("communications");
    expect(second?.id).toBe(first?.id);
  });

  it("ignora participante removido", () => {
    const state = sessionWithTwentyParticipants();
    state.participants["energy-0"].active = false;
    expect(selectQuestion(state, "energy", "energy-0")).toBeNull();
  });

  it("entrega quatro missões diferentes com progressão 2, 2, 3 e 4", () => {
    const state = createInitialSession("progressive", "admin");
    state.phase = "DIAGNOSTIC";
    state.participants.p1 = { id: "p1", name: "Pessoa", sectorId: "life_support", joinedAtMs: 0, active: true };
    state.sectors.life_support.participantIds.push("p1");
    const received: Array<{ id: string; difficulty: number }> = [];

    for (let slot = 0; slot < 4; slot += 1) {
      const mission = currentSectorMission(state, "life_support");
      expect(mission).not.toBeNull();
      received.push({ id: mission!.question.id.split("·", 1)[0], difficulty: mission!.question.difficulty });
      state.responses[`attempt-${slot}`] = {
        attemptId: `attempt-${slot}`,
        missionId: mission!.question.id,
        phase: "DIAGNOSTIC",
        sectorId: "life_support",
        participantId: "p1",
        answer: mission!.question.answer.value,
        correct: true,
        attemptNumber: 1,
        submittedAtMs: slot,
        integrityDelta: 3,
        timeDeltaMs: 0,
      };
    }

    expect(received.map((item) => item.difficulty)).toEqual([2, 2, 3, 4]);
    expect(new Set(received.map((item) => item.id)).size).toBe(4);
    expect(currentSectorMission(state, "life_support")).toBeNull();
  });
});
