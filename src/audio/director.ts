import { SECTORS } from "../app/config";
import { buildMissionReport, sectorProgress, missionRound, SECTOR_IDS, type AuditEvent, type Phase, type ResourceKey, type SectorId, type SessionState } from "../domain";
import { CUES, type CueId, type LoopId, type OneshotId } from "./cues";
import type { KeyValueStorage } from "./preferences";

/**
 * Diretor sonoro: traduz o estado sincronizado em sons, sem tocar nada.
 *
 * - `CueTracker` decide quais eventos de auditoria são novos. Tudo o que já existia quando a
 *   tela abriu entra como visto, então recarregar a página não repete sons.
 * - A chave de cada evento inclui sessão, id e horário: reiniciar a sessão (ids repetidos)
 *   não confunde eventos antigos com novos.
 * - `deriveLoops` diz quais laços devem tocar e com que nível. É uma função pura do estado.
 */

export interface CueEvent {
  /** Chave única do som: sessão, evento, horário e posição. */
  key: string;
  cueId: OneshotId;
  caption: string | null;
  delayMs: number;
  eventType: string;
  atMs: number;
}

/** Ação de controle que não é um som comum. */
export type ControlEvent =
  | { kind: "pause"; key: string; caption: string }
  | { kind: "resume"; key: string; caption: string }
  | { kind: "phi-transmission"; key: string };

export interface TrackResult {
  cues: CueEvent[];
  controls: ControlEvent[];
}

const RESOURCE_LABELS: Record<ResourceKey, string> = {
  oxygen: "oxigênio",
  energy: "energia",
  biohabitat: "biohabitat",
  hull: "integridade do casco",
  contamination: "contaminação",
  shield: "escudo",
};

export function eventKey(state: SessionState, event: AuditEvent): string {
  return `${state.id}:${event.id}:${event.atMs}`;
}

interface CueSpec {
  cueId: OneshotId;
  caption?: string | null;
  delayMs?: number;
}

function sectorOf(event: AuditEvent): SectorId | null {
  const fromPayload = event.payload.sectorId;
  if (typeof fromPayload === "string" && (SECTOR_IDS as readonly string[]).includes(fromPayload)) return fromPayload as SectorId;
  return event.actor.kind === "team" ? event.actor.sectorId : null;
}

function sectorName(sectorId: SectorId | null): string {
  return sectorId ? SECTORS[sectorId].name : "setor";
}

/** Verdadeiro se este acerto foi o último que faltava para o setor fechar a rodada. */
function completesSector(state: SessionState, event: AuditEvent, sectorId: SectorId): boolean {
  if (event.payload.correct !== true) return false;
  const progress = sectorProgress(state, sectorId);
  if (!progress || progress.total === 0 || progress.resolved < progress.total) return false;
  const round = missionRound(state.phase);
  const laterCorrect = state.events.some((other) =>
    other.type === "RESPONSE_SUBMITTED" && other.atMs > event.atMs && other.payload.correct === true && sectorOf(other) === sectorId && round !== null,
  );
  return !laterCorrect;
}

function shieldCaption(value: unknown): string {
  return typeof value === "number" ? `[Escudo Helios carregando · ${value}%]` : CUES.shield_charge.caption!;
}

function phaseEntryCues(phase: Phase, state: SessionState, payload: Record<string, unknown> = {}): CueSpec[] {
  switch (phase) {
    // A onda precursora pertence à abertura (openingAudio.ts), presa ao relógio da sessão.
    case "OPENING":
      return [];
    case "DIAGNOSTIC":
      // Ao fim natural da abertura a contagem já foi anunciada; ao pular, o cronômetro começa aqui.
      // A onda nunca se repete na entrada do diagnóstico.
      return payload.via === "opening_completed" ? [] : [{ cueId: "clock_start", caption: "[Cronômetro da Missão 1 iniciado]" }];
    case "VOTING":
      return [{ cueId: "vote_open" }];
    case "STABILIZATION":
      return [{ cueId: "storm_approach" }, { cueId: "clock_start", delayMs: 6200 }];
    case "INTEGRATION":
      return [{ cueId: "clock_start" }];
    case "RESULTS": {
      // O domínio só distingue STABLE e CRITICAL. Evacuação e perda da base têm som e legenda
      // prontos, mas esperam uma regra do domínio para serem disparados.
      const report = buildMissionReport(state);
      return [{ cueId: report.finalState === "STABLE" ? "outcome_full" : "outcome_critical" }];
    }
    default:
      return [];
  }
}

