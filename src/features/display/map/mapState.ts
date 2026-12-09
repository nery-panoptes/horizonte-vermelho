import { SECTORS } from "../../../app/config";
import { buildMissionReport, sectorProgress, SECTOR_IDS, type Phase, type ResourceKey, type SectorId, type SessionState } from "../../../domain";
import { sectorCrew, sectorResource, type CrewMember } from "../../team/terminal/crew";
import { energyHoldsPhiTech, PHI_TECH_DECODE } from "../../team/terminal/phiTech";
import { eventCompleted } from "../../../app/narrativeEvents";
import { AXIS_Y, LEISURE, STATIONS, ZONE_ORDER, ZONES, type ZoneId } from "./layout";

/**
 * Leitura visual do estado do jogo para o mapa. Função pura: não cria regra, valor ou recurso.
 * Tudo aqui é derivado do estado sincronizado; os efeitos de um instante (onda, respostas)
 * ficam em `mapEvents.ts`.
 */

export type StormStage = "prevista" | "emergencia" | "frente" | "desfecho";
export type PhiStage = "nenhum" | "detectado" | "aproximacao" | "votacao" | "hipatia" | "acolhido" | "recusado";
export type ZoneStatus = "normal" | "falha" | "reparo" | "atencao" | "critico" | "restaurado" | "vazio" | "uso" | "espera" | "quarentena" | "alerta" | "integracao";

export const STATUS_TEXT: Record<ZoneStatus, { label: string; symbol: string }> = {
  normal: { label: "Operação normal", symbol: "✓" },
  falha: { label: "Em falha", symbol: "✕" },
  reparo: { label: "Em reparo", symbol: "⚙" },
  atencao: { label: "Atenção · reparo falhou", symbol: "⚠" },
  critico: { label: "Crítico", symbol: "⬣" },
  restaurado: { label: "Restaurado", symbol: "✓" },
  vazio: { label: "Sem equipe", symbol: "⊘" },
  uso: { label: "Em uso", symbol: "●" },
  espera: { label: "Em espera", symbol: "◌" },
  quarentena: { label: "Quarentena ativa", symbol: "⛨" },
  alerta: { label: "Em alerta", symbol: "◆" },
  integracao: { label: "Integrando a tecnologia de Phi", symbol: "⚡" },
};

/** Faixa de recursos já usada pelo relatório (piso 25) e pelo alarme sonoro (≤ 25). */
export const CRITICAL_FLOOR = 25;

const PRE_STORM: Phase[] = ["SETUP", "WARMUP"];
const FRONT: Phase[] = ["STABILIZATION", "INTEGRATION", "FORMALIZATION", "APPRECIATION"];
const OUTCOME: Phase[] = ["RESULTS", "FINISHED"];

/** Intensidade visual da tempestade por fase (mesma curva do vento no áudio). */
export const STORM_INTENSITY: Partial<Record<Phase, number>> = {
  SETUP: 0.1, WARMUP: 0.1, DIAGNOSTIC: 0.25, CONTACT_ARMED: 0.3, PHI_CONTACT: 0.3, VOTING: 0.3, HIPATIA: 0.35,
  PHI_WELCOMED: 0.45, PHI_DENIED: 0.5, STABILIZATION: 0.65, INTEGRATION: 0.55, FORMALIZATION: 0.3, APPRECIATION: 0.2, RESULTS: 0.15, FINISHED: 0.1,
};

export function stormStage(phase: Phase): StormStage {
  if (PRE_STORM.includes(phase)) return "prevista";
  if (FRONT.includes(phase)) return "frente";
  if (OUTCOME.includes(phase)) return "desfecho";
  return "emergencia";
}

export function phiStage(state: SessionState): PhiStage {
  if (state.branch === "phi_welcomed") return "acolhido";
  if (state.branch === "phi_denied") return "recusado";
  switch (state.phase) {
    case "CONTACT_ARMED": return "detectado";
    case "PHI_CONTACT": return "aproximacao";
    case "VOTING": return "votacao";
    case "HIPATIA": return "hipatia";
    default: return "nenhum";
  }
}

/**
 * Leitura da abertura (fase OPENING) para o mapa, calculada a partir do instante da abertura.
 * Sem ela, as funções abaixo leem só a fase, como antes.
 */
export interface OpeningMapScene {
  storm: StormStage;
  /** Setores que já caíram na cascata. */
  failedSectors: ReadonlySet<SectorId>;
  /** Tripulação ainda nas áreas de descanso. */
  leisure: boolean;
  shieldProgrammed: boolean;
  task: string;
}

