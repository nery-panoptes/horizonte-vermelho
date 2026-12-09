import type { SectorId } from "../../../domain";
import { P, screenBounds, type Pt } from "./projection";

/**
 * Planta da Base Horizonte: fonte única de salas, portas, corredores, postos e pontos de
 * convivência. O desenho, a câmera, as áreas clicáveis e os testes leem daqui.
 */

export type SupportZoneId = "nucleo" | "dormitorio" | "refeitorio" | "hangar" | "piscina" | "bar" | "enfermaria" | "doca";
export type ZoneId = SectorId | SupportZoneId;

export interface Rect { x0: number; y0: number; x1: number; y1: number }
export interface Room extends Rect { h: number }

export interface Zone {
  id: ZoneId;
  name: string;
  /** Rótulo curto gravado no piso. */
  plate: string;
  kind: "setor" | "apoio" | "externo";
  rooms: Room[];
  /** O que a sala faz quando não há missão: aparece no foco e na lista acessível. */
  purpose: string;
}

export const WALL_H = 110;
export const WALL_T = 20;
export const CUT_H = 26;

export const ZONES: Record<ZoneId, Zone> = {
  enfermaria: { id: "enfermaria", name: "Enfermaria e quarentena", plate: "ENFERMARIA", kind: "apoio", rooms: [{ x0: 170, y0: 30, x1: 620, y1: 600, h: WALL_H }], purpose: "Leitos, isolamento e cela de quarentena ligados à doca e ao Biohabitat." },
  biohabitat: { id: "biohabitat", name: "Biohabitat", plate: "BIOHABITAT", kind: "setor", rooms: [{ x0: 650, y0: 30, x1: 1560, y1: 600, h: WALL_H }], purpose: "Estufas, bandejas de cultivo, irrigação, laboratório e armazenamento de amostras." },
  nucleo: { id: "nucleo", name: "Central e núcleo", plate: "NÚCLEO", kind: "apoio", rooms: [{ x0: 1590, y0: 30, x1: 2060, y1: 600, h: WALL_H }, { x0: 1210, y0: 730, x1: 2040, y1: 1310, h: WALL_H }], purpose: "Sala de controle, cápsula do núcleo e distribuição de energia para toda a base." },
  communications: { id: "communications", name: "Comunicação e Navegação", plate: "COMUNICAÇÃO", kind: "setor", rooms: [{ x0: 2090, y0: 30, x1: 2850, y1: 600, h: 140 }], purpose: "Radar, antena, telemetria, tradutor, mapa de trajetória e observação externa." },
  piscina: { id: "piscina", name: "Piscina pressurizada", plate: "PISCINA", kind: "apoio", rooms: [{ x0: 2880, y0: 30, x1: 3310, y1: 600, h: WALL_H }], purpose: "Água em módulo selado, cúpula com controle atmosférico e equipamento de emergência." },
  life_support: { id: "life_support", name: "Suporte à Vida", plate: "SUPORTE À VIDA", kind: "setor", rooms: [{ x0: 170, y0: 730, x1: 1180, y1: 1310, h: WALL_H }], purpose: "Filtros, tanques de oxigênio, válvulas, purificador, dutos, controle atmosférico e eclusa." },
  energy: { id: "energy", name: "Energia", plate: "ENERGIA", kind: "setor", rooms: [{ x0: 2070, y0: 730, x1: 2930, y1: 1310, h: WALL_H }], purpose: "Baterias, conversores, cabos, disjuntores, barramentos e ferramentas isoladas." },
  hangar: { id: "hangar", name: "Garagem e hangar", plate: "HANGAR", kind: "apoio", rooms: [{ x0: 2960, y0: 730, x1: 3310, y1: 1920, h: 140 }], purpose: "Quatro naves de evacuação de sete lugares, recarga, oficina e quadro de ferramentas." },
  dormitorio: { id: "dormitorio", name: "Dormitório", plate: "DORMITÓRIO", kind: "apoio", rooms: [{ x0: 170, y0: 1440, x1: 960, y1: 1920, h: WALL_H }], purpose: "Catorze beliches, 28 camas, armários e objetos pessoais da tripulação." },
  refeitorio: { id: "refeitorio", name: "Cozinha e refeitório", plate: "REFEITÓRIO", kind: "apoio", rooms: [{ x0: 990, y0: 1440, x1: 1700, y1: 1920, h: WALL_H }], purpose: "Cozinha equipada, despensa e duas mesas comunitárias com 28 lugares." },
  bar: { id: "bar", name: "Bar e lazer", plate: "BAR E LAZER", kind: "apoio", rooms: [{ x0: 1730, y0: 1440, x1: 2930, y1: 1920, h: WALL_H }], purpose: "Três mesas de sinuca, balcão com bancos, luminárias e um canto de descanso." },
  doca: { id: "doca", name: "Doca de acoplamento externo", plate: "DOCA", kind: "externo", rooms: [{ x0: 300, y0: -330, x1: 470, y1: 30, h: 70 }], purpose: "Eclusa e anel de acoplamento para naves externas, ligada à quarentena." },
};