/** Sons de um evento de auditoria. `state` é o estado atual (depois do evento). */
export function cuesForEvent(event: AuditEvent, state: SessionState): CueSpec[] {
  const payload = event.payload;
  switch (event.type) {
    case "PHASE_ENTERED":
      return phaseEntryCues(payload.phase as Phase, state, payload);
    case "RESPONSE_SUBMITTED": {
      const sectorId = sectorOf(event);
      const name = sectorName(sectorId);
      if (payload.correct === true) {
        const cues: CueSpec[] = [{ cueId: "answer_correct", caption: `[Resposta validada · ${name}]` }];
        if (sectorId && completesSector(state, event, sectorId)) cues.push({ cueId: "mission_complete", caption: `[Missão concluída · ${name}]`, delayMs: 450 });
        return cues;
      }
      const timeout = typeof payload.attemptId === "string" && payload.attemptId.startsWith("timeout-");
      const cues: CueSpec[] = [{ cueId: "answer_wrong", caption: timeout ? `[Tempo esgotado · ${name}]` : `[Resposta a recalcular · ${name}]` }];
      const resource = payload.affectedResource as ResourceKey | undefined;
      const value = payload.resourceValue;
      if (resource && typeof value === "number" && (resource === "contamination" ? value >= 75 : value <= 25)) {
        cues.push({ cueId: "alarm_short", caption: `[Alarme: ${RESOURCE_LABELS[resource]} em ${value}%]`, delayMs: 500 });
      }
      return cues;
    }
    case "RADAR_CHANGED":
      return payload.restored === true ? [{ cueId: "radar_online" }] : [];
    case "DIAGNOSTICS_ALL_COMPLETED":
      return [{ cueId: "pause_chime", caption: "[Todos os setores concluíram a primeira rodada]" }];
    case "CONTACT_ARMED":
      return [
        { cueId: "alarm_short", caption: "[Alerta prioritário · objeto não identificado no radar]" },
        { cueId: "epsilon_detect", caption: "[Comunicação e Navegação assumiu a identificação]", delayMs: 650 },
      ];
    case "CONTACT_TRIGGERED":
      return [
        { cueId: "alarm_short", caption: "[Canal externo prioritário aberto]" },
        { cueId: "phi_open", caption: "[Transmissão da nave Épsilon-21]", delayMs: 550 },
        { cueId: "phi_translation", delayMs: 950 },
      ];
    case "VOTE_CAST":
      return [{ cueId: "vote_click", caption: `[Voto registrado · ${sectorName(sectorOf(event))}]` }];
    case "VOTE_RESOLVED": {
      const next = payload.phase as Phase;
      const cues: CueSpec[] = [{ cueId: "vote_close" }];
      if (next === "HIPATIA") cues.push({ cueId: "hipatia_tie", delayMs: 800 });
      if (next === "PHI_WELCOMED") cues.push(...welcomedCues(state, 800));
      if (next === "PHI_DENIED") cues.push(...deniedCues(800));
      return cues;
    }
    case "HIPATIA_COMPLETED":
      return payload.solved === true ? [{ cueId: "vote_open", caption: "[Segunda votação aberta]" }] : deniedCues(0);
    case "RESOURCE_ADJUSTED": {
      const resource = payload.resource as ResourceKey;
      const delta = Number(payload.delta);
      if (resource === "shield" && delta > 0) return [{ cueId: "shield_charge", caption: shieldCaption(payload.value) }];
      if (resource === "contamination" && delta > 0) return [{ cueId: "alarm_short", caption: `[Alarme: contaminação em ${payload.value}%]` }];
      if (resource === "hull" && delta < 0) return [{ cueId: "impact_external", caption: `[Impacto externo · casco em ${payload.value}%]` }];
      return [];
    }
    case "PHI_TECHNOLOGY_INTEGRATED":
      return [
        { cueId: "mission_complete", caption: "[Tecnologia de Phi integrada pelo Setor de Energia]" },
        { cueId: "shield_charge", caption: "[+120 segundos · Escudo Helios +25]", delayMs: 650 },
      ];
    default:
      return [];
  }
}

function welcomedCues(state: SessionState, startMs: number): CueSpec[] {
  return [
    { cueId: "quarantine_seal", delayMs: startMs },
    { cueId: "alarm_short", caption: `[Alerta biológico · contaminação em ${state.resources.contamination}%]`, delayMs: startMs + 1800 },
  ];
}

function deniedCues(startMs: number): CueSpec[] {
  return [
    { cueId: "refusal", delayMs: startMs },
    { cueId: "impact_external", delayMs: startMs + 2600 },
  ];
}

function controlsForEvent(event: AuditEvent, key: string): ControlEvent[] {
  if (event.type === "GLOBAL_PAUSED") return [{ kind: "pause", key, caption: CUES.pause_chime.caption! }];
  if (event.type === "GLOBAL_RESUMED") return [{ kind: "resume", key, caption: "[Missão retomada]" }];
  if (event.type === "CONTACT_TRIGGERED") return [{ kind: "phi-transmission", key }];
  return [];
}

export interface TrackerOptions {
  nowMs: number;
  /** Eventos mais antigos que isso são considerados vistos (evita tocar estado atrasado). */
  windowMs?: number;
  storage?: KeyValueStorage | null;
}

const MAX_REMEMBERED = 400;

