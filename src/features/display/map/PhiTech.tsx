import { useEffect, useState } from "react";
import type { SessionState } from "../../../domain";
import {
  PHI_BONUS_TAG_MS, PHI_CONTAIN_MS, PHI_DOME_DELAY_MS, PHI_INTEGRATION_MS, phiSceneHasWindow, phiTechScene, type PhiTechScene,
} from "../../team/terminal/phiTech";
import { Box, COL, FloorEllipse, FloorRect, Poly } from "./art/prim";
import { ZONES } from "./layout";
import { P, pts, type Pt } from "./projection";

/*
 * Transferência da tecnologia de Phi para Energia (adendo D06), com o mapa como palco.
 * Cinco estados: tecnologia lacrada → contenção concluída → transferência autorizada →
 * decodificação dos pulsos (e acoplamento pendente) → acoplamento concluído.
 * O corpo de Phi não é tocado: a prancha aprovada continua em `PhiScene`. Tudo aqui é objeto novo
 * (maleta, módulo, trenó de carga, rota, berço, emissores e cabos).
 * Animação só dentro das janelas do evento; em pausa congela; em movimento reduzido e no modo
 * econômico cada estado é uma imagem fixa.
 */

/** Maleta lacrada no piso da quarentena, fora da cela de Phi. */
export const PHI_CASE: [number, number] = [540, 420];
/** Berço de acoplamento na sala de Energia, entre as baterias e os conversores. */
export const PHI_CRADLE: [number, number] = [2540, 815];

/** Rota segura no piso: quarentena → porta sul da enfermaria → corredor norte → porta norte de Energia → berço. */
export const PHI_ROUTE: Array<[number, number]> = [
  PHI_CASE, [445, 480], [445, 600], [445, 640], [2465, 640], [2465, 730], [2465, 790], PHI_CRADLE,
];

/**
 * Cabo de acoplamento: do berço sai pela porta norte, corre na canaleta do corredor, entra na
 * central pela porta sul, segue a linha do núcleo e sobe pelo mastro do projetor Helios.
 */
const CABLE: Array<[number, number, number]> = [
  [2535, 790, 8], [2500, 770, 2], [2500, 730, 2], [2500, 624, 2], [1840, 624, 2], [1840, 600, 2], [1840, 470, 2], [1840, 40, 2], [1825, -30, 4], [1825, -60, 40], [1825, -60, 206],
];

const AMBER = COL.energy;
/** Luz fria da tecnologia de Phi (mesma família do traje e do tradutor na prancha aprovada). */
const PHI_LIGHT = "#BFE9F2";

function pathOf(points: Array<[number, number]>, z = 0): string {
  return points.map(([x, y], index) => { const [sx, sy] = P(x, y, z); return `${index === 0 ? "M" : "L"}${sx.toFixed(1)} ${sy.toFixed(1)}`; }).join(" ");
}

function cablePath(): string {
  return CABLE.map(([x, y, z], index) => { const [sx, sy] = P(x, y, z); return `${index === 0 ? "M" : "L"}${sx.toFixed(1)} ${sy.toFixed(1)}`; }).join(" ");
}

function routeLength(points: Array<[number, number]>): number[] {
  return points.slice(1).map((point, index) => Math.hypot(point[0] - points[index][0], point[1] - points[index][1]));
}

/** Ponto da rota em `t` (0..1), em planta. */
export function alongRoute(t: number): [number, number] {
  const lengths = routeLength(PHI_ROUTE);
  const total = lengths.reduce((sum, value) => sum + value, 0);
  let remaining = Math.max(0, Math.min(1, t)) * total;
  for (let index = 0; index < lengths.length; index += 1) {
    if (remaining <= lengths[index]) {
      const [x0, y0] = PHI_ROUTE[index];
      const [x1, y1] = PHI_ROUTE[index + 1];
      const k = lengths[index] === 0 ? 1 : remaining / lengths[index];
      return [x0 + (x1 - x0) * k, y0 + (y1 - y0) * k];
    }
    remaining -= lengths[index];
  }
  return PHI_CRADLE;
}

/** Suavização de partida e chegada do trenó (sem solavancos). */
function ease(t: number): number {
  return t < 0.5 ? 2 * t * t : 1 - ((-2 * t + 2) ** 2) / 2;
}

/**
 * Cena da tecnologia com relógio local só durante as janelas do evento. Fora delas (ou em pausa)
 * nenhum temporizador roda. `smooth` usa quadros de animação; sem ele, a troca é discreta.
 */
