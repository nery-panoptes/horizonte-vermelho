import { describe, expect, it } from "vitest";
import { buildMissionReport, createInitialSession, type ResponseRecord, type SectorId } from "../src/domain";

function response(attemptId: string, sectorId: SectorId, correct: boolean, timeDeltaMs = 0): ResponseRecord {
  return {
    attemptId,
    missionId: "AQ",
    phase: "DIAGNOSTIC",
    sectorId,
    participantId: `participant-${sectorId}`,
    answer: 1,
    correct,
    attemptNumber: correct ? 1 : 2,
    submittedAtMs: 0,
    integrityDelta: correct ? 3 : -5,
    timeDeltaMs,
  };
}

describe("relatório final", () => {
  it("identifica risco, precisão e atividade pelos registros reais", () => {
    const state = createInitialSession("report", "admin");
    state.sectors.life_support.participantIds = ["p1"];
    state.sectors.life_support.integrity = 85;
    state.sectors.energy.participantIds = ["p2"];
    state.responses = {
      a1: response("a1", "life_support", false, -30_000),
      a2: response("a2", "life_support", false, -15_000),
      a3: response("a3", "life_support", true),
      b1: response("b1", "energy", true),
      b2: response("b2", "energy", true),
    };
    state.branch = "phi_welcomed";
    state.events.push({ id: "e1", type: "GLOBAL_PAUSED", atMs: 0, actor: { kind: "admin", uid: "admin" }, payload: {} });

    const report = buildMissionReport(state);
    expect(report.totalAnswers).toBe(5);
    expect(report.totalWrong).toBe(2);
    expect(report.totalTimeLostMs).toBe(45_000);
    expect(report.closestToDisaster).toBe("life_support");
    expect(report.highestAccuracy).toBe("energy");
    expect(report.mostActive).toBe("energy");
    expect(report.pauseCount).toBe(1);
    expect(report.decision).toBe("WELCOME");
  });

  it("não inventa prêmios quando nenhuma missão foi respondida", () => {
    const report = buildMissionReport(createInitialSession("empty", "admin"));
    expect(report.closestToDisaster).toBeNull();
    expect(report.highestAccuracy).toBeNull();
    expect(report.mostActive).toBeNull();
    expect(report.decision).toBe("UNDECIDED");
  });
});
