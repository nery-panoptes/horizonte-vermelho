export const SECTOR_IDS = ["life_support", "energy", "biohabitat", "communications"] as const;

export type SectorId = (typeof SECTOR_IDS)[number];

export type Phase =
  | "SETUP"
  | "WARMUP"
  | "OPENING"
  | "DIAGNOSTIC"
  | "CONTACT_ARMED"
  | "PHI_CONTACT"
  | "VOTING"
  | "HIPATIA"
  | "PHI_WELCOMED"
  | "PHI_DENIED"
  | "STABILIZATION"
  | "INTEGRATION"
  | "FORMALIZATION"
  | "APPRECIATION"
  | "RESULTS"
  | "FINISHED";

export type Branch = "phi_welcomed" | "phi_denied" | null;
export type VoteDecision = "WELCOME" | "DENY";
/**
 * `finished` é o estado final do relógio: parado, sem `startedAtMs`, com `remainingMs` congelado.
 * Entrar na fase FINISHED sempre leva o relógio a `finished`.
 */
export type ClockStatus = "idle" | "running" | "paused" | "finished";

export interface ClockState {
  status: ClockStatus;
  durationMs: number;
  remainingMs: number;
  startedAtMs: number | null;
  adjustmentsMs: number;
}

export interface AdminActor {
  kind: "admin";
  uid: string;
}

export interface TeamActor {
  kind: "team";
  sectorId: SectorId;
  deviceId: string;
}

export interface SystemActor {
  kind: "system";
}

export type Actor = AdminActor | TeamActor | SystemActor;

export interface Participant {
  id: string;
  name: string;
  sectorId: SectorId;
  joinedAtMs: number;
  active: boolean;
}

export interface SectorState {
  id: SectorId;
  leaderParticipantId: string | null;
  leaderDeviceId: string | null;
  participantIds: string[];
  connected: boolean;
  integrity: number;
  missionId: string | null;
  diagnosticComplete: boolean;
  radarRestored: boolean;
}

export interface ResourceState {
  oxygen: number;
  energy: number;
  biohabitat: number;
  hull: number;
  contamination: number;
  shield: number;
}

export type ResourceKey = keyof ResourceState;

export interface PauseState {
  reason: string;
  pausedAtMs: number;
  pausedBy: string;
}

export interface ResponseRecord {
  attemptId: string;
  missionId: string;
  /** Fase em que a resposta foi enviada; define a rodada de missões a que ela pertence. */
  phase: Phase;
  sectorId: SectorId;
  participantId: string;
  answer: unknown;
  correct: boolean;
  attemptNumber: number;
  submittedAtMs: number;
  integrityDelta: number;
  timeDeltaMs: number;
}

export interface AuditEvent {
  id: string;
  type: string;
  atMs: number;
  actor: Actor;
  payload: Record<string, unknown>;
}

export interface SessionState {
  id: string;
  adminUid: string;
  version: number;
  phase: Phase;
  branch: Branch;
  clock: ClockState;
  /** Instante dirigido da abertura. `null` fora do prólogo ou em sessões antigas automáticas. */
  openingTimelineMs: number | null;
  pause: PauseState | null;
  resources: ResourceState;
  sectors: Record<SectorId, SectorState>;
  participants: Record<string, Participant>;
  responses: Record<string, ResponseRecord>;
  processedAttemptIds: Record<string, true>;
  votes: Partial<Record<SectorId, VoteDecision>>;
  voteRound: 1 | 2;
  hipatiaSolved: boolean | null;
  contactArmed: boolean;
  events: AuditEvent[];
}

export type GameCommand =
  | { type: "REGISTER_LEADER"; actor: TeamActor; participantId: string; name: string; nowMs: number }
  | { type: "ADD_PARTICIPANT"; actor: TeamActor; participantId: string; name: string; nowMs: number }
  | { type: "TRANSFER_LEADER"; actor: AdminActor; sectorId: SectorId; participantId: string; newDeviceId: string; reason: string; nowMs: number }
  | { type: "PREPARE_DEVICE_TRANSFER"; actor: AdminActor; sectorId: SectorId; participantId: string; reason: string; nowMs: number }
  | { type: "CLAIM_LEADER_DEVICE"; actor: TeamActor; participantId: string; nowMs: number }
  | { type: "REMOVE_PARTICIPANT"; actor: AdminActor; participantId: string; reason: string; nowMs: number }
  | { type: "RESET_SECTOR"; actor: AdminActor; sectorId: SectorId; reason: string; nowMs: number }
  | { type: "SKIP_MISSION"; actor: AdminActor; sectorId: SectorId; missionId: string; reason: string; nowMs: number }
  | { type: "ENTER_PHASE"; actor: AdminActor; phase: Phase; durationMs?: number; nowMs: number }
  /** Inicia a abertura no modo dirigido, parada na primeira cena. */
  | { type: "START_DIRECTED_OPENING"; actor: AdminActor; nowMs: number }
  | { type: "PAUSE_GLOBAL"; actor: AdminActor; reason: string; nowMs: number }
  | { type: "RESUME_GLOBAL"; actor: AdminActor; addTimeMs?: number; nowMs: number }
  | { type: "ADJUST_TIME"; actor: AdminActor; deltaMs: number; reason: string; nowMs: number }
  | { type: "ADJUST_RESOURCE"; actor: AdminActor; resource: ResourceKey; delta: number; reason: string; nowMs: number }
  | { type: "SUBMIT_RESPONSE"; actor: TeamActor; attemptId: string; missionId: string; participantId: string; answer: unknown; correct: boolean; attemptNumber: number; nowMs: number }
  | { type: "MARK_DIAGNOSTIC_COMPLETE"; actor: AdminActor | SystemActor; sectorId: SectorId; nowMs: number }
  | { type: "SET_RADAR_RESTORED"; actor: AdminActor | SystemActor; restored: boolean; nowMs: number }
  | { type: "EVALUATE_CONTACT"; actor: AdminActor | SystemActor; investigationElapsedMs: number; nowMs: number }
  | { type: "ARM_CONTACT"; actor: AdminActor; nowMs: number }
  | { type: "TRIGGER_CONTACT"; actor: AdminActor; force?: boolean; durationMs?: number; nowMs: number }
  | { type: "CAST_VOTE"; actor: TeamActor; decision: VoteDecision; nowMs: number }
  | { type: "RESOLVE_VOTE"; actor: AdminActor; nowMs: number }
  | { type: "COMPLETE_HIPATIA"; actor: AdminActor; solved: boolean; nowMs: number }
  /** Fim natural da abertura (relógio zerado). `runId` impede concluir uma abertura já reiniciada. */
  | { type: "COMPLETE_OPENING"; actor: AdminActor | SystemActor; runId: string; diagnosticDurationMs: number; nowMs: number }
  /** Move o prólogo dirigido para um acontecimento específico, sem deixar o tempo correr sozinho. */
  | { type: "SET_OPENING_SCENE"; actor: AdminActor; runId: string; elapsedMs: number; nowMs: number }
  /** Pular a abertura: vai ao início do diagnóstico e fica registrado no log. */
  | { type: "SKIP_OPENING"; actor: AdminActor; runId: string; diagnosticDurationMs: number; nowMs: number }
  /** Reiniciar a abertura do começo: ação administrativa explícita e auditada. */
  | { type: "RESTART_OPENING"; actor: AdminActor; runId: string; nowMs: number };