export function usePhiTechScene(state: SessionState, paused: boolean, smooth: boolean): PhiTechScene | null {
  const [, setTick] = useState(0);
  const live = phiSceneHasWindow(phiTechScene(state, Date.now())) && !paused;
  useEffect(() => {
    if (!live) return;
    let frame = 0;
    let timer = 0;
    let last = 0;
    if (smooth && typeof window.requestAnimationFrame === "function") {
      const loop = (time: number) => {
        if (time - last >= 33) { last = time; setTick((value) => value + 1); }
        frame = window.requestAnimationFrame(loop);
      };
      frame = window.requestAnimationFrame(loop);
    } else timer = window.setInterval(() => setTick((value) => value + 1), 250);
    return () => { window.cancelAnimationFrame?.(frame); window.clearInterval(timer); };
  }, [live, smooth, state]);
  return phiTechScene(state, Date.now());
}

/* ------------------------------------------------------------------ peças */

/** Módulo alienígena: casco facetado escuro, núcleo frio e anel de luzes no vocabulário do Selo. */
function Module({ at, z = 0, lit, pulsing, seated }: { at: [number, number]; z?: number; lit: boolean; pulsing?: boolean; seated?: boolean }) {
  const [cx, cy] = P(at[0], at[1], z + 40);
  const k = 1.7;
  const shell = ([[-30, -2], [-18, -20], [12, -24], [32, -6], [26, 16], [-6, 22], [-28, 14]] as const).map(([x, y]) => [x * k, y * k] as const);
  // Anel de luzes no ângulo áureo: o mesmo vocabulário do tradutor no peito de Phi.
  const lamps = Array.from({ length: 6 }, (_, index) => {
    const a = index * 2.39996;
    return [Math.cos(a) * 17 * k, Math.sin(a) * 9.5 * k] as const;
  });
  return (
    <g className={`phi-module${seated ? " phi-module--seated" : ""}`} data-phi-module={seated ? "acoplado" : lit ? "ativo" : "lacrado"}>
      <ellipse cx={cx} cy={cy + 46} rx={48} ry={13} fill="#000" opacity={0.45} />
      <polygon points={shell.map(([x, y]) => `${(cx + x).toFixed(1)},${(cy + y).toFixed(1)}`).join(" ")} fill="#1D2329" stroke={lit ? "#7FB6C4" : "#0A0D10"} strokeWidth={3} strokeLinejoin="round" />
      <polygon points={[[-18, -20], [12, -24], [32, -6], [4, -6]].map(([x, y]) => `${(cx + x * k).toFixed(1)},${(cy + y * k).toFixed(1)}`).join(" ")} fill="#3A4652" />
      <ellipse cx={cx + 1} cy={cy - 1} rx={11 * k} ry={8 * k} fill={lit ? PHI_LIGHT : "#2C3A42"} stroke="#0A0D10" strokeWidth={2} className={lit ? "phi-module__core" : undefined} />
      {lamps.map(([x, y], index) => (
        <circle key={index} cx={cx + x} cy={cy + y} r={4} fill={lit ? PHI_LIGHT : "#26313A"} className={pulsing ? "phi-pulse" : undefined} style={pulsing ? { animationDelay: `${index * 0.4}s` } : undefined} />
      ))}
    </g>
  );
}

/** Base da maleta de transporte: equipamento de carga industrial, usado. */
function CaseBase() {
  const [x, y] = PHI_CASE;
  return (
    <g className="phi-case-base">
      <Box x0={x - 62} y0={y - 42} x1={x + 62} y1={y + 42} z1={22} top="#3C4034" front="#2B2E25" side="#23261F" />
      <Poly p={[P(x - 62, y + 42, 3), P(x + 62, y + 42, 3), P(x + 62, y + 42, 12), P(x - 62, y + 42, 12)]} fill="url(#hv-hazard)" opacity={0.9} />
    </g>
  );
}

/**
 * Tampa transparente com selo físico (abraçadeiras e fita de lacre) e luz de espera: o módulo fica
 * visível, mas lacrado. Depois da contenção a tampa é erguida e a fita sai.
 */