/** Ordem de leitura (Tab, lista acessível): setores primeiro, depois a vida na base. */
export const ZONE_ORDER: ZoneId[] = ["life_support", "energy", "biohabitat", "communications", "nucleo", "dormitorio", "refeitorio", "hangar", "piscina", "bar", "enfermaria", "doca"];

export const SECTOR_ZONES: SectorId[] = ["life_support", "energy", "biohabitat", "communications"];

export const CORRIDORS: Room[] = [
  { x0: 170, y0: 600, x1: 3310, y1: 730, h: 60 },
  { x0: 170, y0: 1310, x1: 2960, y1: 1440, h: 60 },
  { x0: 1180, y0: 960, x1: 1210, y1: 1080, h: 60 },
  { x0: 2040, y0: 960, x1: 2070, y1: 1080, h: 60 },
];

export const SLAB: Pt[] = [P(120, -10), P(3360, -10), P(3360, 1960), P(120, 1960)];

export type Side = "n" | "s" | "e" | "w";
export interface Door { id: string; zone: ZoneId; room: number; side: Side; a: number; b: number; kind: "porta" | "eclusa" }

export const DOORS: Door[] = [
  { id: "enf-s", zone: "enfermaria", room: 0, side: "s", a: 400, b: 490, kind: "porta" },
  { id: "enf-e", zone: "enfermaria", room: 0, side: "e", a: 400, b: 490, kind: "porta" },
  { id: "doca-n", zone: "enfermaria", room: 0, side: "n", a: 330, b: 440, kind: "eclusa" },
  { id: "bio-s", zone: "biohabitat", room: 0, side: "s", a: 1300, b: 1390, kind: "porta" },
  { id: "ctl-s", zone: "nucleo", room: 0, side: "s", a: 1780, b: 1870, kind: "porta" },
  { id: "com-s", zone: "communications", room: 0, side: "s", a: 2420, b: 2510, kind: "porta" },
  { id: "pis-s", zone: "piscina", room: 0, side: "s", a: 3050, b: 3140, kind: "eclusa" },
  { id: "vid-n", zone: "life_support", room: 0, side: "n", a: 640, b: 730, kind: "porta" },
  { id: "vid-s", zone: "life_support", room: 0, side: "s", a: 640, b: 730, kind: "porta" },
  { id: "vid-w", zone: "life_support", room: 0, side: "w", a: 1100, b: 1220, kind: "eclusa" },
  { id: "vid-e", zone: "life_support", room: 0, side: "e", a: 975, b: 1065, kind: "porta" },
  { id: "nuc-n", zone: "nucleo", room: 1, side: "n", a: 1580, b: 1670, kind: "porta" },
  { id: "nuc-s", zone: "nucleo", room: 1, side: "s", a: 1580, b: 1670, kind: "porta" },
  { id: "nuc-w", zone: "nucleo", room: 1, side: "w", a: 975, b: 1065, kind: "porta" },
  { id: "nuc-e", zone: "nucleo", room: 1, side: "e", a: 975, b: 1065, kind: "porta" },
  { id: "ene-w", zone: "energy", room: 0, side: "w", a: 975, b: 1065, kind: "porta" },
  { id: "ene-n", zone: "energy", room: 0, side: "n", a: 2420, b: 2510, kind: "porta" },
  { id: "ene-s", zone: "energy", room: 0, side: "s", a: 2420, b: 2510, kind: "porta" },
  { id: "han-n", zone: "hangar", room: 0, side: "n", a: 3080, b: 3170, kind: "porta" },
  { id: "han-w", zone: "hangar", room: 0, side: "w", a: 1330, b: 1420, kind: "porta" },
  { id: "dor-n", zone: "dormitorio", room: 0, side: "n", a: 520, b: 610, kind: "porta" },
  { id: "ref-n", zone: "refeitorio", room: 0, side: "n", a: 1300, b: 1390, kind: "porta" },
  { id: "bar-n", zone: "bar", room: 0, side: "n", a: 2280, b: 2370, kind: "porta" },
];

export interface Station {
  x: number;
  y: number;
  /** 1: o astronauta se volta para a direita da tela; -1: para a esquerda. */
  facing: 1 | -1;
  /** Equipamento em que a ação acontece (a luz do posto fica nele). */
  equip: string;
  /** Ponto do equipamento, em planta, para a luz de estado. */
  ex: number;
  ey: number;
  ez: number;
  /** Tarefa do posto, em linguagem de cena. */
  task: string;
}

