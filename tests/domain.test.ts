import { describe, expect, it } from "vitest";
import { applyCommand, createInitialSession, DomainError, getRemainingMs, SECTOR_IDS, type AdminActor, type TeamActor } from "../src/domain";
import { throughOpening } from "./helpers/opening";

const admin: AdminActor = { kind: "admin", uid: "admin-1" };
const lifeLeader: TeamActor = { kind: "team", sectorId: "life_support", deviceId: "phone-life" };

function claimedSession() {
  let state = createInitialSession("session-1", admin.uid);
  state = applyCommand(state, { type: "REGISTER_LEADER", actor: lifeLeader, participantId: "p1", name: "Lia", nowMs: 0 });
  state = applyCommand(state, { type: "ADD_PARTICIPANT", actor: lifeLeader, participantId: "p2", name: "Rui", nowMs: 1 });
  return state;
}

function votingSession() {
  let state = createInitialSession("session-vote", admin.uid);
  const actors: TeamActor[] = [
    { kind: "team", sectorId: "life_support", deviceId: "d1" },
    { kind: "team", sectorId: "energy", deviceId: "d2" },
    { kind: "team", sectorId: "biohabitat", deviceId: "d3" },
    { kind: "team", sectorId: "communications", deviceId: "d4" },
  ];
  actors.forEach((actor, index) => {
    state = applyCommand(state, { type: "REGISTER_LEADER", actor, participantId: `p${index}`, name: `L${index}`, nowMs: index });
  });
  state = applyCommand(state, { type: "ENTER_PHASE", actor: admin, phase: "WARMUP", durationMs: 600_000, nowMs: 10 });
  state = throughOpening(state, admin, 720_000, 20);
  state = applyCommand(state, { type: "TRIGGER_CONTACT", actor: admin, force: true, nowMs: 30 });
  state = applyCommand(state, { type: "ENTER_PHASE", actor: admin, phase: "VOTING", durationMs: 90_000, nowMs: 40 });
  return { state, actors };
}

describe("estado inicial", () => {
  it("cria quatro setores sem líder e recursos completos", () => {
    const state = createInitialSession("s", admin.uid);
    expect(Object.keys(state.sectors)).toHaveLength(4);
    expect(state.sectors.life_support.leaderParticipantId).toBeNull();
    expect(state.resources.oxygen).toBe(100);
    expect(state.phase).toBe("SETUP");
  });
});

describe("liderança", () => {
  it("vincula o primeiro aparelho e impede segunda reivindicação", () => {
    let state = createInitialSession("s", admin.uid);
    state = applyCommand(state, { type: "REGISTER_LEADER", actor: lifeLeader, participantId: "p1", name: "Lia", nowMs: 0 });
    expect(state.sectors.life_support.leaderParticipantId).toBe("p1");
    expect(() => applyCommand(state, { type: "REGISTER_LEADER", actor: { ...lifeLeader, deviceId: "outro" }, participantId: "p2", name: "Noa", nowMs: 1 })).toThrowError(DomainError);
  });

  it("permite transferência administrativa sem perder integrantes", () => {
    let state = claimedSession();
    state = applyCommand(state, { type: "TRANSFER_LEADER", actor: admin, sectorId: "life_support", participantId: "p2", newDeviceId: "phone-new", reason: "bateria", nowMs: 2 });
    expect(state.sectors.life_support.leaderParticipantId).toBe("p2");
    expect(state.sectors.life_support.participantIds).toEqual(["p1", "p2"]);
    expect(state.events.at(-1)?.type).toBe("LEADER_TRANSFERRED");
  });

  it("prepara e conclui a troca para outro aparelho", () => {
    let state = claimedSession();
    state = applyCommand(state, { type: "PREPARE_DEVICE_TRANSFER", actor: admin, sectorId: "life_support", participantId: "p2", reason: "troca de celular", nowMs: 2 });
    expect(state.sectors.life_support.leaderParticipantId).toBe("p2");
    expect(state.sectors.life_support.leaderDeviceId).toBeNull();
    const newDevice: TeamActor = { kind: "team", sectorId: "life_support", deviceId: "phone-replacement" };
    state = applyCommand(state, { type: "CLAIM_LEADER_DEVICE", actor: newDevice, participantId: "p2", nowMs: 3 });
    expect(state.sectors.life_support.leaderDeviceId).toBe("phone-replacement");
    expect(state.sectors.life_support.connected).toBe(true);
  });

  it("remove o líder e prepara automaticamente o sucessor", () => {
    let state = claimedSession();
    state = applyCommand(state, { type: "REMOVE_PARTICIPANT", actor: admin, participantId: "p1", reason: "ausência", nowMs: 2 });
    expect(state.participants.p1.active).toBe(false);
    expect(state.sectors.life_support.participantIds).toEqual(["p2"]);
    expect(state.sectors.life_support.leaderParticipantId).toBe("p2");
    expect(state.sectors.life_support.leaderDeviceId).toBeNull();
  });

  it("reinicia um setor preservando o histórico", () => {
    let state = claimedSession();
    state = applyCommand(state, { type: "RESET_SECTOR", actor: admin, sectorId: "life_support", reason: "teste técnico", nowMs: 2 });
    expect(state.sectors.life_support.participantIds).toEqual([]);
    expect(state.sectors.life_support.leaderParticipantId).toBeNull();
    expect(state.participants.p1.active).toBe(false);
    expect(state.events.at(-1)?.type).toBe("SECTOR_RESET");
  });
});