export class CueTracker {
  private readonly seen = new Set<string>();
  private readonly windowMs: number;
  private readonly storage: KeyValueStorage | null;
  private storageKey: string;

  constructor(initial: SessionState, options: TrackerOptions) {
    this.windowMs = options.windowMs ?? 20_000;
    this.storage = options.storage ?? null;
    this.storageKey = `hv:audio:seen:${initial.id}`;
    this.restore();
    // Linha de base: o que já aconteceu quando a tela abriu nunca toca.
    initial.events.forEach((event) => this.seen.add(eventKey(initial, event)));
    this.persist();
  }

  private restore(): void {
    if (!this.storage) return;
    try {
      const stored = JSON.parse(this.storage.getItem(this.storageKey) || "[]");
      if (Array.isArray(stored)) stored.forEach((key) => typeof key === "string" && this.seen.add(key));
    } catch {
      // Lista corrompida: a linha de base e a janela de tempo bastam.
    }
  }

  private persist(): void {
    if (!this.storage) return;
    try {
      this.storage.setItem(this.storageKey, JSON.stringify([...this.seen].slice(-MAX_REMEMBERED)));
    } catch {
      // Sem armazenamento: a deduplicação vale enquanto a tela estiver aberta.
    }
  }

  hasSeen(key: string): boolean {
    return this.seen.has(key);
  }

  /** Novos sons e controles desde a última chamada. Cada evento sai uma única vez. */
  track(state: SessionState, nowMs: number): TrackResult {
    const result: TrackResult = { cues: [], controls: [] };
    let changed = false;
    for (const event of state.events) {
      const key = eventKey(state, event);
      if (this.seen.has(key)) continue;
      this.seen.add(key);
      changed = true;
      if (event.atMs < nowMs - this.windowMs) continue;
      result.controls.push(...controlsForEvent(event, key));
      cuesForEvent(event, state).forEach((spec, index) => {
        const cue = CUES[spec.cueId];
        result.cues.push({
          key: `${key}:${index}`,
          cueId: spec.cueId,
          caption: spec.caption === undefined ? cue.caption : spec.caption,
          delayMs: spec.delayMs ?? 0,
          eventType: event.type,
          atMs: event.atMs,
        });
      });
    }
    if (changed) this.persist();
    return result;
  }
}

const MISSION_AMBIENT_PHASES: Phase[] = ["DIAGNOSTIC", "CONTACT_ARMED", "PHI_CONTACT", "VOTING", "HIPATIA", "PHI_WELCOMED", "PHI_DENIED", "STABILIZATION", "INTEGRATION", "FORMALIZATION", "APPRECIATION"];

const STORM_LEVEL: Partial<Record<Phase, number>> = {
  DIAGNOSTIC: 0.25,
  CONTACT_ARMED: 0.3,
  PHI_CONTACT: 0.3,
  VOTING: 0.3,
  HIPATIA: 0.35,
  PHI_WELCOMED: 0.45,
  PHI_DENIED: 0.5,
  STABILIZATION: 0.65,
  INTEGRATION: 0.55,
  FORMALIZATION: 0.3,
  APPRECIATION: 0.2,
};

const SECTOR_LOOPS: Record<SectorId, LoopId> = {
  life_support: "loop_life_support",
  energy: "loop_energy",
  biohabitat: "loop_biohabitat",
  communications: "loop_comms",
};

/**
 * Laços desejados para o estado e o setor em foco na TV.
 * Pausa e FINISHED não têm laço nenhum.
 */
export function deriveLoops(state: SessionState, focus: SectorId | null = null): Partial<Record<LoopId, number>> {
  if (state.phase === "FINISHED" || state.clock.status === "paused") return {};
  if (state.phase === "SETUP" || state.phase === "WARMUP") return { loop_base: 1 };
  if (state.phase === "RESULTS") return { loop_base: 0.5 };
  if (!MISSION_AMBIENT_PHASES.includes(state.phase)) return {};

  const loops: Partial<Record<LoopId, number>> = { loop_base: 0.55 };
  for (const sectorId of SECTOR_IDS) {
    const occupied = state.sectors[sectorId].participantIds.some((id) => state.participants[id]?.active);
    if (!occupied && focus !== sectorId) continue;
    loops[SECTOR_LOOPS[sectorId]] = focus === null ? 0.3 : focus === sectorId ? 0.85 : 0.15;
  }
  const storm = STORM_LEVEL[state.phase];
  if (storm) loops.loop_storm = storm;
  if (state.sectors.communications.radarRestored && (state.phase === "DIAGNOSTIC" || state.phase === "CONTACT_ARMED")) loops.loop_radar = 0.6;
  if (state.branch === "phi_welcomed") loops.loop_contamination = Math.max(0.2, Math.min(0.8, state.resources.contamination / 100 + 0.2));
  if (state.branch !== null && state.resources.shield >= 25) loops.loop_shield = Math.min(0.7, state.resources.shield / 100);
  return loops;
}
