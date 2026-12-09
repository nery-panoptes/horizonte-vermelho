import { invariant } from "./errors";
import type { ClockState } from "./types";

export function createIdleClock(): ClockState {
  return { status: "idle", durationMs: 0, remainingMs: 0, startedAtMs: null, adjustmentsMs: 0 };
}

export function startClock(durationMs: number, nowMs: number): ClockState {
  invariant(durationMs >= 0, "INVALID_DURATION", "A duração não pode ser negativa.");
  return { status: durationMs === 0 ? "idle" : "running", durationMs, remainingMs: durationMs, startedAtMs: durationMs === 0 ? null : nowMs, adjustmentsMs: 0 };
}

export function remainingAt(clock: ClockState, nowMs: number): number {
  if (clock.status !== "running" || clock.startedAtMs === null) return Math.max(0, clock.remainingMs);
  return Math.max(0, clock.remainingMs - Math.max(0, nowMs - clock.startedAtMs));
}

export function pauseClock(clock: ClockState, nowMs: number): ClockState {
  invariant(clock.status === "running", "CLOCK_NOT_RUNNING", "O cronômetro não está em execução.");
  return { ...clock, status: "paused", remainingMs: remainingAt(clock, nowMs), startedAtMs: null };
}

export function resumeClock(clock: ClockState, nowMs: number, addTimeMs = 0): ClockState {
  invariant(clock.status === "paused", "CLOCK_NOT_PAUSED", "O cronômetro não está pausado.");
  const remainingMs = Math.max(0, clock.remainingMs + addTimeMs);
  return {
    ...clock,
    status: remainingMs === 0 ? "finished" : "running",
    remainingMs,
    startedAtMs: remainingMs === 0 ? null : nowMs,
    adjustmentsMs: clock.adjustmentsMs + addTimeMs,
  };
}

export function adjustClock(clock: ClockState, deltaMs: number, nowMs: number): ClockState {
  invariant(clock.status === "running" || clock.status === "paused", "CLOCK_NOT_ACTIVE", "O cronômetro não está ativo.");
  const current = remainingAt(clock, nowMs);
  const remainingMs = Math.max(0, current + deltaMs);
  return {
    ...clock,
    status: remainingMs === 0 ? "finished" : clock.status,
    remainingMs,
    startedAtMs: clock.status === "running" && remainingMs > 0 ? nowMs : null,
    adjustmentsMs: clock.adjustmentsMs + deltaMs,
  };
}


/** Para o relógio definitivamente: congela o tempo restante e não volta a contar. */
export function finishClock(clock: ClockState, nowMs: number): ClockState {
  return { ...clock, status: "finished", remainingMs: remainingAt(clock, nowMs), startedAtMs: null };
}
