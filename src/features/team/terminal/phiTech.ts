import { eventCompleted } from "../../../app/narrativeEvents";
import type { AuditEvent, SessionState } from "../../../domain";

/**
 * Leitura visual da transferência da tecnologia de Phi para Energia (adendo D06).
 *
 * Só lê o que o domínio já registrou: acertos das missões narrativas, `NARRATIVE_MISSION_COMPLETED`,
 * `PHI_TECHNOLOGY_INTEGRATED` e as pausas do log. Não cria regra, valor, ordem ou temporizador
 * de domínio. As janelas de cena (contenção, transferência e integração) são contadas a partir do
 * horário do evento descontando as pausas pedagógicas; por isso uma recarga no meio da janela
 * volta ao mesmo ponto, e a pausa congela a cena.
 */

export const PHI_TECH_DECODE = "EVENT:ENERGY-PHI";
export const PHI_TECH_COUPLE = "EVENT:ENERGY-SHIELD";
const QUARANTINE_SEAL = "EVENT:LIFE-QUARANTINE";
const NEUTRALIZE = "EVENT:BIO-NEUTRALIZE";

/** Contenção concluída: a rota acende antes de o módulo partir. */
export const PHI_CONTAIN_MS = 3000;
/** Viagem do módulo pela rota segura até Energia. */
export const PHI_TRANSFER_MS = 7000;
/** Cena da integração na TV: carga pelos cabos, cúpula e marcas de bônus. */
export const PHI_INTEGRATION_MS = 9000;
/** O som da carga do escudo toca 650 ms depois de "missão concluída" (diretor sonoro): a cúpula nasce junto. */
export const PHI_DOME_DELAY_MS = 650;
/** Marcas `+120 s` e `ESCUDO +25` na TV. */
export const PHI_BONUS_TAG_MS = 6500;
/** Confirmação "INTEGRAÇÃO CONCLUÍDA" no terminal de Energia. */
export const PHI_TERMINAL_CONFIRM_MS = 15000;

export type PhiTechStage = "lacrada" | "contida" | "transferencia" | "decodificando" | "acoplando" | "acoplado";

export interface PhiTechScene {
  stage: PhiTechStage;
  /** Suporte à Vida já selou a quarentena (o selo do piso fica travado). */
  quarantineSealed: boolean;
  /** Tempo de cena desde o evento que abriu o estágio (pausas descontadas); `null` se não houver janela. */
  elapsedMs: number | null;
  /** Progresso da viagem do módulo, de 0 a 1 (só na transferência). */
  transfer: number;
}

function isPhiTechMission(id: string | undefined): boolean {
  return id === PHI_TECH_DECODE || id === PHI_TECH_COUPLE;
}

/** Missão narrativa de Energia ligada ao módulo de Phi (para escolher a apresentação). */
export function phiTechStep(eventId: string | undefined): 1 | 2 | null {
  return eventId === PHI_TECH_DECODE ? 1 : eventId === PHI_TECH_COUPLE ? 2 : null;
}

export { isPhiTechMission };

function firstCompletion(state: SessionState, missionId: string): AuditEvent | undefined {
  return state.events.find((event) => event.type === "NARRATIVE_MISSION_COMPLETED" && event.payload.missionId === missionId);
}

/** Evento de integração já registrado pelo domínio (único: só a primeira conclusão correta o emite). */
export function phiIntegrationEvent(state: SessionState): AuditEvent | undefined {
  return state.events.find((event) => event.type === "PHI_TECHNOLOGY_INTEGRATED");
}

/** Milissegundos de pausa pedagógica dentro do intervalo [fromMs, nowMs], lidos do log. */
export function pausedMsBetween(state: SessionState, fromMs: number, nowMs: number): number {
  let total = 0;
  let pausedAt: number | null = null;
  for (const event of state.events) {
    if (event.type === "GLOBAL_PAUSED") pausedAt = event.atMs;
    else if (event.type === "GLOBAL_RESUMED" && pausedAt !== null) {
      total += Math.max(0, Math.min(event.atMs, nowMs) - Math.max(pausedAt, fromMs));
      pausedAt = null;
    }
  }
  if (pausedAt !== null && state.clock.status === "paused") total += Math.max(0, nowMs - Math.max(pausedAt, fromMs));
  return total;
}

/** Tempo de cena desde `atMs`, com as pausas descontadas. */
export function sceneElapsedMs(state: SessionState, atMs: number, nowMs: number): number {
  return Math.max(0, nowMs - atMs - pausedMsBetween(state, atMs, nowMs));
}

/**
 * Estágio visual da tecnologia. `null` fora do ramo do acolhimento: no ramo da recusa não existe
 * módulo de Phi.
 */
export function phiTechScene(state: SessionState, nowMs: number): PhiTechScene | null {
  if (state.branch !== "phi_welcomed") return null;
  const quarantineSealed = eventCompleted(state, QUARANTINE_SEAL);
  const integrated = phiIntegrationEvent(state);
  if (integrated) return { stage: "acoplado", quarantineSealed, elapsedMs: sceneElapsedMs(state, integrated.atMs, nowMs), transfer: 1 };
  if (eventCompleted(state, PHI_TECH_DECODE)) return { stage: "acoplando", quarantineSealed, elapsedMs: null, transfer: 1 };
  if (eventCompleted(state, NEUTRALIZE)) {
    const contained = firstCompletion(state, NEUTRALIZE);
    // Sem o registro do horário (estado antigo), a cena vai direto para a sala de Energia.
    const elapsed = contained ? sceneElapsedMs(state, contained.atMs, nowMs) : PHI_CONTAIN_MS + PHI_TRANSFER_MS;
    if (elapsed < PHI_CONTAIN_MS) return { stage: "contida", quarantineSealed, elapsedMs: elapsed, transfer: 0 };
    if (elapsed < PHI_CONTAIN_MS + PHI_TRANSFER_MS) return { stage: "transferencia", quarantineSealed, elapsedMs: elapsed - PHI_CONTAIN_MS, transfer: (elapsed - PHI_CONTAIN_MS) / PHI_TRANSFER_MS };
    return { stage: "decodificando", quarantineSealed, elapsedMs: null, transfer: 1 };
  }
  return { stage: "lacrada", quarantineSealed, elapsedMs: null, transfer: 0 };
}

/** A cena precisa de relógio local (contenção, viagem ou janela da integração)? */
export function phiSceneHasWindow(scene: PhiTechScene | null): boolean {
  if (!scene || scene.elapsedMs === null) return false;
  return scene.stage === "acoplado" ? scene.elapsedMs < PHI_INTEGRATION_MS : true;
}

/** Energia está com o módulo (da contenção concluída até a integração): os demais setores aguardam. */
export function energyHoldsPhiTech(state: SessionState): boolean {
  return state.branch === "phi_welcomed" && eventCompleted(state, NEUTRALIZE) && !phiIntegrationEvent(state);
}

/**
 * A cúpula do Escudo Helios no ramo do acolhimento exige as duas condições ao mesmo tempo:
 * a integração registrada e o escudo atual acima de zero. Fora desse ramo vale só o valor do escudo.
 */
export function shieldDomeAllowed(state: SessionState): boolean {
  if (state.resources.shield <= 0) return false;
  if (state.branch !== "phi_welcomed") return true;
  return Boolean(phiIntegrationEvent(state));
}
