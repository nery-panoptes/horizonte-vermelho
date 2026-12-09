import { applyCommand, openingRun, type AdminActor, type SessionState } from "../../src/domain";

/**
 * Caminho canônico do treinamento ao diagnóstico: SETUP → WARMUP → OPENING → DIAGNOSTIC.
 * Os testes que não tratam da abertura passam por ela com “Pular abertura” no mesmo instante,
 * o que preserva os horários e a duração do diagnóstico que cada teste já usava.
 */
export function throughOpening(state: SessionState, admin: AdminActor, diagnosticDurationMs: number, nowMs: number): SessionState {
  const opening = applyCommand(state, { type: "ENTER_PHASE", actor: admin, phase: "OPENING", nowMs });
  return applyCommand(opening, { type: "SKIP_OPENING", actor: admin, runId: openingRun(opening)!.runId, diagnosticDurationMs, nowMs });
}
