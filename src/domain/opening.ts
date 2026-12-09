import { remainingAt } from "./clock";
import type { AuditEvent, SessionState } from "./types";

/**
 * Abertura canônica (fase OPENING): 90 s dentro dos 12 min da Rodada 1.
 *
 * A fonte de verdade é o relógio da sessão: o instante da abertura é a duração menos o tempo
 * restante. Pausa congela o relógio e, portanto, a cena; recarregar ou reconectar lê o mesmo
 * relógio persistido. Não existe cronômetro paralelo em estado local.
 */
export const OPENING_DURATION_MS = 90_000;

/**
 * Dano funcional deixado pela onda precursora quando a Missão 1 começa.
 *
 * Quinze pontos tornam a falha visível no domínio sem inviabilizar a recuperação:
 * um setor de Energia com cinco participantes consegue restaurá-los com cinco
 * respostas corretas (+3 cada), enquanto erros continuam tendo peso real.
 */
export const OPENING_ENERGY_DAMAGE = 15;

/**
 * No prólogo dirigido, o mediador decide quando a história avança, mas cada avanço precisa
 * reproduzir o trecho audiovisual entre os dois acontecimentos. A linha do tempo narrativa é
 * comprimida para uma transição curta: longa o bastante para mostrar onda, apagão e corrida,
 * sem retirar do mediador o tempo de leitura entre as cenas.
 */
export function directedOpeningTransitionMs(fromMs: number, toMs: number): number {
  if (!Number.isFinite(fromMs) || !Number.isFinite(toMs) || toMs <= fromMs) return 0;
  return Math.round(Math.min(6_000, Math.max(1_000, (toMs - fromMs) * 0.35)));
}

export interface DirectedOpeningTransition {
  fromMs: number;
  toMs: number;
  startedAtMs: number;
  durationMs: number;
  progress: number;
  active: boolean;
}

export interface OpeningRun {
  /** Id do evento que iniciou esta execução (entrada na fase ou reinício). */
  runId: string;
  startedAtMs: number;
  restarts: number;
}

function startsRun(event: AuditEvent): boolean {
  return (event.type === "PHASE_ENTERED" && event.payload.phase === "OPENING") || event.type === "OPENING_RESTARTED";
}

/** Execução atual da abertura, derivada do log auditável. `null` fora de OPENING. */
export function openingRun(state: SessionState): OpeningRun | null {
  if (state.phase !== "OPENING") return null;
  let restarts = 0;
  let last: AuditEvent | null = null;
  for (const event of state.events) {
    if (!startsRun(event)) continue;
    if (event.type === "OPENING_RESTARTED") restarts += 1;
    last = event;
  }
  return last ? { runId: last.id, startedAtMs: last.atMs, restarts } : null;
}

/** Última transição manual da execução atual, derivada do log sincronizado. */
export function directedOpeningTransition(state: SessionState, nowMs: number): DirectedOpeningTransition | null {
  if (state.phase !== "OPENING" || state.openingTimelineMs === null || state.openingTimelineMs === undefined) return null;
  const run = openingRun(state);
  if (!run) return null;
  const event = [...state.events].reverse().find((item) => item.type === "OPENING_SCENE_SELECTED" && item.payload.runId === run.runId);
  if (!event) return null;
  const fromMs = Number(event.payload.fromElapsedMs);
  const toMs = Number(event.payload.elapsedMs);
  const durationMs = Number(event.payload.transitionMs);
  if (![fromMs, toMs, durationMs].every(Number.isFinite) || durationMs <= 0 || toMs <= fromMs || toMs !== state.openingTimelineMs) return null;
  const progress = Math.max(0, Math.min(1, (nowMs - event.atMs) / durationMs));
  return { fromMs, toMs, startedAtMs: event.atMs, durationMs, progress, active: progress < 1 };
}

/** Instante da abertura em ms (0 a 90 000), congelado durante a pausa. `null` fora de OPENING. */
export function openingElapsedMs(state: SessionState, nowMs: number): number | null {
  if (state.phase !== "OPENING") return null;
  if (state.openingTimelineMs !== null && state.openingTimelineMs !== undefined) {
    const transition = directedOpeningTransition(state, nowMs);
    if (transition) return transition.fromMs + (transition.toMs - transition.fromMs) * transition.progress;
    return Math.max(0, Math.min(OPENING_DURATION_MS, state.openingTimelineMs));
  }
  if (state.clock.status === "idle") return 0;
  return Math.max(0, Math.min(OPENING_DURATION_MS, OPENING_DURATION_MS - remainingAt(state.clock, nowMs)));
}

/** Verdadeiro quando a abertura chegou ao fim e pode passar ao diagnóstico. */
export function openingFinished(state: SessionState, nowMs: number): boolean {
  return state.phase === "OPENING"
    && (state.openingTimelineMs === null || state.openingTimelineMs === undefined)
    && state.clock.status === "running"
    && remainingAt(state.clock, nowMs) === 0;
}