function CaseCover({ open, sealed, waitLight }: { open: boolean; sealed: boolean; waitLight: boolean }) {
  const [x, y] = PHI_CASE;
  const [lx, ly] = P(x - 48, y + 44, 30);
  const z0 = open ? 96 : 22;
  const z1 = open ? 118 : 92;
  return (
    <g className={`phi-case phi-case--${open ? "aberta" : "lacrada"}`} data-phi-case={open ? "aberta" : "lacrada"}>
      <Box x0={x - 64} y0={y - 44} x1={x + 64} y1={y + 44} z0={z0} z1={z1} top="rgba(159,216,232,.16)" front="rgba(159,216,232,.22)" side="rgba(159,216,232,.14)" stroke="#BFE6F2" sw={2} />
      {[x - 40, x + 40].map((cx) => (
        <Poly key={cx} p={[P(cx - 7, y + 45, 8), P(cx + 7, y + 45, 8), P(cx + 7, y + 45, open ? 22 : 94), P(cx - 7, y + 45, open ? 22 : 94)]} fill={open ? "#6E7A62" : "#C9D0B0"} stroke={COL.ink} sw={1.2} />
      ))}
      {!open && <FloorRect x0={x - 65} y0={y - 7} x1={x + 65} y1={y + 7} z={92.5} fill={sealed ? COL.crit : COL.warn} opacity={0.95} />}
      <circle cx={lx} cy={ly} r={10} fill={open ? COL.ok : AMBER} stroke={COL.ink} strokeWidth={1.5} className={waitLight ? "lamp-breath" : undefined} />
    </g>
  );
}

/** Berço de acoplamento: base isolada, dois emissores de carga e trava. */
function Cradle({ live, charged }: { live: boolean; charged: boolean }) {
  const [x, y] = PHI_CRADLE;
  return (
    <g className={`phi-cradle${charged ? " phi-cradle--carregado" : ""}`} data-phi-cradle={charged ? "carregado" : live ? "pronto" : "inativo"}>
      <FloorRect x0={x - 96} y0={y - 50} x1={x + 96} y1={y + 50} fill="url(#hv-hazard)" opacity={0.5} />
      <Box x0={x - 62} y0={y - 34} x1={x + 62} y1={y + 34} z1={14} top="#2E2A22" front="#221F19" side="#1C1914" />
      {[x - 80, x + 80].map((ex) => {
        const [bx, by] = P(ex, y - 6, 14);
        const [tx, ty] = P(ex, y - 6, 84);
        return (
          <g key={ex}>
            <line x1={bx} y1={by} x2={tx} y2={ty} stroke="#5C5141" strokeWidth={12} strokeLinecap="round" />
            {[24, 40, 56, 72].map((z) => { const [rx, ry] = P(ex, y - 6, z); return <ellipse key={z} cx={rx} cy={ry} rx={10} ry={4} fill="none" stroke={charged ? AMBER : "#8A7A5C"} strokeWidth={3} className={charged ? "glow-steady" : undefined} />; })}
            <circle cx={tx} cy={ty} r={8} fill={charged ? AMBER : live ? "#7A6A48" : "#3A3328"} stroke={COL.ink} strokeWidth={2} />
            {charged && (() => {
              // Braço de travamento: liga fisicamente o emissor ao casco do módulo.
              const [mx, my] = P(x + (ex < x ? -30 : 30), y, 54);
              return <line x1={tx} y1={ty} x2={mx} y2={my} stroke={AMBER} strokeWidth={6} strokeLinecap="round" />;
            })()}
          </g>
        );
      })}
    </g>
  );
}

/* ------------------------------------------------------------------ camadas */

