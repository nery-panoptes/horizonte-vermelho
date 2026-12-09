import { SECTOR_IDS, type SectorId, type SessionState } from "./types";

export interface SectorReport {
  sectorId: SectorId;
  participants: number;
  answers: number;
  correct: number;
  completedMissions: number;
  assignedMissions: number;
  wrong: number;
  accuracy: number;
  timeLostMs: number;
  integrity: number;
  riskScore: number;
}

export interface MissionReport {
  sectors: Record<SectorId, SectorReport>;
  totalAnswers: number;
  totalCorrect: number;
  totalWrong: number;
  totalTimeLostMs: number;
  pauseCount: number;
  leaderTransfers: number;
  closestToDisaster: SectorId | null;
  highestAccuracy: SectorId | null;
  mostActive: SectorId | null;
  decision: "WELCOME" | "DENY" | "UNDECIDED";
  finalState: "STABLE" | "CRITICAL";
}

function pickSector(reports: SectorReport[], score: (report: SectorReport) => number, highest = true): SectorId | null {
  const active = reports.filter((report) => report.answers > 0);
  if (active.length === 0) return null;
  return [...active].sort((a, b) => {
    const difference = score(b) - score(a);
    return highest ? difference : -difference;
  })[0].sectorId;
}

export function buildMissionReport(state: SessionState): MissionReport {
  const sectorReports = SECTOR_IDS.map((sectorId): SectorReport => {
    const responses = Object.values(state.responses).filter((response) => response.sectorId === sectorId);
    const completedMissions = new Set(responses.filter((response) => response.correct).map((response) => response.missionId)).size;
    const correct = completedMissions;
    const wrong = responses.filter((response) => !response.correct).length;
    const timeLostMs = Math.abs(responses.reduce((sum, response) => sum + Math.min(0, response.timeDeltaMs), 0));
    const integrity = state.sectors[sectorId].integrity;
    return {
      sectorId,
      participants: state.sectors[sectorId].participantIds.length,
      answers: responses.length,
      correct,
      completedMissions,
      assignedMissions: 14,
      wrong,
      accuracy: responses.length === 0 ? 0 : Math.round((responses.filter((response) => response.correct).length / responses.length) * 100),
      timeLostMs,
      integrity,
      riskScore: wrong * 10 + Math.round(timeLostMs / 1_000) + (100 - integrity),
    };
  });
  const sectors = Object.fromEntries(sectorReports.map((report) => [report.sectorId, report])) as Record<SectorId, SectorReport>;
  const totalAnswers = sectorReports.reduce((sum, report) => sum + report.answers, 0);
  const totalCorrect = sectorReports.reduce((sum, report) => sum + report.correct, 0);
  const totalWrong = sectorReports.reduce((sum, report) => sum + report.wrong, 0);
  const totalTimeLostMs = sectorReports.reduce((sum, report) => sum + report.timeLostMs, 0);
  const averageIntegrity = SECTOR_IDS.reduce((sum, sectorId) => sum + state.sectors[sectorId].integrity, 0) / SECTOR_IDS.length;
  const resourceFloor = Math.min(state.resources.oxygen, state.resources.energy, state.resources.biohabitat, state.resources.hull);

  return {
    sectors,
    totalAnswers,
    totalCorrect,
    totalWrong,
    totalTimeLostMs,
    pauseCount: state.events.filter((event) => event.type === "GLOBAL_PAUSED").length,
    leaderTransfers: state.events.filter((event) => event.type === "LEADER_TRANSFERRED").length,
    closestToDisaster: pickSector(sectorReports, (report) => report.riskScore),
    // Empates de precisão seguem a ordem fixa dos setores; volume não volta como critério oculto.
    highestAccuracy: pickSector(sectorReports, (report) => report.accuracy),
    mostActive: pickSector(sectorReports, (report) => report.integrity),
    decision: state.branch === "phi_welcomed" ? "WELCOME" : state.branch === "phi_denied" ? "DENY" : "UNDECIDED",
    finalState: averageIntegrity >= 50 && resourceFloor >= 25 && state.resources.shield >= 20 ? "STABLE" : "CRITICAL",
  };
}
