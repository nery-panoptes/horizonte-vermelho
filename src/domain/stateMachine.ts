import { adjustClock, createIdleClock, finishClock, pauseClock, remainingAt, resumeClock, startClock } from "./clock";
import { DomainError, invariant } from "./errors";
import { activeParticipantCount, activeSectorParticipantCount, MAX_REGISTERED_PARTICIPANTS_PER_SECTOR, MAX_REGISTERED_PARTICIPANTS_TOTAL } from "./limits";
import { OPENING_DURATION_MS, OPENING_ENERGY_DAMAGE, directedOpeningTransitionMs, openingElapsedMs, openingFinished, openingRun } from "./opening";
import { CONTACT_CONFIRMATION_DELAY_MS, completedDiagnostics, getVoteTally, missionRound, resolvedSectorMissionIds, sectorProgress, shouldArmContact } from "./selectors";
import type { Actor, AdminActor, AuditEvent, Branch, GameCommand, Phase, ResourceKey, SessionState, TeamActor } from "./types";

const allowedTransitions: Record<Phase, Phase[]> = {
  SETUP: ["WARMUP"],
  WARMUP: ["OPENING"],
  OPENING: ["DIAGNOSTIC"],
  DIAGNOSTIC: ["CONTACT_ARMED", "PHI_CONTACT"],
  CONTACT_ARMED: ["PHI_CONTACT"],
  PHI_CONTACT: ["VOTING"],
  VOTING: ["HIPATIA", "PHI_WELCOMED", "PHI_DENIED"],
  HIPATIA: ["VOTING", "PHI_DENIED"],
  PHI_WELCOMED: ["STABILIZATION"],
  PHI_DENIED: ["STABILIZATION"],
  STABILIZATION: ["INTEGRATION"],
  INTEGRATION: ["APPRECIATION"],
  // Mantida apenas para que uma sessão antiga já persistida consiga prosseguir.
  FORMALIZATION: ["APPRECIATION"],
  APPRECIATION: ["RESULTS"],
  RESULTS: ["FINISHED"],
  FINISHED: [],
};

function assertAdmin(state: SessionState, actor: AdminActor): void {
  invariant(actor.uid === state.adminUid, "ADMIN_REQUIRED", "A ação exige o administrador da sessão.");
}

function assertPrivileged(state: SessionState, actor: AdminActor | { kind: "system" }): void {
  if (actor.kind === "admin") assertAdmin(state, actor);
}

function assertLeader(state: SessionState, actor: TeamActor): void {
  const sector = state.sectors[actor.sectorId];
  invariant(sector.leaderDeviceId === actor.deviceId, "LEADER_REQUIRED", "Somente o aparelho do líder pode executar esta ação.");
}

function assertInteractive(state: SessionState): void {
  invariant(state.clock.status !== "paused", "SESSION_PAUSED", "A sessão está em Pausa Pedagógica Global.");
}

function assertParticipantCapacity(state: SessionState, sectorId: TeamActor["sectorId"]): void {
  invariant(activeParticipantCount(state) < MAX_REGISTERED_PARTICIPANTS_TOTAL, "SESSION_CAPACITY_REACHED", `A Base Horizonte comporta no máximo ${MAX_REGISTERED_PARTICIPANTS_TOTAL} participantes ativos.`);
  invariant(activeSectorParticipantCount(state, sectorId) < MAX_REGISTERED_PARTICIPANTS_PER_SECTOR, "SECTOR_CAPACITY_REACHED", `Cada setor comporta no máximo ${MAX_REGISTERED_PARTICIPANTS_PER_SECTOR} participantes cadastrados.`);
}

function eventId(state: SessionState): string {
  return `event-${state.version}-${state.events.length + 1}`;
}

function appendEvent(state: SessionState, type: string, atMs: number, actor: Actor, payload: Record<string, unknown>): void {
  const event: AuditEvent = { id: eventId(state), type, atMs, actor, payload };
  state.events.push(event);
}

