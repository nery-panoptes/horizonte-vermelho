import { remainingAt } from "./clock";
import { SECTOR_IDS, type Phase, type SectorId, type SessionState, type VoteDecision } from "./types";

/** Pausa dramática entre a conclusão coletiva da primeira rodada e a detecção de Phi. */
export const CONTACT_CONFIRMATION_DELAY_MS = 10_000;

export function getRemainingMs(state: SessionState, nowMs: number): number {
  return remainingAt(state.clock, nowMs);
}

export function getVoteTally(state: SessionState): Record<VoteDecision, number> {
  return SECTOR_IDS.reduce<Record<VoteDecision, number>>((acc, sectorId) => {
    const vote = state.votes[sectorId];
    if (vote) acc[vote] += 1;
    return acc;
  }, { WELCOME: 0, DENY: 0 });
}

export function completedDiagnostics(state: SessionState): number {
  return SECTOR_IDS.filter((sectorId) => state.sectors[sectorId].diagnosticComplete).length;
}

/** Instante mais recente em que os quatro diagnósticos foram confirmados. */
export function diagnosticsCompletedAt(state: SessionState): number | null {
  for (let index = state.events.length - 1; index >= 0; index -= 1) {
    const event = state.events[index];
    if (event.type === "DIAGNOSTICS_ALL_COMPLETED") return event.atMs;
  }
  return null;
}

export function shouldArmContact(state: SessionState, nowMs: number): boolean {
  if (state.phase !== "DIAGNOSTIC" || completedDiagnostics(state) < SECTOR_IDS.length) return false;
  const completedAt = diagnosticsCompletedAt(state);
  return completedAt !== null && nowMs - completedAt >= CONTACT_CONFIRMATION_DELAY_MS;
}


/** Rodada de missões nominais de uma fase. DIAGNOSTIC e CONTACT_ARMED formam a mesma rodada. */
export type MissionRound = "DIAGNOSTIC" | "STABILIZATION" | "INTEGRATION";
/** Carga regular idêntica para todos os setores, mesmo com equipes de tamanhos diferentes. */
export const MISSIONS_PER_SECTOR_PER_ROUND = 4;

export function missionRound(phase: Phase): MissionRound | null {
  if (phase === "DIAGNOSTIC" || phase === "CONTACT_ARMED") return "DIAGNOSTIC";
  if (phase === "STABILIZATION") return "STABILIZATION";
  if (phase === "INTEGRATION") return "INTEGRATION";
  return null;
}

/** Verdadeiro se o participante já teve uma resposta correta nesta rodada de missões. */
export function hasCompletedRound(state: SessionState, participantId: string, round: MissionRound): boolean {
  return Object.values(state.responses).some((response) =>
    response.participantId === participantId && response.correct && response.phase !== undefined && missionRound(response.phase) === round,
  );
}

export function completedSectorMissionIds(state: SessionState, sectorId: SectorId, round: MissionRound): string[] {
  return [...new Set(Object.values(state.responses)
    .filter((response) => response.sectorId === sectorId
      && response.correct
      && !response.missionId.startsWith("EVENT:")
      && missionRound(response.phase) === round)
    .map((response) => response.missionId))];
}

/** Missões regulares substituídas pelo administrador, sem acerto, erro ou penalidade. */
export function skippedSectorMissionIds(state: SessionState, sectorId: SectorId, round: MissionRound): string[] {
  return [...new Set(state.events
    .filter((event) => event.type === "MISSION_SKIPPED"
      && event.payload.sectorId === sectorId
      && event.payload.round === round
      && typeof event.payload.missionId === "string")
    .map((event) => event.payload.missionId as string))];
}

/** Missões que já não devem permanecer na fila: respondidas corretamente ou substituídas. */
export function resolvedSectorMissionIds(state: SessionState, sectorId: SectorId, round: MissionRound): string[] {
  return [...new Set([
    ...completedSectorMissionIds(state, sectorId, round),
    ...skippedSectorMissionIds(state, sectorId, round),
  ])];
}

export interface SectorProgress {
  round: MissionRound;
  completed: number;
  skipped: number;
  resolved: number;
  total: number;
  percent: number;
}

/**
 * Progresso do setor na rodada de missões da fase atual.
 *
 * - Cada setor recebe exatamente quatro missões regulares por rodada.
 * - Erros não concluem; um acerto depois de erros conclui uma vez; acertos repetidos não somam.
 * - Uma substituição administrativa avança a fila, mas fica separada dos acertos.
 * - O tamanho da equipe nunca altera o denominador, evitando vantagem ou punição por quantidade.
 * - Fases sem missão nominal retornam `null`, para a tela não exibir um 0% enganoso.
 * - Nada é apagado: as respostas de rodadas anteriores continuam no relatório.
 */
export function sectorProgress(state: SessionState, sectorId: SectorId): SectorProgress | null {
  const round = missionRound(state.phase);
  if (!round) return null;
  const completed = Math.min(MISSIONS_PER_SECTOR_PER_ROUND, completedSectorMissionIds(state, sectorId, round).length);
  const skipped = Math.min(MISSIONS_PER_SECTOR_PER_ROUND, skippedSectorMissionIds(state, sectorId, round).length);
  const resolved = Math.min(MISSIONS_PER_SECTOR_PER_ROUND, new Set(resolvedSectorMissionIds(state, sectorId, round)).size);
  const total = MISSIONS_PER_SECTOR_PER_ROUND;
  return { round, completed, skipped, resolved, total, percent: Math.round((resolved / total) * 100) };
}
