import { OPENING_DURATION_MS, type Phase, type SectorId } from "../domain";

export const ADMIN_UID = "local-admin";

export const SECTORS: Record<SectorId, { name: string; shortName: string; symbol: string; role: string }> = {
  life_support: { name: "Suporte à Vida", shortName: "Vida", symbol: "O₂", role: "Atmosfera, água e integridade vital" },
  energy: { name: "Energia", shortName: "Energia", symbol: "⚡", role: "Distribuição e reserva energética" },
  biohabitat: { name: "Biohabitat", shortName: "Bio", symbol: "◉", role: "Cultivo, alimento e quarentena" },
  communications: { name: "Comunicação e Navegação", shortName: "Comms", symbol: "⌁", role: "Radar, tradução e trajetória" },
};

export const PHASE_LABELS: Record<Phase, string> = {
  SETUP: "Preparação da oficina",
  WARMUP: "Orientações e credenciamento",
  OPENING: "Abertura · Base Horizonte",
  DIAGNOSTIC: "Missão 1 · Diagnóstico da base",
  CONTACT_ARMED: "Contato desconhecido armado",
  PHI_CONTACT: "Primeiro contato com Phi",
  VOTING: "Votação dos setores",
  HIPATIA: "Protocolo Hipátia",
  PHI_WELCOMED: "Entrada autorizada",
  PHI_DENIED: "Entrada negada",
  STABILIZATION: "Previsão e estabilização",
  INTEGRATION: "Protocolo de integração",
  FORMALIZATION: "Formalização matemática",
  APPRECIATION: "Apreciação e estratégias",
  RESULTS: "Relatório da missão",
  FINISHED: "Missão encerrada",
};

export const WORKSHOP_TIMELINE_MINUTES = {
  SETUP: 18,
  WARMUP: 12,
  /** Reserva máxima da Rodada 1: a etapa termina antes quando todos concluem. */
  OPENING: OPENING_DURATION_MS / 60_000,
  DIAGNOSTIC: 10.5,
  PHI_CONTACT: 5,
  VOTING: 2,
  // Os 15 minutos antes reservados a uma segunda formalização foram
  // redistribuídos: mais tempo para raciocinar no papel durante as missões,
  // apreciação/projeções e apresentação final do desenvolvimento.
  STABILIZATION: 18,
  INTEGRATION: 20,
  APPRECIATION: 6,
  RESULTS: 12,
} as const;

export const WORKSHOP_TOTAL_MINUTES = Object.values(WORKSHOP_TIMELINE_MINUTES).reduce((total, minutes) => total + minutes, 0);

export const PHASE_DURATIONS_MS: Partial<Record<Phase, number>> = {
  // O credenciamento tem duração orientativa, mas não possui contagem regressiva.
  WARMUP: 0,
  OPENING: OPENING_DURATION_MS,
  DIAGNOSTIC: WORKSHOP_TIMELINE_MINUTES.DIAGNOSTIC * 60_000,
  // O primeiro contato é uma sequência dirigida: identificação, tradução,
  // leitura pública e só então votação. Nenhum relógio pressiona essa mediação.
  VOTING: WORKSHOP_TIMELINE_MINUTES.VOTING * 60_000,
  STABILIZATION: WORKSHOP_TIMELINE_MINUTES.STABILIZATION * 60_000,
  INTEGRATION: WORKSHOP_TIMELINE_MINUTES.INTEGRATION * 60_000,
  APPRECIATION: WORKSHOP_TIMELINE_MINUTES.APPRECIATION * 60_000,
  RESULTS: WORKSHOP_TIMELINE_MINUTES.RESULTS * 60_000,
};

export function sessionIdFromPath(pathname = window.location.pathname): string {
  const parts = pathname.split("/").filter(Boolean);
  return parts[1] || "demo";
}

export function getDeviceId(): string {
  const key = "hv:device-id";
  const existing = sessionStorage.getItem(key);
  if (existing) return existing;
  const id = crypto.randomUUID();
  sessionStorage.setItem(key, id);
  return id;
}