/** Rota segura e cabo no piso (desenhados por baixo da tripulação). */
export function PhiTechFloor({ state, paused, animate }: { state: SessionState; paused: boolean; animate: boolean }) {
  const scene = usePhiTechScene(state, paused, false);
  if (!scene) return null;
  const routeOn = scene.stage === "contida" || scene.stage === "transferencia";
  const routeTrace = scene.stage === "decodificando";
  const cableLaid = scene.stage === "acoplando" || scene.stage === "acoplado";
  const charging = scene.stage === "acoplado" && scene.elapsedMs !== null && scene.elapsedMs < PHI_INTEGRATION_MS;
  // A rota acende do começo ao fim durante a contenção; em movimento reduzido já aparece inteira.
  const drawIn = scene.stage === "contida" && animate ? { animationDelay: `-${scene.elapsedMs ?? 0}ms`, animationDuration: `${PHI_CONTAIN_MS}ms` } : undefined;
  return (
    <g className={`layer-phi-tech-floor phi-tech--${scene.stage}`}>
      {(routeOn || routeTrace) && (
        <g className="phi-route" data-phi-route={routeOn ? "acesa" : "rastro"} opacity={routeOn ? 1 : 0.35}>
          <path d={pathOf(PHI_ROUTE, 1)} fill="none" stroke="#000" strokeWidth={26} strokeLinejoin="round" opacity={0.35} />
          <path d={pathOf(PHI_ROUTE, 1)} fill="none" stroke={AMBER} strokeWidth={10} strokeDasharray="34 18" strokeLinejoin="round" pathLength={1000} className={drawIn ? "phi-route-draw" : undefined} style={drawIn} />
          {/* setas de sentido no piso: quarentena → Energia */}
          {[0.18, 0.42, 0.66, 0.88].map((t) => {
            const [ax, ay] = alongRoute(t);
            const [bx, by] = alongRoute(t + 0.012);
            const [sx, sy] = P(ax, ay, 1);
            const [ex, ey] = P(bx, by, 1);
            const angle = (Math.atan2(ey - sy, ex - sx) * 180) / Math.PI;
            return <path key={t} d="M -16 -12 L 10 0 L -16 12 Z" fill={AMBER} transform={`translate(${sx} ${sy}) rotate(${angle})`} />;
          })}
        </g>
      )}
      {cableLaid && (
        <g className={`phi-cable${scene.stage === "acoplado" ? " phi-cable--energizado" : ""}`} data-phi-cable={scene.stage === "acoplado" ? "energizado" : "desligado"}>
          <path d={cablePath()} fill="none" stroke={COL.ink} strokeWidth={13} strokeLinecap="round" strokeLinejoin="round" />
          <path d={cablePath()} fill="none" stroke={scene.stage === "acoplado" ? AMBER : "#7A7062"} strokeWidth={7} strokeDasharray={scene.stage === "acoplado" ? undefined : "18 10"} strokeLinecap="round" strokeLinejoin="round" />
          {charging && animate && !paused && <path d={cablePath()} fill="none" stroke="#FFF1C9" strokeWidth={7} strokeLinecap="round" strokeDasharray="60 940" pathLength={1000} className="phi-cable-charge" style={{ animationDelay: `-${scene.elapsedMs}ms` }} />}
        </g>
      )}
    </g>
  );
}

/** Maleta, módulo, trenó, berço e emissores. */
export function PhiTechObjects({ state, paused, animate }: { state: SessionState; paused: boolean; animate: boolean }) {
  const scene = usePhiTechScene(state, paused, animate);
  if (!scene) return null;
  const { stage } = scene;
  const atCase = stage === "lacrada" || stage === "contida";
  const moving = stage === "transferencia";
  // Em movimento reduzido/econômico o módulo não percorre a rota: chega ao berço em um passo.
  const position: [number, number] = atCase ? PHI_CASE : moving && animate ? alongRoute(ease(scene.transfer)) : PHI_CRADLE;
  const seated = stage === "acoplado";
  const onCradle = !atCase && !(moving && animate);
  return (
    <g className={`layer-phi-tech phi-tech--${stage}`} data-phi-stage={stage}>
      <CaseBase />
      <Cradle live={stage === "acoplando" || seated} charged={seated} />
      {moving && animate && (() => {
        // Trenó de carga autônomo: ninguém de outro setor carrega o módulo.
        const [x, y] = position;
        return <g className="phi-sled"><FloorEllipse cx={x} cy={y} rx={46} ry={34} fill="#14110D" opacity={0.85} stroke={AMBER} sw={3} /><FloorEllipse cx={x} cy={y} rx={30} ry={22} fill={AMBER} opacity={0.18} /></g>;
      })()}
      <Module at={position} z={atCase ? 22 : onCradle ? 14 : 2} lit={stage !== "lacrada"} pulsing={stage === "decodificando" && animate && !paused} seated={seated} />
      <CaseCover open={stage !== "lacrada"} sealed={scene.quarantineSealed} waitLight={stage === "lacrada"} />
    </g>
  );
}

function Tag({ at, lines, tone, big = false }: { at: Pt; lines: string[]; tone: "amber" | "ok" | "shield" | "wait"; big?: boolean }) {
  const color = tone === "ok" ? COL.ok : tone === "shield" ? "#8FD3FF" : tone === "wait" ? "#C9D2DE" : AMBER;
  const size = big ? 44 : 28;
  const width = Math.max(...lines.map((line) => line.length)) * size * 0.62 + 40;
  const height = lines.length * (size + 10) + 18;
  return (
    <g className="phi-tag" transform={`translate(${at[0]} ${at[1]})`}>
      <rect x={-width / 2} y={-height} width={width} height={height} rx={6} fill="#0B0E13" opacity={0.92} stroke={color} strokeWidth={big ? 4 : 3} />
      <rect x={-width / 2} y={-height} width={10} height={height} fill={color} />
      <text x={-width / 2 + 26} y={-height + size + 4} fontSize={size} fontWeight={800} fill={color} className="map-decal">
        {lines.map((line, index) => <tspan key={line} x={-width / 2 + 26} dy={index === 0 ? 0 : size + 10}>{line}</tspan>)}
      </text>
    </g>
  );
}

