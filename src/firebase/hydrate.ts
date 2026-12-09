import { createInitialSession, type SessionState } from "../domain";

/**
 * O Realtime Database não persiste objetos e listas vazios. Recompõe esses
 * campos antes de entregar o estado ao React ou à máquina de estados.
 */
export function hydrateRemoteSession(remote: SessionState): SessionState {
  const base = createInitialSession(remote.id, remote.adminUid);
  return {
    ...base,
    ...remote,
    clock: { ...base.clock, ...remote.clock },
    resources: { ...base.resources, ...remote.resources },
    sectors: Object.fromEntries(Object.entries(base.sectors).map(([sectorId, sector]) => [
      sectorId,
      { ...sector, ...(remote.sectors?.[sectorId as keyof SessionState["sectors"]] ?? {}) },
    ])) as SessionState["sectors"],
    participants: remote.participants ?? {},
    responses: remote.responses ?? {},
    processedAttemptIds: remote.processedAttemptIds ?? {},
    votes: remote.votes ?? {},
    events: remote.events ? Object.values(remote.events) : [],
  };
}