describe("Pausa Pedagógica Global", () => {
  it("congela e retoma exatamente com acréscimo opcional", () => {
    let state = claimedSession();
    state = applyCommand(state, { type: "ENTER_PHASE", actor: admin, phase: "WARMUP", durationMs: 600_000, nowMs: 1_000 });
    state = applyCommand(state, { type: "PAUSE_GLOBAL", actor: admin, reason: "dúvida", nowMs: 61_000 });
    expect(state.clock.status).toBe("paused");
    expect(state.clock.remainingMs).toBe(540_000);
    expect(getRemainingMs(state, 500_000)).toBe(540_000);
    state = applyCommand(state, { type: "RESUME_GLOBAL", actor: admin, addTimeMs: 30_000, nowMs: 100_000 });
    expect(state.clock.status).toBe("running");
    expect(getRemainingMs(state, 100_000)).toBe(570_000);
  });

  it("bloqueia respostas enquanto pausada", () => {
    let state = claimedSession();
    state = applyCommand(state, { type: "ENTER_PHASE", actor: admin, phase: "WARMUP", durationMs: 600_000, nowMs: 0 });
    state = applyCommand(state, { type: "PAUSE_GLOBAL", actor: admin, reason: "mediação", nowMs: 1_000 });
    expect(() => applyCommand(state, { type: "SUBMIT_RESPONSE", actor: lifeLeader, attemptId: "a1", missionId: "AQ-1", participantId: "p1", answer: 10, correct: true, attemptNumber: 1, nowMs: 2_000 })).toThrowError("Pausa Pedagógica");
  });
});

describe("respostas", () => {
  it("aplica penalidade uma única vez para o mesmo attemptId", () => {
    let state = claimedSession();
    state = applyCommand(state, { type: "ENTER_PHASE", actor: admin, phase: "WARMUP", durationMs: 600_000, nowMs: 0 });
    const command = { type: "SUBMIT_RESPONSE" as const, actor: lifeLeader, attemptId: "same", missionId: "AQ", participantId: "p1", answer: 7, correct: false, attemptNumber: 1, nowMs: 1_000 };
    state = applyCommand(state, command);
    const eventCount = state.events.length;
    expect(state.sectors.life_support.integrity).toBe(97);
    expect(state.resources.oxygen).toBe(97);
    expect(getRemainingMs(state, 1_000)).toBe(584_000);
    const duplicate = applyCommand(state, command);
    expect(duplicate.events).toHaveLength(eventCount);
    expect(duplicate.sectors.life_support.integrity).toBe(97);
  });

  it("impede resposta de participante removido", () => {
    let state = claimedSession();
    state = applyCommand(state, { type: "ENTER_PHASE", actor: admin, phase: "WARMUP", durationMs: 600_000, nowMs: 0 });
    state = applyCommand(state, { type: "REMOVE_PARTICIPANT", actor: admin, participantId: "p2", reason: "ausência", nowMs: 1 });
    expect(() => applyCommand(state, { type: "SUBMIT_RESPONSE", actor: lifeLeader, attemptId: "removed", missionId: "AQ", participantId: "p2", answer: 7, correct: true, attemptNumber: 1, nowMs: 2 })).toThrowError("ativo no setor");
  });
});

