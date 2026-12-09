import { describe, expect, it } from "vitest";
import { activeParticipantCount, applyCommand, createInitialSession, MAX_REGISTERED_PARTICIPANTS_PER_SECTOR, MAX_REGISTERED_PARTICIPANTS_TOTAL, MAX_VISIBLE_CREW_PER_SECTOR, remainingSectorCapacity, SECTOR_IDS, visibleCrewCount, type AdminActor, type SessionState, type TeamActor } from "../src/domain";

const admin: AdminActor = { kind: "admin", uid: "admin-capacity" };

function actor(sectorId: (typeof SECTOR_IDS)[number]): TeamActor {
  return { kind: "team", sectorId, deviceId: `device-${sectorId}` };
}

function fillSector(state: SessionState, sectorId: (typeof SECTOR_IDS)[number]): SessionState {
  const team = actor(sectorId);
  let next = applyCommand(state, { type: "REGISTER_LEADER", actor: team, participantId: `${sectorId}-1`, name: "Líder", nowMs: 1 });
  for (let index = 2; index <= MAX_REGISTERED_PARTICIPANTS_PER_SECTOR; index += 1) {
    next = applyCommand(next, { type: "ADD_PARTICIPANT", actor: team, participantId: `${sectorId}-${index}`, name: `Tripulante ${index}`, nowMs: index });
  }
  return next;
}

describe("lotação da Base Horizonte", () => {
  it("permite sete pessoas cadastradas no setor e recusa a oitava", () => {
    let state = fillSector(createInitialSession("capacity", admin.uid), "energy");
    expect(state.sectors.energy.participantIds).toHaveLength(7);
    expect(remainingSectorCapacity(state, "energy")).toBe(0);
    expect(() => applyCommand(state, { type: "ADD_PARTICIPANT", actor: actor("energy"), participantId: "energy-8", name: "Excedente", nowMs: 8 })).toThrowError("no máximo 7");
  });

  it("permite vinte e oito pessoas no total e recusa qualquer nova entrada", () => {
    let state = createInitialSession("full-base", admin.uid);
    for (const sectorId of SECTOR_IDS) state = fillSector(state, sectorId);
    expect(activeParticipantCount(state)).toBe(MAX_REGISTERED_PARTICIPANTS_TOTAL);
    expect(() => applyCommand(state, { type: "ADD_PARTICIPANT", actor: actor("life_support"), participantId: "p29", name: "Excedente", nowMs: 30 })).toThrowError("no máximo 28");
  });

  it("remover uma pessoa libera exatamente uma vaga no setor e na base", () => {
    let state = createInitialSession("remove", admin.uid);
    for (const sectorId of SECTOR_IDS) state = fillSector(state, sectorId);
    state = applyCommand(state, { type: "REMOVE_PARTICIPANT", actor: admin, participantId: "biohabitat-5", reason: "ausência", nowMs: 40 });
    expect(activeParticipantCount(state)).toBe(27);
    expect(remainingSectorCapacity(state, "biohabitat")).toBe(1);
    state = applyCommand(state, { type: "ADD_PARTICIPANT", actor: actor("biohabitat"), participantId: "biohabitat-replacement", name: "Substituto", nowMs: 41 });
    expect(activeParticipantCount(state)).toBe(28);
    expect(remainingSectorCapacity(state, "biohabitat")).toBe(0);
  });

  it("reiniciar o setor libera as cinco vagas sem apagar o histórico", () => {
    let state = fillSector(createInitialSession("reset", admin.uid), "communications");
    state = applyCommand(state, { type: "RESET_SECTOR", actor: admin, sectorId: "communications", reason: "teste", nowMs: 50 });
    expect(activeParticipantCount(state)).toBe(0);
    expect(remainingSectorCapacity(state, "communications")).toBe(7);
    expect(Object.keys(state.participants)).toHaveLength(7);
    expect(Object.values(state.participants).every((participant) => !participant.active)).toBe(true);
  });

  it("mantém o teto de cinco apenas na representação visual", () => {
    const state = fillSector(createInitialSession("visible", admin.uid), "life_support");
    expect(activeParticipantCount(state)).toBe(7);
    expect(visibleCrewCount(state, "life_support")).toBe(MAX_VISIBLE_CREW_PER_SECTOR);
    expect(MAX_VISIBLE_CREW_PER_SECTOR).toBe(5);
  });
});