export interface PlacedCrew {
  member: CrewMember;
  sectorId: SectorId;
  /** Índice do posto (0 = liderança). */
  slot: number;
  x: number;
  y: number;
  facing: 1 | -1;
  sprite: string;
  spriteAction: string;
  atLeisure: boolean;
}

/** Prancha aprovada de Phi, copiada sem alteração (hash conferido nos testes). */
export const PHI_ART_URL = `${(import.meta.env?.BASE_URL as string | undefined) ?? "/"}phi/phi-conceito.svg`;

export function spriteUrl(code: string, pose: "posto" | "acao", leader: boolean): string {
  const base = (import.meta.env?.BASE_URL as string | undefined) ?? "/";
  return `${base}crew/${code}/mapa_${pose}${leader ? "_lider" : ""}.svg`;
}

/** Tripulação visível do setor, na ordem dos postos: liderança primeiro, depois a ordem de entrada. */
export function placedCrew(state: SessionState, sectorId: SectorId, leisure: boolean): PlacedCrew[] {
  const crew = sectorCrew(state, sectorId).filter((member) => member.visible && member.identity);
  const ordered = [...crew.filter((member) => member.isLeader), ...crew.filter((member) => !member.isLeader)];
  return ordered.map((member, slot) => {
    const spot = leisure ? LEISURE[sectorId][slot] : STATIONS[sectorId][slot];
    const code = member.identity!.code;
    return {
      member,
      sectorId,
      slot,
      x: spot.x,
      y: spot.y,
      facing: spot.facing,
      sprite: spriteUrl(code, "posto", member.isLeader),
      spriteAction: spriteUrl(code, "acao", member.isLeader),
      atLeisure: leisure,
    };
  });
}

export function allPlacedCrew(state: SessionState, scene?: OpeningMapScene): PlacedCrew[] {
  const leisure = scene ? scene.leisure : stormStage(state.phase) === "prevista";
  return SECTOR_IDS.flatMap((sectorId) => placedCrew(state, sectorId, leisure));
}

/** Último registro de resposta do setor (para a luz de atenção depois de um erro). */
function lastResponse(state: SessionState, sectorId: SectorId) {
  return Object.values(state.responses).filter((response) => response.sectorId === sectorId).sort((a, b) => b.submittedAtMs - a.submittedAtMs)[0] ?? null;
}

export interface ZoneView {
  id: ZoneId;
  name: string;
  status: ZoneStatus;
  statusLabel: string;
  symbol: string;
  /** Linha de situação para foco, dica e lista acessível. */
  detail: string;
  task: string;
  team: string;
  crewTotal: number;
  crewVisible: number;
  offFrame: number;
  resource: ResourceKey | null;
}

function sectorStatus(state: SessionState, sectorId: SectorId, scene?: OpeningMapScene): ZoneStatus {
  const sector = state.sectors[sectorId];
  const active = sector.participantIds.filter((id) => state.participants[id]?.active).length;
  const storm = stormStage(state.phase);
  if (active === 0) return "vazio";
  if (scene) return scene.failedSectors.has(sectorId) ? "falha" : "normal";
  if (storm === "prevista") return "normal";
  if (sector.integrity <= CRITICAL_FLOOR) return "critico";
  // Módulo de Phi com Energia: o setor trabalha; os demais aguardam e acompanham (continuam legíveis).
  if (energyHoldsPhiTech(state)) return sectorId === "energy" ? "integracao" : "espera";
  const progress = sectorProgress(state, sectorId);
  if ((progress && progress.total > 0 && progress.resolved >= progress.total) || (storm === "emergencia" && sector.diagnosticComplete)) return "restaurado";
  const last = lastResponse(state, sectorId);
  if (last && !last.correct) return "atencao";
  if (storm === "desfecho") return "normal";
  return "reparo";
}