/** Rótulos diegéticos e marcas de bônus, por cima do mapa. */
export function PhiTechTags({ state, paused }: { state: SessionState; paused: boolean }) {
  const scene = usePhiTechScene(state, paused, false);
  if (!scene) return null;
  const { stage } = scene;
  // Entre a cápsula de Phi e a maleta, sem cobrir nenhum dos dois.
  const caseTag = P(PHI_CASE[0], PHI_CASE[1] - 42, 96);
  // Sobre o corredor norte, à direita da porta de Energia: não cobre o berço nem as placas.
  const energyTag = P(2800, 715, 0);
  const lines: Record<typeof stage, string[]> = {
    lacrada: ["MÓDULO PHI · LACRADO"],
    contida: ["CONTENÇÃO CONCLUÍDA"],
    transferencia: ["TRANSFERÊNCIA AUTORIZADA", "MÓDULO A CAMINHO DE ENERGIA"],
    decodificando: ["ENERGIA · MÓDULO PHI", "1/2 DECODIFICAR PULSOS"],
    acoplando: ["PADRÃO DECODIFICADO", "2/2 ACOPLAR AO HELIOS"],
    acoplado: ["MÓDULO ACOPLADO", "ESCUDO HELIOS ALIMENTADO"],
  };
  const showBonus = stage === "acoplado" && scene.elapsedMs !== null && scene.elapsedMs >= PHI_DOME_DELAY_MS && scene.elapsedMs < PHI_DOME_DELAY_MS + PHI_BONUS_TAG_MS;
  const atQuarantine = stage === "lacrada" || stage === "contida";
  const settled = stage === "acoplado" && (scene.elapsedMs ?? Infinity) >= PHI_INTEGRATION_MS;
  return (
    <g className={`layer-phi-tags phi-tech--${stage}`}>
      {!settled && !showBonus && <Tag at={atQuarantine ? caseTag : energyTag} lines={lines[stage]} tone={stage === "lacrada" ? "wait" : stage === "acoplado" ? "ok" : "amber"} />}
      {showBonus && (
        <g className="phi-bonus" data-phi-bonus="visivel">
          {/* tempo na sala que integrou o módulo; escudo junto do projetor Helios que recebeu a carga */}
          <Tag at={energyTag} lines={["+120 s"]} tone="ok" big />
          <Tag at={[P(1825, -60, 40)[0], P(1825, -60, 40)[1] + 92]} lines={["ESCUDO +25"]} tone="shield" big />
        </g>
      )}
    </g>
  );
}

/** Contorno âmbar da sala de Energia enquanto o setor trabalha com o módulo (os demais setores seguem legíveis). */
export function EnergyFocus({ active }: { active: boolean }) {
  if (!active) return null;
  const room = ZONES.energy.rooms[0];
  const outline = [P(room.x0, room.y0, room.h), P(room.x1, room.y0, room.h), P(room.x1, room.y1, 0), P(room.x0, room.y1, 0)];
  return (
    <g className="energy-focus" data-energy-focus="ativo">
      <polygon points={pts(outline)} fill="none" stroke={AMBER} strokeWidth={14} opacity={0.22} strokeLinejoin="round" />
      <polygon points={pts(outline)} fill="none" stroke={AMBER} strokeWidth={5} strokeLinejoin="round" />
    </g>
  );
}

/** Momento da cúpula na janela da integração: nasce com o som da carga do escudo. */
export function useDomeBirth(state: SessionState, paused: boolean): { visible: boolean; risingMs: number | null } {
  const scene = usePhiTechScene(state, paused, false);
  if (!scene || scene.stage !== "acoplado" || scene.elapsedMs === null) return { visible: true, risingMs: null };
  if (scene.elapsedMs < PHI_DOME_DELAY_MS) return { visible: false, risingMs: null };
  const rising = scene.elapsedMs - PHI_DOME_DELAY_MS;
  return { visible: true, risingMs: rising < 2000 ? rising : null };
}