/** A abertura dura exatamente 90 s: ajustes de tempo deslocariam a cena e quebrariam a Rodada 1. */
function assertNotOpening(state: SessionState, message: string): void {
  invariant(state.phase !== "OPENING", "OPENING_IN_PROGRESS", message);
}

/** Entrada no diagnóstico a partir da abertura (fim natural ou pulo). */
function enterDiagnosticFromOpening(state: SessionState, durationMs: number, nowMs: number, actor: Actor, via: "completed" | "skipped"): void {
  // Pular omite a apresentação, não a consequência narrativa: a onda precursora
  // já atingiu a base quando a Missão 1 começa. O comando é protegido por runId,
  // portanto este dano é aplicado exatamente uma vez.
  adjustResource(state, "energy", -OPENING_ENERGY_DAMAGE);
  transition(state, "DIAGNOSTIC");
  state.openingTimelineMs = null;
  state.clock = startClock(durationMs, nowMs);
  appendEvent(state, "PHASE_ENTERED", nowMs, actor, {
    phase: "DIAGNOSTIC",
    durationMs,
    via: via === "skipped" ? "opening_skipped" : "opening_completed",
    openingEnergyDamage: -OPENING_ENERGY_DAMAGE,
    energy: state.resources.energy,
  });
}

function transition(state: SessionState, phase: Phase): void {
  invariant(allowedTransitions[state.phase].includes(phase), "INVALID_TRANSITION", `Transição inválida: ${state.phase} -> ${phase}.`);
  state.phase = phase;
}

function clampIntegrity(value: number): number {
  return Math.max(0, Math.min(100, value));
}

function adjustResource(state: SessionState, resource: ResourceKey, delta: number): void {
  state.resources[resource] = clampIntegrity(state.resources[resource] + delta);
}

function applyResponseResourceEffect(state: SessionState, sectorId: TeamActor["sectorId"], delta: number): ResourceKey {
  if (sectorId === "life_support") {
    adjustResource(state, "oxygen", delta);
    return "oxygen";
  }
  if (sectorId === "energy") {
    adjustResource(state, "energy", delta);
    return "energy";
  }
  if (sectorId === "biohabitat" && state.branch === "phi_welcomed") {
    adjustResource(state, "contamination", -delta);
    return "contamination";
  }
  if (sectorId === "biohabitat") {
    adjustResource(state, "biohabitat", delta);
    return "biohabitat";
  }
  if (missionRoundForResource(state.phase) || state.branch === "phi_welcomed") {
    adjustResource(state, "shield", delta);
    return "shield";
  }
  adjustResource(state, "hull", delta);
  return "hull";
}

function missionRoundForResource(phase: Phase): boolean {
  return phase === "STABILIZATION" || phase === "INTEGRATION";
}

function hasCorrectMission(state: SessionState, missionId: string): boolean {
  return Object.values(state.responses).some((response) => response.missionId === missionId && response.correct);
}

/** Registra a conclusão inicial de um setor e abre a pausa dramática quando o quarto termina. */
function completeDiagnostic(state: SessionState, sectorId: TeamActor["sectorId"], nowMs: number, actor: Actor, via: "answers" | "skip" | "manual"): void {
  const sector = state.sectors[sectorId];
  if (sector.diagnosticComplete) return;
  sector.diagnosticComplete = true;
  appendEvent(state, "DIAGNOSTIC_COMPLETED", nowMs, actor, { sectorId, completedCount: completedDiagnostics(state), via });
  if (completedDiagnostics(state) === 4) {
    state.clock = createIdleClock();
    appendEvent(state, "DIAGNOSTICS_ALL_COMPLETED", nowMs, actor, { confirmationDelayMs: CONTACT_CONFIRMATION_DELAY_MS });
  }
}

