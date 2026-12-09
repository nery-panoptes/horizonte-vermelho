import type { SectorId, SessionState } from "./types";

/** Capacidade de cadastro e jogo. Todos recebem missão, mesmo quando não estão visíveis no mapa. */
export const MAX_REGISTERED_PARTICIPANTS_PER_SECTOR = 7;
export const MAX_REGISTERED_PARTICIPANTS_TOTAL = 28;

/** Limite puramente visual: o mapa não renderiza mais de cinco astronautas por setor. */
export const MAX_VISIBLE_CREW_PER_SECTOR = 5;
export const MAX_VISIBLE_CREW_TOTAL = 20;

export function activeParticipantCount(state: SessionState): number {
  return Object.values(state.participants).filter((participant) => participant.active).length;
}

export function activeSectorParticipantCount(state: SessionState, sectorId: SectorId): number {
  return state.sectors[sectorId].participantIds.filter((participantId) => state.participants[participantId]?.active).length;
}

export function remainingSectorCapacity(state: SessionState, sectorId: SectorId): number {
  return Math.max(0, Math.min(
    MAX_REGISTERED_PARTICIPANTS_PER_SECTOR - activeSectorParticipantCount(state, sectorId),
    MAX_REGISTERED_PARTICIPANTS_TOTAL - activeParticipantCount(state),
  ));
}

/** Quantos sprites devem aparecer; participantes excedentes continuam no terminal e nas missões. */
export function visibleCrewCount(state: SessionState, sectorId: SectorId): number {
  return Math.min(activeSectorParticipantCount(state, sectorId), MAX_VISIBLE_CREW_PER_SECTOR);
}
