import { createIdleClock } from "./clock";
import { SECTOR_IDS, type SectorId, type SectorState, type SessionState } from "./types";

function createSector(id: SectorId): SectorState {
  return {
    id,
    leaderParticipantId: null,
    leaderDeviceId: null,
    participantIds: [],
    connected: false,
    integrity: 100,
    missionId: null,
    diagnosticComplete: false,
    radarRestored: false,
  };
}

export function createInitialSession(id: string, adminUid: string): SessionState {
  const sectors = Object.fromEntries(SECTOR_IDS.map((sectorId) => [sectorId, createSector(sectorId)])) as Record<SectorId, SectorState>;
  return {
    id,
    adminUid,
    version: 1,
    phase: "SETUP",
    branch: null,
    clock: createIdleClock(),
    openingTimelineMs: null,
    pause: null,
    resources: { oxygen: 100, energy: 100, biohabitat: 100, hull: 100, contamination: 0, shield: 0 },
    sectors,
    participants: {},
    responses: {},
    processedAttemptIds: {},
    votes: {},
    voteRound: 1,
    hipatiaSolved: null,
    contactArmed: false,
    events: [],
  };
}