function assertNarrativeGate(state: SessionState, next: Phase): void {
  const required = state.phase === "PHI_CONTACT" && next === "VOTING" ? ["EVENT:COMMS-TRANSLATE"]
    : state.phase === "PHI_WELCOMED" && next === "STABILIZATION" ? ["EVENT:BIO-SCAN"]
      : state.phase === "PHI_DENIED" && next === "STABILIZATION" ? ["EVENT:BIO-IMPACT"]
        : state.phase === "STABILIZATION" && next === "INTEGRATION"
          ? state.branch === "phi_welcomed"
            ? ["EVENT:LIFE-QUARANTINE", "EVENT:BIO-NEUTRALIZE", "EVENT:ENERGY-PHI", "EVENT:ENERGY-SHIELD", "EVENT:LIFE-FILTER"]
            : ["EVENT:LIFE-BREACH", "EVENT:ENERGY-REROUTE", "EVENT:BIO-DECON", "EVENT:LIFE-OXYGEN", "EVENT:ENERGY-SHIELD-DENY"]
          : [];
  const pending = required.filter((id) => !hasCorrectMission(state, id));
  invariant(pending.length === 0, "NARRATIVE_MISSION_PENDING", `Ainda há ${pending.length} missão(ões) narrativa(s) obrigatória(s) pendente(s).`);
}

function applyBranchEffects(state: SessionState, branch: Exclude<Branch, null>, nowMs: number): void {
  state.branch = branch;
  if (branch === "phi_welcomed") {
    adjustResource(state, "contamination", 15);
  } else {
    adjustResource(state, "hull", -20);
    adjustResource(state, "oxygen", -8);
    adjustResource(state, "energy", -12);
    adjustResource(state, "biohabitat", -6);
    if (state.clock.status === "running" || state.clock.status === "paused") state.clock = adjustClock(state.clock, -90_000, nowMs);
  }
}