function sectorTask(state: SessionState, sectorId: SectorId, scene?: OpeningMapScene): string {
  const phase = state.phase;
  if (scene) return scene.task;
  if (phase === "SETUP") return "Estação em preparação";
  if (phase === "WARMUP") return "Tripulação em credenciamento";
  if (phase === "VOTING") return state.votes[sectorId] ? "Voto registrado" : "Aguardando o voto do setor";
  if (phase === "HIPATIA") return "Protocolo Hipátia";
  if (phase === "PHI_CONTACT") return "Acompanhando a transmissão externa";
  if (energyHoldsPhiTech(state)) {
    if (sectorId !== "energy") return "Em espera operacional · acompanha Energia";
    return eventCompleted(state, PHI_TECH_DECODE) ? "Módulo Phi · 2/2 acoplar ao Helios" : "Módulo Phi · 1/2 decodificar pulsos";
  }
  const progress = sectorProgress(state, sectorId);
  if (progress) return `${STATIONS[sectorId][0].task} · questões ${progress.resolved} de ${progress.total}${progress.skipped ? ` · ${progress.skipped} substituída${progress.skipped === 1 ? "" : "s"}` : ""}`;
  if (phase === "RESULTS" || phase === "FINISHED") return "Missão encerrada";
  return STATIONS[sectorId][0].task;
}

function supportView(state: SessionState, id: ZoneId, scene?: OpeningMapScene): { status: ZoneStatus; detail: string; task: string } {
  const storm = scene ? scene.storm : stormStage(state.phase);
  // Na abertura a reserva de energia não muda (nenhum valor novo): o que cai é a distribuição.
  if (id === "nucleo" && scene && scene.failedSectors.size > 0) return { status: "alerta", detail: `Distribuição interrompida · reserva ${state.resources.energy}%`, task: "Religamento parcial em modo de emergência" };
  const phi = phiStage(state);
  const r = state.resources;
  switch (id) {
    case "nucleo":
      return storm === "prevista"
        ? { status: "normal", detail: `Núcleo estável · energia ${r.energy}%`, task: "Distribuição de energia em rotina" }
        : { status: r.energy <= CRITICAL_FLOOR ? "critico" : "alerta", detail: `Distribuição de energia · ${r.energy}%`, task: "Alimentando os setores em modo de emergência" };
    case "enfermaria":
      return phi === "acolhido"
        ? { status: "quarentena", detail: `Phi em isolamento · contaminação ${r.contamination}%`, task: "Quarentena biológica ativa" }
        : { status: "espera", detail: "Leitos e cela de isolamento prontos", task: "Sem pacientes" };
    case "doca":
      if (phi === "acolhido") return { status: "quarentena", detail: "Épsilon-21 acoplada · eclusa selada", task: "Acoplamento sob quarentena" };
      if (phi === "recusado") return { status: "alerta", detail: "Entrada negada · nave afastada", task: "Doca fechada" };
      if (phi === "aproximacao" || phi === "votacao" || phi === "hipatia") return { status: "alerta", detail: "Épsilon-21 em espera perto da doca", task: phi === "aproximacao" ? "Contato em andamento" : "Aguardando a decisão dos setores" };
      if (phi === "detectado") return { status: "alerta", detail: "Objeto não identificado no radar", task: "Doca em prontidão" };
      return { status: "espera", detail: "Anel de acoplamento livre", task: "Sem naves externas" };
    case "hangar": {
      // Evacuação é só visual derivado do relatório (decisão 7 da correção da simulação), sem mecânica nova.
      const outcome = missionOutcome(state);
      if (outcome === "CRITICAL") return { status: "alerta", detail: "4 naves · 28 lugares · base em estado crítico", task: "Preparando evacuação" };
      if (outcome === "STABLE") return { status: "espera", detail: "4 naves · 7 lugares cada · 28 lugares", task: "Frota pronta · evacuação desnecessária" };
      return { status: "espera", detail: "4 naves · 7 lugares cada · 28 lugares", task: storm === "prevista" ? "Naves em recarga" : "Frota recarregada, em espera" };
    }
    case "dormitorio":
      return storm === "prevista" ? { status: "uso", detail: "14 beliches · 28 camas", task: "Descanso entre turnos" } : { status: "espera", detail: "14 beliches · 28 camas · tripulação nos postos", task: "Vazio durante a emergência" };
    case "refeitorio":
      return storm === "prevista" ? { status: "uso", detail: "Cozinha · 28 lugares", task: "Refeição da tripulação" } : { status: "espera", detail: "Cozinha · 28 lugares · tripulação nos postos", task: "Vazio durante a emergência" };
    case "bar":
      return storm === "prevista" ? { status: "uso", detail: "3 mesas de sinuca · balcão · descanso", task: "Lazer da tripulação" } : { status: "espera", detail: "3 mesas de sinuca · balcão · tripulação nos postos", task: "Vazio durante a emergência" };
    case "piscina":
      return { status: "espera", detail: "Módulo selado · controle atmosférico ativo", task: storm === "prevista" ? "Uso livre" : "Fechada durante a emergência" };
    default:
      return { status: "espera", detail: "", task: "" };
  }
}

