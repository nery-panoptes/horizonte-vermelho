import { PHASE_LABELS } from "../../app/config";
import type { Phase, SessionState } from "../../domain";

export interface TimeControls {
  pause: boolean;
  resume: boolean;
  resumeWithExtra: boolean;
  addMinute: boolean;
}

/** Controles temporais disponíveis. Em FINISHED nenhum aparece: o relógio está parado de vez. */
export function availableTimeControls(state: SessionState): TimeControls {
  if (state.phase === "FINISHED") return { pause: false, resume: false, resumeWithExtra: false, addMinute: false };
  const status = state.clock.status;
  // A abertura tem duração fixa: sem acréscimo de tempo (pausa e retomada continuam).
  const fixed = state.phase === "OPENING";
  return {
    pause: status === "running",
    resume: status === "paused",
    resumeWithExtra: status === "paused" && !fixed,
    addMinute: (status === "running" || status === "paused") && !fixed,
  };
}

/** Mensagem após avançar de fase. O encerramento nunca é anunciado como "iniciado". */
export function phaseAdvanceMessage(phase: Phase): string {
  if (phase === "FINISHED") return "Missão encerrada.";
  return `Fase iniciada: ${PHASE_LABELS[phase]}.`;
}

/** Rótulo do botão que avança para a fase seguinte. */
export function phaseAdvanceLabel(phase: Phase): string {
  if (phase === "FINISHED") return "Encerrar missão";
  if (phase === "RESULTS") return "Iniciar impacto final da tempestade";
  if (phase === "WARMUP") return "Encerrar a aula e abrir as orientações";
  if (phase === "OPENING") return "Iniciar o prólogo dirigido da missão";
  if (phase === "VOTING") return "Iniciar votação após a leitura de Phi";
  return `Iniciar ${PHASE_LABELS[phase]}`;
}

/** Em FINISHED a mesa só consulta: nenhum comando altera equipes, recursos ou tempo. */
export function isSessionLocked(state: SessionState): boolean {
  return state.phase === "FINISHED";
}