export function applyCommand(current: SessionState, command: GameCommand): SessionState {
  if (command.type === "SUBMIT_RESPONSE" && current.processedAttemptIds[command.attemptId]) return current;
  // FINISHED encerra a experiência: nenhum comando tardio altera relógio, recursos, equipes ou relatório.
  if (current.phase === "FINISHED") throw new DomainError("SESSION_FINISHED", "A missão foi encerrada. O relógio está parado e o relatório final está preservado.");

  // Comandos da abertura carregam o id da execução: um segundo clique, uma conclusão atrasada ou
  // uma ação sobre uma abertura já reiniciada não aplicam nada (nem repetem a onda).
  if (command.type === "COMPLETE_OPENING" || command.type === "SET_OPENING_SCENE" || command.type === "SKIP_OPENING" || command.type === "RESTART_OPENING") {
    if (command.actor.kind === "admin") assertAdmin(current, command.actor);
    if (openingRun(current)?.runId !== command.runId) return current;
    if (command.type === "COMPLETE_OPENING" && command.actor.kind === "system" && !openingFinished(current, command.nowMs)) return current;
  }

  const state = structuredClone(current);
  state.version += 1;

  switch (command.type) {
    case "REGISTER_LEADER": { 
      const sector = state.sectors[command.actor.sectorId];
      invariant(sector.leaderParticipantId === null, "SECTOR_ALREADY_CLAIMED", "Este setor já possui líder.");
      assertParticipantCapacity(state, command.actor.sectorId);
      invariant(!state.participants[command.participantId], "PARTICIPANT_EXISTS", "Identificador de participante já utilizado.");
      invariant(command.name.trim().length > 0, "EMPTY_NAME", "O nome do Líder não pode ficar vazio.");
      state.participants[command.participantId] = { id: command.participantId, name: command.name.trim(), sectorId: command.actor.sectorId, joinedAtMs: command.nowMs, active: true };
      sector.leaderParticipantId = command.participantId;
      sector.leaderDeviceId = command.actor.deviceId;
      sector.participantIds.push(command.participantId);
      sector.connected = true;
      appendEvent(state, "LEADER_REGISTERED", command.nowMs, command.actor, { sectorId: command.actor.sectorId, participantId: command.participantId });
      break;
    }
    case "ADD_PARTICIPANT": {
      assertLeader(state, command.actor);
      assertParticipantCapacity(state, command.actor.sectorId);
      invariant(!state.participants[command.participantId], "PARTICIPANT_EXISTS", "Identificador de participante já utilizado.");
      invariant(command.name.trim().length > 0, "EMPTY_NAME", "O nome do participante não pode ficar vazio.");
      state.participants[command.participantId] = { id: command.participantId, name: command.name.trim(), sectorId: command.actor.sectorId, joinedAtMs: command.nowMs, active: true };
      state.sectors[command.actor.sectorId].participantIds.push(command.participantId);
      appendEvent(state, "PARTICIPANT_ADDED", command.nowMs, command.actor, { participantId: command.participantId });
      break;
    }
    case "TRANSFER_LEADER": {
      assertAdmin(state, command.actor);
      const participant = state.participants[command.participantId];
      invariant(participant?.sectorId === command.sectorId && participant.active, "INVALID_NEW_LEADER", "O novo líder precisa estar ativo no setor.");
      const sector = state.sectors[command.sectorId];
      const previousLeader = sector.leaderParticipantId;
      sector.leaderParticipantId = command.participantId;
      sector.leaderDeviceId = command.newDeviceId;
      sector.connected = true;
      appendEvent(state, "LEADER_TRANSFERRED", command.nowMs, command.actor, { sectorId: command.sectorId, previousLeader, newLeader: command.participantId, reason: command.reason });
      break;
    }
    case "PREPARE_DEVICE_TRANSFER": {
      assertAdmin(state, command.actor);
      const participant = state.participants[command.participantId];
      invariant(participant?.sectorId === command.sectorId && participant.active, "INVALID_NEW_LEADER", "O novo líder precisa estar ativo no setor.");
      const sector = state.sectors[command.sectorId];
      const previousLeader = sector.leaderParticipantId;
      sector.leaderParticipantId = command.participantId;
      sector.leaderDeviceId = null;
      sector.connected = false;
      appendEvent(state, "DEVICE_TRANSFER_PREPARED", command.nowMs, command.actor, { sectorId: command.sectorId, previousLeader, newLeader: command.participantId, reason: command.reason });
      break;
    }
    case "CLAIM_LEADER_DEVICE": {
      const sector = state.sectors[command.actor.sectorId];
      invariant(sector.leaderParticipantId === command.participantId, "TRANSFER_TARGET_MISMATCH", "Este participante não é o destinatário da transferência.");
      invariant(sector.leaderDeviceId === null, "DEVICE_ALREADY_CLAIMED", "A transferência já foi assumida por outro aparelho.");
      const participant = state.participants[command.participantId];
      invariant(participant?.active === true, "INACTIVE_PARTICIPANT", "O participante indicado não está ativo.");
      sector.leaderDeviceId = command.actor.deviceId;
      sector.connected = true;
      appendEvent(state, "LEADER_DEVICE_CLAIMED", command.nowMs, command.actor, { sectorId: command.actor.sectorId, participantId: command.participantId });
      break;
    }
    case "REMOVE_PARTICIPANT": {
      assertAdmin(state, command.actor);
      const participant = state.participants[command.participantId];
      invariant(participant?.active === true, "PARTICIPANT_NOT_ACTIVE", "Participante não encontrado ou já removido.");
      const sector = state.sectors[participant.sectorId];
      participant.active = false;
      sector.participantIds = sector.participantIds.filter((id) => id !== participant.id);
      const wasLeader = sector.leaderParticipantId === participant.id;
      if (wasLeader) {
        const successorId = sector.participantIds.find((id) => state.participants[id]?.active) ?? null;
        sector.leaderParticipantId = successorId;
        sector.leaderDeviceId = null;
        sector.connected = false;
      }
      appendEvent(state, "PARTICIPANT_REMOVED", command.nowMs, command.actor, { participantId: participant.id, sectorId: participant.sectorId, wasLeader, successorId: wasLeader ? sector.leaderParticipantId : null, reason: command.reason });
      break;
    }
    case "RESET_SECTOR": {
      assertAdmin(state, command.actor);
      const sector = state.sectors[command.sectorId];
      const removedParticipantIds = [...sector.participantIds];
      removedParticipantIds.forEach((participantId) => {
        if (state.participants[participantId]) state.participants[participantId].active = false;
      });
      sector.leaderParticipantId = null;
      sector.leaderDeviceId = null;
      sector.participantIds = [];
      sector.connected = false;
      sector.integrity = 100;
      sector.missionId = null;
      sector.diagnosticComplete = false;
      sector.radarRestored = false;
      delete state.votes[command.sectorId];
      appendEvent(state, "SECTOR_RESET", command.nowMs, command.actor, { sectorId: command.sectorId, removedParticipantIds, reason: command.reason });
      break;
    }
    case "SKIP_MISSION": {
      assertAdmin(state, command.actor);
      const round = missionRound(state.phase);
      invariant(round !== null, "MISSION_SKIP_UNAVAILABLE", "Não há questão regular ativa nesta etapa.");
      invariant(!command.missionId.startsWith("EVENT:"), "NARRATIVE_MISSION_REQUIRED", "Eventos narrativos não podem ser substituídos por este comando.");
      invariant(command.missionId.trim().length > 0, "INVALID_MISSION", "A questão atual não foi identificada.");
      invariant(command.reason.trim().length > 0, "EMPTY_REASON", "Informe o motivo da substituição.");
      invariant(state.sectors[command.sectorId].participantIds.some((id) => state.participants[id]?.active), "SECTOR_WITHOUT_CREW", "O setor não possui tripulação ativa.");
      invariant(resolvedSectorMissionIds(state, command.sectorId, round).length < 4, "ROUND_ALREADY_RESOLVED", "As quatro questões deste setor já foram encerradas.");
      invariant(!resolvedSectorMissionIds(state, command.sectorId, round).includes(command.missionId), "MISSION_ALREADY_RESOLVED", "Esta questão já foi encerrada.");
      appendEvent(state, "MISSION_SKIPPED", command.nowMs, command.actor, {
        sectorId: command.sectorId,
        missionId: command.missionId,
        round,
        reason: command.reason.trim(),
      });
      const progress = sectorProgress(state, command.sectorId);
      if (state.phase === "DIAGNOSTIC" && progress && progress.resolved >= progress.total) {
        completeDiagnostic(state, command.sectorId, command.nowMs, command.actor, "skip");
      }
      break;
    }
    case "ENTER_PHASE": {
      assertAdmin(state, command.actor);
      assertNotOpening(state, "A abertura termina sozinha ou pelo comando “Pular abertura”, que fica registrado no log.");
      transition(state, command.phase);
      if (command.phase === "OPENING") {
        // Mantido para compatibilidade com ensaios antigos e sessões já persistidas.
        state.clock = startClock(OPENING_DURATION_MS, command.nowMs);
        state.openingTimelineMs = null;
        appendEvent(state, "PHASE_ENTERED", command.nowMs, command.actor, { phase: "OPENING", durationMs: OPENING_DURATION_MS, mode: "automatic" });
        break;
      }
      if (command.phase === "FINISHED") {
        // Relógio final: `finished`, com o tempo restante congelado. Uma pausa aberta é encerrada.
        state.clock = finishClock(state.clock, command.nowMs);
        state.pause = null;
      } else if (command.durationMs !== undefined) {
        state.clock = startClock(command.durationMs, command.nowMs);
      }
      appendEvent(state, "PHASE_ENTERED", command.nowMs, command.actor, { phase: command.phase, durationMs: command.phase === "FINISHED" ? null : command.durationMs ?? null });
      break;
    }
    case "START_DIRECTED_OPENING": {
      assertAdmin(state, command.actor);
      assertNotOpening(state, "O prólogo dirigido já está em andamento.");
      invariant(activeParticipantCount(state) > 0, "OPENING_WITHOUT_CREW", "Credencie ao menos um astronauta antes de iniciar o prólogo da missão.");
      transition(state, "OPENING");
      state.clock = createIdleClock();
      state.openingTimelineMs = 0;
      appendEvent(state, "PHASE_ENTERED", command.nowMs, command.actor, { phase: "OPENING", durationMs: null, mode: "directed" });
      break;
    }
    case "PAUSE_GLOBAL": {
      assertAdmin(state, command.actor);
      state.clock = pauseClock(state.clock, command.nowMs);
      state.pause = { reason: command.reason, pausedAtMs: command.nowMs, pausedBy: command.actor.uid };
      appendEvent(state, "GLOBAL_PAUSED", command.nowMs, command.actor, { reason: command.reason, remainingMs: state.clock.remainingMs });
      break;
    }
    case "RESUME_GLOBAL": {
      assertAdmin(state, command.actor);
      const addTimeMs = command.addTimeMs ?? 0;
      if (addTimeMs !== 0) assertNotOpening(state, "A abertura tem duração fixa: retome sem acréscimo de tempo.");
      state.clock = resumeClock(state.clock, command.nowMs, addTimeMs);
      state.pause = null;
      appendEvent(state, "GLOBAL_RESUMED", command.nowMs, command.actor, { addTimeMs });
      break;
    }
    case "ADJUST_TIME": {
      assertAdmin(state, command.actor);
      assertNotOpening(state, "A abertura tem duração fixa de 90 segundos.");
      state.clock = adjustClock(state.clock, command.deltaMs, command.nowMs);
      appendEvent(state, "TIME_ADJUSTED", command.nowMs, command.actor, { deltaMs: command.deltaMs, reason: command.reason });
      break;
    }
    case "ADJUST_RESOURCE": {
      assertAdmin(state, command.actor);
      adjustResource(state, command.resource, command.delta);
      appendEvent(state, "RESOURCE_ADJUSTED", command.nowMs, command.actor, { resource: command.resource, delta: command.delta, value: state.resources[command.resource], reason: command.reason });
      break;
    }
    case "SUBMIT_RESPONSE": {
      assertInteractive(state);
      assertNotOpening(state, "As missões são liberadas quando a abertura terminar.");
      assertLeader(state, command.actor);
      const participant = state.participants[command.participantId];
      invariant(participant?.sectorId === command.actor.sectorId && participant.active, "INVALID_RESPONDER", "O participante precisa estar ativo no setor.");
      const firstNarrativeCompletion = command.correct && command.missionId.startsWith("EVENT:") && !hasCorrectMission(current, command.missionId);
      const integrityDelta = command.correct ? 3 : command.attemptNumber <= 1 ? -3 : -5;
      const clockActive = state.clock.status === "running" || state.clock.status === "paused";
      const timeDeltaMs = command.correct || !clockActive ? 0 : command.attemptNumber <= 1 ? -15_000 : -30_000;
      const sector = state.sectors[command.actor.sectorId];
      sector.integrity = clampIntegrity(sector.integrity + integrityDelta);
      const affectedResource = applyResponseResourceEffect(state, command.actor.sectorId, integrityDelta);
      if (timeDeltaMs !== 0) state.clock = adjustClock(state.clock, timeDeltaMs, command.nowMs);
      state.processedAttemptIds[command.attemptId] = true;
      state.responses[command.attemptId] = {
        attemptId: command.attemptId,
        missionId: command.missionId,
        phase: state.phase,
        sectorId: command.actor.sectorId,
        participantId: command.participantId,
        answer: command.answer,
        correct: command.correct,
        attemptNumber: command.attemptNumber,
        submittedAtMs: command.nowMs,
        integrityDelta,
        timeDeltaMs,
      };
      appendEvent(state, "RESPONSE_SUBMITTED", command.nowMs, command.actor, { attemptId: command.attemptId, missionId: command.missionId, correct: command.correct, integrityDelta, timeDeltaMs, affectedResource, resourceValue: state.resources[affectedResource] });
      if (command.correct && command.missionId === "EVENT:COMMS-RADAR") {
        state.sectors.communications.radarRestored = true;
        appendEvent(state, "RADAR_CHANGED", command.nowMs, command.actor, { restored: true, via: command.missionId });
      }
      if (command.correct && command.missionId.startsWith("EVENT:")) {
        appendEvent(state, "NARRATIVE_MISSION_COMPLETED", command.nowMs, command.actor, { sectorId: command.actor.sectorId, missionId: command.missionId });
      }
      if (firstNarrativeCompletion && command.missionId === "EVENT:ENERGY-SHIELD") {
        adjustResource(state, "shield", 25);
        if (state.clock.status === "running" || state.clock.status === "paused") state.clock = adjustClock(state.clock, 120_000, command.nowMs);
        appendEvent(state, "PHI_TECHNOLOGY_INTEGRATED", command.nowMs, command.actor, { sectorId: command.actor.sectorId, timeDeltaMs: 120_000, shieldDelta: 25, shield: state.resources.shield });
      }
      const progress = sectorProgress(state, command.actor.sectorId);
      if (state.phase === "DIAGNOSTIC" && progress && progress.resolved >= progress.total) {
        completeDiagnostic(state, command.actor.sectorId, command.nowMs, command.actor, "answers");
      }
      break;
    }
    case "MARK_DIAGNOSTIC_COMPLETE": {
      assertPrivileged(state, command.actor);
      completeDiagnostic(state, command.sectorId, command.nowMs, command.actor, "manual");
      break;
    }
    case "SET_RADAR_RESTORED": {
      assertPrivileged(state, command.actor);
      state.sectors.communications.radarRestored = command.restored;
      appendEvent(state, "RADAR_CHANGED", command.nowMs, command.actor, { restored: command.restored });
      break;
    }
    case "EVALUATE_CONTACT": {
      assertPrivileged(state, command.actor);
      if (shouldArmContact(state, command.nowMs)) {
        transition(state, "CONTACT_ARMED");
        state.clock = createIdleClock();
        state.contactArmed = true;
        appendEvent(state, "CONTACT_ARMED", command.nowMs, command.actor, { investigationElapsedMs: command.investigationElapsedMs });
      }
      break;
    }
    case "ARM_CONTACT": {
      assertAdmin(state, command.actor);
      invariant(state.phase === "DIAGNOSTIC", "INVALID_CONTACT_PHASE", "A detecção só pode ser armada durante o diagnóstico.");
      transition(state, "CONTACT_ARMED");
      state.clock = createIdleClock();
      state.contactArmed = true;
      appendEvent(state, "CONTACT_ARMED", command.nowMs, command.actor, { forced: true, investigationElapsedMs: null });
      break;
    }
    case "TRIGGER_CONTACT": {
      assertAdmin(state, command.actor);
      invariant(state.contactArmed || command.force, "CONTACT_NOT_ARMED", "O contato ainda não está armado.");
      if (state.phase === "DIAGNOSTIC" && command.force) state.contactArmed = true;
      transition(state, "PHI_CONTACT");
      // O primeiro contato é dirigido pelo mediador, sem contagem regressiva.
      state.clock = createIdleClock();
      appendEvent(state, "CONTACT_TRIGGERED", command.nowMs, command.actor, { forced: command.force ?? false, durationMs: command.durationMs ?? null });
      break;
    }
    case "CAST_VOTE": {
      assertInteractive(state);
      assertLeader(state, command.actor);
      invariant(state.phase === "VOTING", "VOTING_CLOSED", "A votação não está aberta.");
      state.votes[command.actor.sectorId] = command.decision;
      appendEvent(state, "VOTE_CAST", command.nowMs, command.actor, { sectorId: command.actor.sectorId, round: state.voteRound });
      break;
    }
    case "RESOLVE_VOTE": {
      assertAdmin(state, command.actor);
      invariant(state.phase === "VOTING", "VOTING_CLOSED", "A votação não está aberta.");
      invariant(Object.keys(state.votes).length === 4, "MISSING_VOTES", "Os quatro setores precisam votar.");
      const tally = getVoteTally(state);
      if (tally.WELCOME === tally.DENY) {
        if (state.voteRound === 1) {
          transition(state, "HIPATIA");
        } else {
          invariant(state.hipatiaSolved === true, "HIPATIA_REQUIRED", "O empate final exige Hipátia concluído.");
          transition(state, "PHI_WELCOMED");
          applyBranchEffects(state, "phi_welcomed", command.nowMs);
        }
      } else if (tally.WELCOME > tally.DENY) {
        transition(state, "PHI_WELCOMED");
        applyBranchEffects(state, "phi_welcomed", command.nowMs);
      } else {
        transition(state, "PHI_DENIED");
        applyBranchEffects(state, "phi_denied", command.nowMs);
      }
      appendEvent(state, "VOTE_RESOLVED", command.nowMs, command.actor, { round: state.voteRound, tally, phase: state.phase });
      break;
    }
    case "COMPLETE_HIPATIA": {
      assertAdmin(state, command.actor);
      invariant(state.phase === "HIPATIA", "HIPATIA_NOT_ACTIVE", "O Protocolo Hipátia não está ativo.");
      state.hipatiaSolved = command.solved;
      state.votes = {};
      if (command.solved) {
        transition(state, "VOTING");
        state.voteRound = 2;
      } else {
        transition(state, "PHI_DENIED");
        applyBranchEffects(state, "phi_denied", command.nowMs);
      }
      appendEvent(state, "HIPATIA_COMPLETED", command.nowMs, command.actor, { solved: command.solved, nextPhase: state.phase });
      break;
    }
    case "COMPLETE_OPENING": {
      appendEvent(state, "OPENING_COMPLETED", command.nowMs, command.actor, { runId: command.runId });
      enterDiagnosticFromOpening(state, command.diagnosticDurationMs, command.nowMs, command.actor, "completed");
      break;
    }
    case "SET_OPENING_SCENE": {
      invariant(state.openingTimelineMs !== null && state.openingTimelineMs !== undefined, "OPENING_NOT_DIRECTED", "Esta execução do prólogo não está no modo dirigido.");
      invariant(Number.isInteger(command.elapsedMs) && command.elapsedMs >= 0 && command.elapsedMs < OPENING_DURATION_MS, "INVALID_OPENING_SCENE", "O acontecimento selecionado não pertence ao prólogo.");
      const fromElapsedMs = openingElapsedMs(current, command.nowMs) ?? state.openingTimelineMs;
      const transitionMs = directedOpeningTransitionMs(fromElapsedMs, command.elapsedMs);
      state.clock = createIdleClock();
      state.openingTimelineMs = command.elapsedMs;
      appendEvent(state, "OPENING_SCENE_SELECTED", command.nowMs, command.actor, { runId: command.runId, fromElapsedMs, elapsedMs: command.elapsedMs, transitionMs });
      break;
    }
    case "SKIP_OPENING": {
      assertInteractive(state);
      const atMs = openingElapsedMs(current, command.nowMs) ?? 0;
      appendEvent(state, "OPENING_SKIPPED", command.nowMs, command.actor, { runId: command.runId, atElapsedMs: atMs });
      enterDiagnosticFromOpening(state, command.diagnosticDurationMs, command.nowMs, command.actor, "skipped");
      break;
    }
    case "RESTART_OPENING": {
      assertInteractive(state);
      const atMs = openingElapsedMs(current, command.nowMs) ?? 0;
      if (current.openingTimelineMs !== null && current.openingTimelineMs !== undefined) {
        state.clock = createIdleClock();
        state.openingTimelineMs = 0;
      } else {
        state.clock = startClock(OPENING_DURATION_MS, command.nowMs);
        state.openingTimelineMs = null;
      }
      appendEvent(state, "OPENING_RESTARTED", command.nowMs, command.actor, { previousRunId: command.runId, atElapsedMs: atMs, remainingMs: remainingAt(current.clock, command.nowMs) });
      break;
    }
  }

  return state;
}