export function zoneView(state: SessionState, id: ZoneId, scene?: OpeningMapScene): ZoneView {
  const zone = ZONES[id];
  if ((SECTOR_IDS as readonly string[]).includes(id)) {
    const sectorId = id as SectorId;
    const status = sectorStatus(state, sectorId, scene);
    const crew = sectorCrew(state, sectorId);
    const visible = crew.filter((member) => member.visible).length;
    const offFrame = crew.length - visible;
    const sector = state.sectors[sectorId];
    const leader = crew.find((member) => member.isLeader);
    const team = crew.length === 0 ? "Sem equipe cadastrada" : `${crew.length} de 7 tripulantes${offFrame > 0 ? ` · +${offFrame} fora de quadro` : ""}${leader ? ` · líder ${leader.participant.name}` : ""}`;
    const resource = sectorResource(state, sectorId);
    return {
      id, name: zone.name, status, statusLabel: STATUS_TEXT[status].label, symbol: STATUS_TEXT[status].symbol,
      detail: `Integridade ${sector.integrity}% · ${SECTORS[sectorId].role}`,
      task: sectorTask(state, sectorId, scene), team, crewTotal: crew.length, crewVisible: visible, offFrame, resource,
    };
  }
  const support = supportView(state, id, scene);
  return {
    id, name: zone.name, status: support.status, statusLabel: STATUS_TEXT[support.status].label, symbol: STATUS_TEXT[support.status].symbol,
    detail: support.detail, task: support.task, team: "Área de apoio", crewTotal: 0, crewVisible: 0, offFrame: 0, resource: id === "nucleo" ? "energy" : id === "enfermaria" && phiStage(state) === "acolhido" ? "contamination" : null,
  };
}

export function allZoneViews(state: SessionState, scene?: OpeningMapScene): ZoneView[] {
  return ZONE_ORDER.map((id) => zoneView(state, id, scene));
}

/* ---------------------------------------------------------------- rota até o posto */

const LEISURE_DOOR: Array<{ x0: number; x1: number; y0: number; y1: number; door: [number, number] }> = [
  { x0: 170, x1: 960, y0: 1440, y1: 1920, door: [565, AXIS_Y.south] },
  { x0: 990, x1: 1700, y0: 1440, y1: 1920, door: [1345, AXIS_Y.south] },
  { x0: 1730, x1: 2930, y0: 1440, y1: 1920, door: [2325, AXIS_Y.south] },
  { x0: 2880, x1: 3310, y0: 30, y1: 600, door: [3095, AXIS_Y.north] },
];

const SECTOR_DOOR: Record<SectorId, [number, number]> = {
  life_support: [685, AXIS_Y.south],
  energy: [2465, AXIS_Y.south],
  biohabitat: [1345, AXIS_Y.north],
  communications: [2465, AXIS_Y.north],
};

const SPINE_X = 1625;

/** Caminho pelos corredores do lugar de descanso até o posto (sem atravessar paredes). */
export function runRoute(sectorId: SectorId, slot: number): Array<[number, number]> {
  const from = LEISURE[sectorId][slot];
  const to = STATIONS[sectorId][slot];
  const room = LEISURE_DOOR.find((item) => from.x >= item.x0 && from.x <= item.x1 && from.y >= item.y0 && from.y <= item.y1) ?? LEISURE_DOOR[0];
  const [dx, dy] = room.door;
  const [sx, sy] = SECTOR_DOOR[sectorId];
  const route: Array<[number, number]> = [[from.x, from.y], [dx, from.y < dy ? dy : dy + 20], [dx, dy]];
  if (dy !== sy) route.push([SPINE_X, dy], [SPINE_X, sy]);
  route.push([sx, sy], [sx, sy + (sy === AXIS_Y.south ? -80 : 0)], [to.x, to.y]);
  return route;
}

/** Desfecho já calculado pelo relatório do domínio (só nas fases finais). */
export function missionOutcome(state: SessionState): "STABLE" | "CRITICAL" | null {
  if (state.phase !== "RESULTS" && state.phase !== "FINISHED") return null;
  return buildMissionReport(state).finalState;
}

export function isPaused(state: SessionState): boolean {
  return state.clock.status === "paused";
}
