import { getRemainingMs, type ClockStatus, type SessionState } from "../domain";

export function formatDuration(milliseconds: number): string {
  const totalSeconds = Math.max(0, Math.ceil(milliseconds / 1000));
  const minutes = Math.floor(totalSeconds / 60);
  const seconds = totalSeconds % 60;
  return `${String(minutes).padStart(2, "0")}:${String(seconds).padStart(2, "0")}`;
}

const STATUS_LABELS: Record<ClockStatus, string> = {
  idle: "Aguardando",
  running: "Em andamento",
  paused: "Pausado",
  finished: "Tempo esgotado",
};

export interface ClockDisplay {
  /** Texto principal: tempo restante, "--:--" ou "MISSÃO ENCERRADA". */
  value: string;
  /** Rótulo do estado, em português; nunca o identificador interno. */
  statusLabel: string;
  status: ClockStatus;
  ariaLabel: string;
  /** Verdadeiro quando a tela precisa se atualizar com o passar do tempo. */
  ticking: boolean;
}

/** O que o cronômetro deve mostrar. Em FINISHED, o relógio é substituído pelo encerramento. */
export function clockDisplay(state: SessionState, nowMs: number): ClockDisplay {
  if (state.phase === "FINISHED") {
    return { value: "MISSÃO ENCERRADA", statusLabel: "Encerrada", status: "finished", ariaLabel: "Missão encerrada. Relógio parado.", ticking: false };
  }
  const remaining = getRemainingMs(state, nowMs);
  const value = state.clock.status === "idle" ? "--:--" : formatDuration(remaining);
  return {
    value,
    statusLabel: STATUS_LABELS[state.clock.status],
    status: state.clock.status,
    ariaLabel: state.clock.status === "idle" ? "Cronômetro aguardando início." : `Tempo restante: ${value}. ${STATUS_LABELS[state.clock.status]}.`,
    ticking: state.clock.status === "running",
  };
}