/** Cinco postos por setor. O primeiro é sempre da liderança. */
export const STATIONS: Record<SectorId, Station[]> = {
  life_support: [
    { x: 560, y: 1020, facing: 1, equip: "valvulas", ex: 660, ey: 965, ez: 40, task: "ajusta o coletor de válvulas" },
    { x: 960, y: 1000, facing: 1, equip: "filtros", ex: 1080, ey: 960, ez: 70, task: "troca o cartucho de filtro" },
    { x: 330, y: 960, facing: -1, equip: "tanques", ex: 300, ey: 850, ez: 90, task: "lê a pressão dos tanques de O₂" },
    { x: 300, y: 1150, facing: -1, equip: "eclusa", ex: 200, ey: 1160, ez: 50, task: "testa a vedação da eclusa" },
    { x: 760, y: 1250, facing: 1, equip: "purificador", ex: 880, ey: 1180, ez: 70, task: "regula o purificador de ar" },
  ],
  energy: [
    { x: 2790, y: 1060, facing: 1, equip: "disjuntores", ex: 2910, ey: 1000, ez: 70, task: "rearma o quadro de disjuntores" },
    { x: 2260, y: 950, facing: -1, equip: "baterias", ex: 2200, ey: 860, ez: 60, task: "verifica a carga das baterias" },
    { x: 2470, y: 1170, facing: 1, equip: "cabos", ex: 2560, ey: 1080, ez: 10, task: "lança cabo no barramento" },
    { x: 2620, y: 950, facing: 1, equip: "conversores", ex: 2700, ey: 850, ez: 80, task: "sincroniza os conversores" },
    { x: 2180, y: 1150, facing: -1, equip: "barramento", ex: 2110, ey: 1150, ez: 40, task: "isola o barramento do núcleo" },
  ],
  biohabitat: [
    { x: 1250, y: 330, facing: -1, equip: "bandejas", ex: 1160, ey: 300, ez: 30, task: "inspeciona as bandejas de cultivo" },
    { x: 1380, y: 400, facing: 1, equip: "amostras", ex: 1500, ey: 360, ez: 60, task: "registra amostras no leitor" },
    { x: 980, y: 560, facing: -1, equip: "irrigacao", ex: 900, ey: 500, ez: 20, task: "regula a irrigação" },
    { x: 1330, y: 250, facing: 1, equip: "laboratorio", ex: 1420, ey: 160, ez: 50, task: "analisa a cultura no laboratório" },
    { x: 870, y: 480, facing: -1, equip: "quarentena", ex: 660, ey: 445, ez: 50, task: "confere a vedação da quarentena" },
  ],
  communications: [
    { x: 2380, y: 470, facing: 1, equip: "radar", ex: 2470, ey: 330, ez: 45, task: "acompanha a varredura do radar" },
    { x: 2690, y: 300, facing: 1, equip: "tradutor", ex: 2790, ey: 390, ez: 60, task: "opera o tradutor de sinais" },
    { x: 2230, y: 270, facing: -1, equip: "telemetria", ex: 2230, ey: 50, ez: 90, task: "lê a telemetria da tempestade" },
    { x: 2610, y: 520, facing: 1, equip: "antena", ex: 2700, ey: 460, ez: 50, task: "sintoniza a antena" },
    { x: 2120, y: 470, facing: 1, equip: "trajetoria", ex: 2240, ey: 470, ez: 30, task: "atualiza o mapa de trajetória" },
  ],
};

/**
 * Antes da onda precursora a base opera em rotina: a tripulação descansa, come e joga.
 * Vinte lugares (cinco por setor), na ordem dos postos.
 */
export const LEISURE: Record<SectorId, { x: number; y: number; facing: 1 | -1 }[]> = {
  life_support: [{ x: 1120, y: 1600, facing: 1 }, { x: 1260, y: 1600, facing: -1 }, { x: 1180, y: 1880, facing: 1 }, { x: 420, y: 1690, facing: 1 }, { x: 640, y: 1700, facing: -1 }],
  energy: [{ x: 2300, y: 1760, facing: 1 }, { x: 2450, y: 1800, facing: -1 }, { x: 2560, y: 1760, facing: 1 }, { x: 2700, y: 1800, facing: -1 }, { x: 1900, y: 1600, facing: 1 }],
  biohabitat: [{ x: 1400, y: 1600, facing: -1 }, { x: 1540, y: 1880, facing: 1 }, { x: 1830, y: 1820, facing: 1 }, { x: 1960, y: 1860, facing: -1 }, { x: 2000, y: 1600, facing: -1 }],
  communications: [{ x: 2820, y: 1780, facing: -1 }, { x: 2100, y: 1600, facing: 1 }, { x: 800, y: 1690, facing: -1 }, { x: 3000, y: 460, facing: 1 }, { x: 3200, y: 540, facing: -1 }],
};

/** Corredor por onde a tripulação corre aos postos depois da onda (y do eixo). */
export const AXIS_Y = { north: 665, south: 1375 };

export function zoneScreenBounds(zone: ZoneId) {
  const rooms = ZONES[zone].rooms;
  const boxes = rooms.map((room) => screenBounds(room.x0, room.y0, room.x1, room.y1, room.h));
  const x0 = Math.min(...boxes.map((box) => box.x));
  const y0 = Math.min(...boxes.map((box) => box.y));
  const x1 = Math.max(...boxes.map((box) => box.x + box.w));
  const y1 = Math.max(...boxes.map((box) => box.y + box.h));
  return { x: x0, y: y0, w: x1 - x0, h: y1 - y0 };
}

/** Centro de rótulo de uma zona (placa do piso). */
export function zonePlateAnchor(zone: ZoneId): Pt {
  const room = ZONES[zone].rooms[ZONES[zone].rooms.length - 1];
  return P(room.x0 + 30, room.y1 - 30);
}
