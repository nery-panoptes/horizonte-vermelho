import { PHASE_DURATIONS_MS } from "../app/config";
import { diagnosticsCompletedAt, openingFinished, openingRun, shouldArmContact, type GameCommand, type SessionState } from "../domain";

/**
 * Papéis do Modo Estação (contrato 13) e o que cada um pode executar.
 *
 * - `station`: o Mac ligado à TV. Único a processar filas, rodar eventos automáticos, áudio e narrativa.
 * - `control`: o celular do administrador. Só pede; nunca processa nem roda relógio, áudio ou narrativa.
 * - `team` e `display`: terminais de equipe e observador.
 * - `admin`: a rota `/admin` de hoje. No protótipo local é Estação e mesa ao mesmo tempo; no modo
 *   remoto atual é o navegador dono da sessão. Desaparece do modo remoto quando as rotas
 *   `/station` e `/control` entrarem (Checkpoint A5).
 */
export type SessionRole = "station" | "control" | "team" | "display" | "admin";

export type SystemTick = "COMPLETE_OPENING" | "EVALUATE_CONTACT";

export const ALL_SYSTEM_TICKS: readonly SystemTick[] = ["COMPLETE_OPENING", "EVALUATE_CONTACT"];

export interface RoleDuties {
  /** Processa a fila administrativa e a fila das equipes. */
  processQueues: boolean;
  /** Eventos automáticos que o papel dispara. */
  systemTicks: readonly SystemTick[];
}

/**
 * Responsabilidades por papel.
 *
 * No modo remoto só a Estação (e, até o A5, o `/admin` dono da sessão) processa e dispara eventos.
 * No protótipo local o comportamento atual é mantido: qualquer tela conclui a abertura ao zerar,
 * e a avaliação do contato fica com a mesa. O Controle não executa nada em nenhum modo.
 */
export function dutiesFor(role: SessionRole, mode: { remote: boolean }): RoleDuties {
  switch (role) {
    case "station":
      return { processQueues: true, systemTicks: ALL_SYSTEM_TICKS };
    case "admin":
      return { processQueues: mode.remote, systemTicks: ALL_SYSTEM_TICKS };
    case "control":
      return { processQueues: false, systemTicks: [] };
    case "team":
    case "display":
      return { processQueues: false, systemTicks: mode.remote ? [] : ["COMPLETE_OPENING"] };
  }
}

/**
 * Comandos automáticos que já deveriam ter sido disparados neste instante. Função pura: quem a
 * chama decide se tem a responsabilidade (`dutiesFor`). Os próprios comandos são idempotentes no
 * domínio (`runId` da abertura; contato armado uma única vez).
 */
export function dueSystemCommands(state: SessionState, nowMs: number, allowed: readonly SystemTick[] = ALL_SYSTEM_TICKS): GameCommand[] {
  const due: GameCommand[] = [];
  if (allowed.includes("COMPLETE_OPENING") && openingFinished(state, nowMs)) {
    const info = openingRun(state);
    if (info) due.push({ type: "COMPLETE_OPENING", actor: { kind: "system" }, runId: info.runId, diagnosticDurationMs: PHASE_DURATIONS_MS.DIAGNOSTIC ?? 0, nowMs });
  }
  if (allowed.includes("EVALUATE_CONTACT") && state.phase === "DIAGNOSTIC" && !state.contactArmed) {
    const completedAt = diagnosticsCompletedAt(state);
    if (completedAt !== null && shouldArmContact(state, nowMs)) {
      due.push({ type: "EVALUATE_CONTACT", actor: { kind: "system" }, investigationElapsedMs: nowMs - completedAt, nowMs });
    }
  }
  return due;
}