describe("contato com Phi", () => {
  it("arma o contato dez segundos após os quatro diagnósticos", () => {
    let state = claimedSession();
    state = applyCommand(state, { type: "ENTER_PHASE", actor: admin, phase: "WARMUP", durationMs: 600_000, nowMs: 0 });
    state = throughOpening(state, admin, 900_000, 1);
    for (const [index, sectorId] of SECTOR_IDS.entries()) {
      state = applyCommand(state, { type: "MARK_DIAGNOSTIC_COMPLETE", actor: admin, sectorId, nowMs: 100 + index });
    }
    expect(state.clock.status).toBe("idle");
    expect(state.events.at(-1)).toMatchObject({ type: "DIAGNOSTICS_ALL_COMPLETED", payload: { confirmationDelayMs: 10_000 } });
    state = applyCommand(state, { type: "EVALUATE_CONTACT", actor: { kind: "system" }, investigationElapsedMs: 9_999, nowMs: 10_102 });
    expect(state.phase).toBe("DIAGNOSTIC");
    state = applyCommand(state, { type: "EVALUATE_CONTACT", actor: { kind: "system" }, investigationElapsedMs: 10_000, nowMs: 10_103 });
    expect(state.phase).toBe("CONTACT_ARMED");
    expect(state.contactArmed).toBe(true);
  });

  it("não dispara por tempo enquanto algum setor ainda não concluiu", () => {
    let state = claimedSession();
    state = applyCommand(state, { type: "ENTER_PHASE", actor: admin, phase: "WARMUP", durationMs: 600_000, nowMs: 0 });
    state = throughOpening(state, admin, 900_000, 1);
    for (const sectorId of SECTOR_IDS.slice(0, 3)) state = applyCommand(state, { type: "MARK_DIAGNOSTIC_COMPLETE", actor: admin, sectorId, nowMs: 2 });
    state = applyCommand(state, { type: "EVALUATE_CONTACT", actor: { kind: "system" }, investigationElapsedMs: 60 * 60_000, nowMs: 60 * 60_000 });
    expect(state.phase).toBe("DIAGNOSTIC");
  });

  it("congela o relógio durante o primeiro contato dirigido", () => {
    let state = claimedSession();
    state = applyCommand(state, { type: "ENTER_PHASE", actor: admin, phase: "WARMUP", durationMs: 600_000, nowMs: 0 });
    state = throughOpening(state, admin, 720_000, 1);
    state = applyCommand(state, { type: "TRIGGER_CONTACT", actor: admin, force: true, durationMs: 420_000, nowMs: 2 });
    expect(state.phase).toBe("PHI_CONTACT");
    expect(state.clock.status).toBe("idle");
    expect(getRemainingMs(state, 2)).toBe(0);
  });

  it("permite recalcular o contato sem descontar tempo de um relógio parado", () => {
    let state = claimedSession();
    const actor = { kind: "team", sectorId: "communications", deviceId: "device-communications" } as const;
    state = applyCommand(state, { type: "REGISTER_LEADER", actor, participantId: "com-lider", name: "Líder", nowMs: 0 });
    state = applyCommand(state, { type: "ENTER_PHASE", actor: admin, phase: "WARMUP", durationMs: 0, nowMs: 1 });
    state = throughOpening(state, admin, 720_000, 2);
    state = applyCommand(state, { type: "TRIGGER_CONTACT", actor: admin, force: true, nowMs: 3 });
    state = applyCommand(state, { type: "SUBMIT_RESPONSE", actor, attemptId: "phi-erro", missionId: "EVENT:COMMS-TRANSLATE", participantId: "com-lider", answer: 7, correct: false, attemptNumber: 1, nowMs: 4 });
    expect(state.clock.status).toBe("idle");
    expect(state.responses["phi-erro"].timeDeltaMs).toBe(0);
  });
});

describe("votação", () => {
  it("acolhe Phi por maioria", () => {
    let { state, actors } = votingSession();
    const decisions = ["WELCOME", "WELCOME", "WELCOME", "DENY"] as const;
    actors.forEach((actor, index) => { state = applyCommand(state, { type: "CAST_VOTE", actor, decision: decisions[index], nowMs: 50 + index }); });
    state = applyCommand(state, { type: "RESOLVE_VOTE", actor: admin, nowMs: 60 });
    expect(state.phase).toBe("PHI_WELCOMED");
    expect(state.branch).toBe("phi_welcomed");
    expect(state.resources.contamination).toBe(15);
    expect(state.resources.shield).toBe(0);
  });

  it("ativa Hipátia no empate e acolhe após novo empate solucionado", () => {
    let { state, actors } = votingSession();
    const tied = ["WELCOME", "WELCOME", "DENY", "DENY"] as const;
    actors.forEach((actor, index) => { state = applyCommand(state, { type: "CAST_VOTE", actor, decision: tied[index], nowMs: 50 + index }); });
    state = applyCommand(state, { type: "RESOLVE_VOTE", actor: admin, nowMs: 60 });
    expect(state.phase).toBe("HIPATIA");
    state = applyCommand(state, { type: "COMPLETE_HIPATIA", actor: admin, solved: true, nowMs: 61 });
    expect(state.phase).toBe("VOTING");
    expect(state.voteRound).toBe(2);
    actors.forEach((actor, index) => { state = applyCommand(state, { type: "CAST_VOTE", actor, decision: tied[index], nowMs: 70 + index }); });
    state = applyCommand(state, { type: "RESOLVE_VOTE", actor: admin, nowMs: 80 });
    expect(state.phase).toBe("PHI_WELCOMED");
  });

  it("nega entrada se Hipátia não for concluído", () => {
    let { state, actors } = votingSession();
    const tied = ["WELCOME", "DENY", "WELCOME", "DENY"] as const;
    actors.forEach((actor, index) => { state = applyCommand(state, { type: "CAST_VOTE", actor, decision: tied[index], nowMs: 50 + index }); });
    state = applyCommand(state, { type: "RESOLVE_VOTE", actor: admin, nowMs: 60 });
    state = applyCommand(state, { type: "COMPLETE_HIPATIA", actor: admin, solved: false, nowMs: 61 });
    expect(state.phase).toBe("PHI_DENIED");
    expect(state.branch).toBe("phi_denied");
    expect(state.resources.hull).toBe(80);
    // 85 após a onda precursora, menos 12 pelo impacto da recusa.
    expect(state.resources.energy).toBe(73);
  });
});

describe("recursos globais", () => {
  it("permite ajuste administrativo auditável e limitado entre zero e cem", () => {
    let state = createInitialSession("resources", admin.uid);
    state = applyCommand(state, { type: "ADJUST_RESOURCE", actor: admin, resource: "energy", delta: -35, reason: "simulação", nowMs: 1 });
    expect(state.resources.energy).toBe(65);
    state = applyCommand(state, { type: "ADJUST_RESOURCE", actor: admin, resource: "energy", delta: 80, reason: "correção", nowMs: 2 });
    expect(state.resources.energy).toBe(100);
    expect(state.events.at(-1)?.type).toBe("RESOURCE_ADJUSTED");
  });
});

