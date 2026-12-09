import type { SectorId, SessionState } from "../../../domain";
import { POOL } from "./art/rooms";
import { Box, COL, FloorEllipse, FloorRect, Line3, Pipe, Poly } from "./art/prim";
import { SECTOR_COLOR, WAVE_TIMELINE } from "./Crew";
import { DOORS, STATIONS, ZONES, type ZoneId } from "./layout";
import type { MapEffect } from "./mapEvents";
import type { PhiStage, StormStage, ZoneView } from "./mapState";
import { floorMatrix, P, pts, type Pt } from "./projection";

/* Camadas vivas do mapa. Toda animação usa classes CSS (`map.css`), que param com
   pausa pedagógica, modo econômico e movimento reduzido. */

const SECTOR_SET = new Set<string>(["life_support", "energy", "biohabitat", "communications"]);

function roomFloor(zone: ZoneId): Array<{ x0: number; y0: number; x1: number; y1: number; h: number }> {
  return ZONES[zone].rooms;
}

/* ------------------------------------------------------------------ piso: luz e estado */

const STATUS_FILL: Partial<Record<ZoneView["status"], string>> = {
  critico: "url(#hv-state-crit)",
  falha: "url(#hv-state-crit)",
  atencao: "url(#hv-state-warn)",
  vazio: "url(#hv-state-off)",
  quarentena: "url(#hv-contam)",
};

/** Poças de luz do teto e padrões de estado no piso (desenhados por baixo da mobília). */
export function FloorStates({ views, storm, dark, outcome }: { views: ZoneView[]; storm: StormStage; dark: boolean; outcome: "STABLE" | "CRITICAL" | null }) {
  return (
    <g className="layer-floor-states">
      {views.map((view) => {
        const sector = SECTOR_SET.has(view.id);
        const tint = sector ? SECTOR_COLOR[view.id as SectorId] : view.id === "nucleo" ? COL.core : COL.ivory;
        const quiet = storm !== "prevista" && ["dormitorio", "refeitorio", "bar", "piscina"].includes(view.id);
        return roomFloor(view.id).map((room, index) => {
          const cx = (room.x0 + room.x1) / 2;
          const cy = (room.y0 + room.y1) / 2;
          const pattern = STATUS_FILL[view.status];
          return (
            <g key={`${view.id}${index}`} className={`floor-state floor-state--${view.status}`} data-zone={view.id}>
              {!dark && !quiet && <FloorEllipse cx={cx} cy={cy} rx={(room.x1 - room.x0) * 0.42} ry={(room.y1 - room.y0) * 0.42} fill="url(#hv-room-light)" opacity={view.status === "vazio" ? 0.12 : 0.34} className={view.status === "critico" ? "pulse-fast" : "lamp-breath"} />}
              {sector && !dark && <FloorRect x0={room.x0 + 12} y0={room.y1 - 18} x1={room.x1 - 12} y1={room.y1 - 8} fill={view.status === "critico" || view.status === "falha" ? COL.crit : view.status === "atencao" ? COL.warn : view.status === "restaurado" ? COL.ok : tint} opacity={view.status === "vazio" ? 0.25 : 0.8} className={view.status === "atencao" || view.status === "critico" ? "blink" : undefined} />}
              {pattern && <FloorRect x0={room.x0} y0={room.y0} x1={room.x1} y1={room.y1} fill={pattern} opacity={view.status === "vazio" ? 0.55 : 0.5} className={view.status === "critico" ? "pulse-fast" : undefined} />}
              {view.status === "restaurado" && <FloorRect x0={room.x0} y0={room.y0} x1={room.x1} y1={room.y1} fill={COL.ok} opacity={0.07} />}
              {outcome && sector && <FloorRect x0={room.x0} y0={room.y0} x1={room.x1} y1={room.y1} fill={outcome === "STABLE" ? COL.ok : COL.crit} opacity={0.06} />}
            </g>
          );
        });
      })}
    </g>
  );
}

/* ------------------------------------------------------------------ portas e eclusas */

type DoorState = "aberta" | "ciclo" | "selada";

function doorState(door: (typeof DOORS)[number], storm: StormStage, phi: PhiStage): DoorState {
  if (phi === "acolhido" && (door.zone === "enfermaria" || door.id === "doca-n")) return "selada";
  if (door.id === "doca-n") return phi === "aproximacao" || phi === "votacao" || phi === "hipatia" ? "ciclo" : "selada";
  if (door.kind === "eclusa") return storm === "prevista" ? "aberta" : "ciclo";
  return "aberta";
}

const DOOR_COLOR: Record<DoorState, string> = { aberta: "#7FE0A8", ciclo: COL.warn, selada: COL.crit };

export function Doors({ storm, phi }: { storm: StormStage; phi: PhiStage }) {
  return (
    <g className="layer-doors">
      {DOORS.map((door) => {
        const room = ZONES[door.zone].rooms[door.room];
        const state = doorState(door, storm, phi);
        const t = 22;
        const rect = door.side === "n" ? { x0: door.a, x1: door.b, y0: room.y0 - t / 2, y1: room.y0 + t / 2 }
          : door.side === "s" ? { x0: door.a, x1: door.b, y0: room.y1 - t / 2, y1: room.y1 + t / 2 }
          : door.side === "w" ? { x0: room.x0 - t / 2, x1: room.x0 + t / 2, y0: door.a, y1: door.b }
          : { x0: room.x1 - t / 2, x1: room.x1 + t / 2, y0: door.a, y1: door.b };
        const [lx, ly] = P((rect.x0 + rect.x1) / 2, (rect.y0 + rect.y1) / 2, door.side === "s" ? 30 : 92);
        return (
          <g key={door.id} className={`door door--${state}`} data-door={door.id} data-state={state}>
            <FloorRect {...rect} fill={state === "selada" ? "url(#hv-state-crit)" : state === "ciclo" ? "url(#hv-hazard)" : "#2B3A33"} opacity={state === "aberta" ? 0.75 : 0.95} stroke={DOOR_COLOR[state]} sw={2} />
            <circle cx={lx} cy={ly} r={7} fill={DOOR_COLOR[state]} className={state === "ciclo" ? "blink" : undefined} />
          </g>
        );
      })}
    </g>
  );
}

/* ------------------------------------------------------------------ máquinas vivas */

function Screen({ at, w, h, color, className = "" }: { at: Pt; w: number; h: number; color: string; className?: string }) {
  const [x, y] = at;
  return (
    <g className={`screen ${className}`}>
      <rect x={x} y={y} width={w} height={h} fill="#081018" stroke={color} strokeWidth={1.5} opacity={0.95} />
      <rect x={x + 4} y={y + h * 0.55} width={w - 8} height={2} fill={color} opacity={0.6} className="scan" />
      {[0.2, 0.42, 0.64].map((k, i) => <rect key={k} x={x + 5} y={y + h * k} width={(w - 10) * (0.35 + ((i * 37) % 50) / 100)} height={Math.max(2, h * 0.08)} fill={color} opacity={0.75} className={i === 1 ? "flick" : undefined} />)}
    </g>
  );
}

const SCREENS: Array<{ at: Pt; w: number; h: number; zone: ZoneId }> = [
  ...[1640, 1780, 1910].map((x) => ({ at: P(x + 14, 256, 70), w: 74, h: 24, zone: "nucleo" as ZoneId })),
  ...[700, 830, 960, 1090].map((x) => ({ at: P(x + 6, 50, 94), w: 96, h: 14, zone: "biohabitat" as ZoneId })),
  { at: P(2135, 50, 118), w: 140, h: 60, zone: "communications" },
  { at: P(2655, 50, 118), w: 160, h: 60, zone: "communications" },
  { at: P(640, 750, 90), w: 240, h: 44, zone: "life_support" },
  ...[[1250, 760], [1920, 760], [1250, 1210], [1920, 1210]].map(([x, y]) => ({ at: P(x + 12, y + 60, 64), w: 52, h: 16, zone: "nucleo" as ZoneId })),
];

export function Screens({ views, dark }: { views: ZoneView[]; dark: boolean }) {
  const status = new Map(views.map((view) => [view.id, view]));
  return (
    <g className="layer-screens">
      {SCREENS.map((screen, index) => {
        const view = status.get(screen.zone);
        const color = dark ? "#2A1012" : view?.status === "critico" ? COL.crit : view?.status === "atencao" ? COL.warn : SECTOR_SET.has(screen.zone) ? SECTOR_COLOR[screen.zone as SectorId] : COL.core;
        return <Screen key={index} at={screen.at} w={screen.w} h={screen.h} color={color} className={view?.status === "vazio" ? "screen--idle" : ""} />;
      })}
    </g>
  );
}

/** Cápsula do núcleo: borbulha e pulsa conforme a energia. */
export function CoreCapsule({ energy, dark, waveMs }: { energy: number; dark: boolean; waveMs: number | null }) {
  const cx = 1625;
  const cy = 1010;
  const low = energy <= 25;
  const [bx, by] = P(cx, cy, 0);
  const [tx, ty] = P(cx, cy, 170);
  const r = 62;
  const color = dark ? "#3A1A1A" : low ? COL.crit : COL.core;
  const rebooting = waveMs !== null && waveMs >= WAVE_TIMELINE.reboot && waveMs < WAVE_TIMELINE.clockStart;
  return (
    <g className={`core${low ? " core--low" : ""}${rebooting ? " core--reboot" : ""}`}>
      <FloorEllipse cx={cx} cy={cy} rx={150} ry={150} fill="url(#hv-core-glow)" opacity={dark ? 0.1 : 0.75} className="core-pulse" />
      <ellipse cx={bx} cy={by} rx={r + 18} ry={(r + 18) * 0.8} fill="#2A2E37" stroke={COL.ink} strokeWidth={2} />
      <rect x={bx - r} y={ty} width={r * 2} height={by - ty} fill="url(#hv-core-fluid)" opacity={dark ? 0.25 : 0.9} />
      <rect x={bx - r} y={ty} width={r * 2} height={by - ty} fill={color} opacity={dark ? 0.05 : 0.18} className="core-pulse" />
      {!dark && [0, 1, 2, 3, 4, 5].map((i) => <circle key={i} cx={bx - 34 + i * 14} cy={by - 20} r={4 + (i % 3)} fill="#F4FFD8" opacity={0.7} className={`bubble bubble--${i % 3}`} style={{ animationDelay: `${i * 0.37}s` }} />)}
      <ellipse cx={tx} cy={ty} rx={r} ry={r * 0.8} fill="#9FD8E8" opacity={0.25} stroke="#CFE9F2" strokeWidth={2} />
      <ellipse cx={bx} cy={by} rx={r} ry={r * 0.8} fill="none" stroke="#CFE9F2" strokeWidth={2} opacity={0.6} />
      <line x1={bx - r} y1={by} x2={tx - r} y2={ty} stroke="#CFE9F2" strokeWidth={2} opacity={0.6} />
      <line x1={bx + r} y1={by} x2={tx + r} y2={ty} stroke="#CFE9F2" strokeWidth={2} opacity={0.6} />
      <ellipse cx={tx} cy={ty} rx={r + 10} ry={(r + 10) * 0.8} fill="none" stroke="#59606D" strokeWidth={10} />
      {[0, 1, 2].map((i) => {
        const angle = -0.6 + i * 0.6;
        const [ex, ey] = P(cx + Math.cos(angle) * 330, cy + Math.sin(angle) * 0 + (i - 1) * 30, 3);
        return <line key={i} x1={bx} y1={by} x2={ex} y2={ey} stroke={color} strokeWidth={5} opacity={dark ? 0.15 : 0.5} strokeDasharray="14 18" className="flow" />;
      })}
    </g>
  );
}

/** Radar de Comunicação: varredura contínua e contato externo. */
export type RadarMode = "desligado" | "busca" | "deteccao" | "restaurado";

/** Estado visual do radar, lido só do que já existe: apagão/falha, contato de Phi e radar restaurado. */
export function radarMode({ phi, dark, commsStatus, restored }: { phi: PhiStage; dark: boolean; commsStatus: string | undefined; restored: boolean }): RadarMode {
  if (dark || commsStatus === "falha" || commsStatus === "vazio") return "desligado";
  if (phi === "detectado" || phi === "aproximacao" || phi === "votacao" || phi === "hipatia") return "deteccao";
  return restored ? "restaurado" : "busca";
}

/*
 * Console de radar (D06B). A tela fica num painel inclinado para trás cuja normal aponta para a
 * câmera: com o pequeno deslocamento lateral que compensa o cisalhamento da projeção, o painel
 * vira um retângulo exato na tela e o círculo do radar fica perfeitamente simétrico. A varredura
 * gira em torno do mesmo centro geométrico da tela. Referências: consoles com capuz e botoeiras de
 * Alien (sala de controle e cockpit), aviso operacional curto de Alien Isolation e leitura de
 * trajetória do mapa holográfico de Dead Space.
 */
const RADAR = { x0: 2362, x1: 2578, yFront: 380, zDesk: 56, k: 190 } as const;

export function Radar({ mode, contactFlash, docked }: { mode: RadarMode; contactFlash: boolean; docked: boolean }) {
  const { x0, x1, yFront, zDesk, k } = RADAR;
  const dx = 0.128 * k;
  const yTop = yFront - 0.8 * k;
  const zTop = zDesk + 0.6 * k;
  const bl = P(x0, yFront, zDesk);
  const br = P(x1, yFront, zDesk);
  const tr = P(x1 + dx, yTop, zTop);
  const tl = P(x0 + dx, yTop, zTop);
  const cx = (bl[0] + br[0]) / 2;
  const cy = (bl[1] + tl[1]) / 2 - 6;
  const r = 78;
  const on = mode !== "desligado";
  const lamp = mode === "deteccao" ? COL.crit : mode === "restaurado" ? "#7FE0A8" : mode === "busca" ? "#FFB23A" : "#5A2A30";
  const phosphor = "#B7A6FF";
  const readout = mode === "busca" ? "VARREDURA" : mode === "deteccao" ? "CONTATO" : mode === "restaurado" ? "RESTAURADO" : "";
  // contato da Épsilon-21 a noroeste (lado da doca), com trajetória até a base (centro)
  const ship: Pt = [cx - 50, cy - 34];
  const trail: Pt[] = [[cx - 66, cy - 46], [cx - 60, cy - 41.5]];
  return (
    <g className={`radar radar--${mode}`} data-radar={mode}>
      {/* fixação: chumbadores no piso e eletroduto até a parede norte */}
      <Pipe path={[[2470, 236], [2470, 52]]} z={4} stroke="#4A4270" sw={8} />
      {[[2356, 244], [2584, 244], [2356, 388], [2584, 388]].map(([fx, fy]) => <FloorEllipse key={`${fx}${fy}`} cx={fx} cy={fy} rx={7} ry={6} z={0.5} fill="#8E98A6" stroke={COL.ink} sw={1} />)}
      {/* pedestal com botoeira frontal */}
      <Box x0={2350} y0={236} x1={2590} y1={392} z1={zDesk} top="#2E2945" front="#231F36" side="#1C192C" sw={2} />
      <Poly p={[P(2350, 392, 8), P(2590, 392, 8), P(2590, 392, 0), P(2350, 392, 0)]} fill="#14121F" />
      {[0, 1, 2, 3, 4, 5].map((n) => <Line3 key={n} a={[2366 + n * 9, 392, 18]} b={[2366 + n * 9, 392, 44]} stroke="#3B355A" sw={4} />)}
      {[2440, 2470, 2500].map((kx, n) => <circle key={kx} cx={P(kx, 392, 38)[0]} cy={P(kx, 392, 38)[1]} r={7} fill="#2B2640" stroke={n === 1 ? phosphor : "#7C66D6"} strokeWidth={2} />)}
      {[2540, 2556, 2572].map((kx) => <rect key={kx} x={P(kx, 392, 44)[0] - 3} y={P(kx, 392, 44)[1]} width={6} height={12} fill="#9AA3B2" stroke={COL.ink} strokeWidth={1} />)}
      <rect x={P(2425, 392, 18)[0] - 4} y={P(2425, 392, 18)[1] - 13} width={98} height={17} fill="#0B0A13" stroke="#7C66D6" strokeWidth={1.2} />
      <text x={P(2425, 392, 18)[0] + 45} y={P(2425, 392, 18)[1]} textAnchor="middle" fontSize={11.5} fontWeight={800} fill="#CFC7FF" className="map-decal">RADAR · NAV-2</text>
      {/* capuz: lateral visível, painel inclinado e viseira */}
      <Poly p={[bl, tl, P(x0 + dx, yTop, zDesk)]} fill="#1C192C" stroke={COL.ink} sw={2} />
      <Poly p={[bl, br, tr, tl]} fill="#262238" stroke={COL.ink} sw={2.5} />
      <Box x0={x0 + dx - 8} y0={yTop - 16} x1={x1 + dx + 8} y1={yTop + 6} z0={zTop - 4} z1={zTop + 8} top="#3A3456" front="#2B2640" side="#241F38" sw={1.5} />
      {[bl, br, tr, tl].map(([bx, by], n) => <circle key={n} cx={bx + (n === 0 || n === 3 ? 12 : -12)} cy={by + (n < 2 ? -12 : 12)} r={4} fill="#8E98A6" stroke={COL.ink} strokeWidth={1} />)}
      <circle cx={tr[0] - 26} cy={tr[1] + 22} r={7} fill={lamp} stroke={COL.ink} strokeWidth={1.5} className={mode === "deteccao" ? "blip" : undefined} />
      {/* tela circular: aro, vidro e grade de rumo, tudo no mesmo centro */}
      <circle cx={cx} cy={cy} r={r + 12} fill="#14121F" stroke="#4A4270" strokeWidth={3} />
      <circle cx={cx} cy={cy} r={r} fill={on ? "#07060F" : "#0B0A10"} stroke={on ? phosphor : "#2C2840"} strokeWidth={2} />
      {on && (
        <g className="radar-grid">
          {[26, 52].map((rr) => <circle key={rr} cx={cx} cy={cy} r={rr} fill="none" stroke="#7C66D6" strokeWidth={1.3} opacity={0.6} />)}
          <line x1={cx - r} y1={cy} x2={cx + r} y2={cy} stroke="#7C66D6" strokeWidth={1} opacity={0.5} />
          <line x1={cx} y1={cy - r} x2={cx} y2={cy + r} stroke="#7C66D6" strokeWidth={1} opacity={0.5} />
          {Array.from({ length: 12 }, (_, n) => n * 30).map((deg) => {
            const a = (deg * Math.PI) / 180;
            return <line key={deg} x1={cx + Math.cos(a) * (r - 7)} y1={cy + Math.sin(a) * (r - 7)} x2={cx + Math.cos(a) * r} y2={cy + Math.sin(a) * r} stroke={phosphor} strokeWidth={1.5} />;
          })}
          <circle cx={cx} cy={cy} r={3} fill={phosphor} />
        </g>
      )}
      {on && (
        <g className="radar-sweep" style={{ transformOrigin: `${cx}px ${cy}px` }}>
          <path d={`M${cx} ${cy} L${cx + r} ${cy} A${r} ${r} 0 0 0 ${cx + r * Math.cos(Math.PI / 4)} ${cy - r * Math.sin(Math.PI / 4)} Z`} fill={COL.comms} opacity={0.3} />
          <line x1={cx} y1={cy} x2={cx + r} y2={cy} stroke="#E4DCFF" strokeWidth={2} />
        </g>
      )}
      {mode === "deteccao" && (
        <g className="radar-contact" data-radar-contato="epsilon-21">
          {trail.map(([tx, ty], n) => <circle key={n} cx={tx} cy={ty} r={3} fill={COL.crit} opacity={0.35 + n * 0.2} />)}
          <line x1={ship[0] + 6} y1={ship[1] + 4} x2={cx - 12} y2={cy - 8} stroke={COL.crit} strokeWidth={2} strokeDasharray="5 4" />
          <path d={`M${cx - 12} ${cy - 8} l -9 -1 l 4 -7 Z`} fill={COL.crit} />
          <circle cx={ship[0]} cy={ship[1]} r={6} fill={COL.crit} className={contactFlash ? "blip blip--strong" : "blip"} />
          <circle cx={ship[0]} cy={ship[1]} r={14} fill="none" stroke={COL.crit} strokeWidth={2} className="ping" />
          <text x={ship[0] + 4} y={ship[1] - 12} fontSize={13} fontWeight={800} fill="#FFC9CD" className="map-decal">Ε-21</text>
        </g>
      )}
      {mode === "restaurado" && docked && (
        <g data-radar-contato="acoplada">
          <rect x={cx - 40} y={cy - 26} width={9} height={9} fill="none" stroke="#7FE0A8" strokeWidth={2} />
          <text x={cx - 28} y={cy - 28} fontSize={11} fontWeight={800} fill="#BFF3D8" className="map-decal">Ε-21 ACOPLADA</text>
        </g>
      )}
      {readout && <text x={cx} y={cy + r - 16} textAnchor="middle" fontSize={11} fontWeight={800} letterSpacing={1.5} fill={mode === "deteccao" ? "#FFC9CD" : "#D9CCFF"} className="map-decal">{readout}</text>}
      {/* reflexo fixo do vidro (não gira) */}
      <path d={`M${cx - r * 0.72} ${cy - r * 0.42} A${r * 0.86} ${r * 0.86} 0 0 1 ${cx - r * 0.1} ${cy - r * 0.84}`} fill="none" stroke="#FFFFFF" strokeWidth={4} opacity={on ? 0.1 : 0.16} strokeLinecap="round" />
    </g>
  );
}

/** Fluidos: água no Suporte à Vida, irrigação no Bio, corrente nos cabos de Energia. */
export function Flows({ views, dark }: { views: ZoneView[]; dark: boolean }) {
  if (dark) return null;
  const off = new Set(views.filter((view) => view.status === "vazio" || view.status === "critico").map((view) => view.id));
  const line = (path: Array<[number, number]>, z: number) => pts(path.map(([x, y]) => P(x, y, z)));
  return (
    <g className="layer-flows decor">
      {!off.has("life_support") && <polyline points={line([[300, 900], [300, 965], [900, 965], [900, 1110]], 30)} fill="none" stroke="#CFF6FF" strokeWidth={3} strokeDasharray="10 22" className="flow" />}
      {!off.has("biohabitat") && [90, 210, 330].map((y) => <polyline key={y} points={line([[690, y + 40], [1190, y + 40]], 38)} fill="none" stroke="#BFEFFF" strokeWidth={2} strokeDasharray="6 18" className="flow" />)}
      {!off.has("energy") && [0, 1, 2].map((bar) => <polyline key={bar} points={line([[2140, 1064 + bar * 16], [2720, 1064 + bar * 16]], 1)} fill="none" stroke="#FFE2A8" strokeWidth={2} strokeDasharray="8 30" className="flow flow--fast" />)}
      {!off.has("energy") && <polyline points={line([[2690, 880], [2690, 1060]], 4)} fill="none" stroke="#FFD08A" strokeWidth={2.5} strokeDasharray="8 20" className="flow" />}
    </g>
  );
}

/** Ventiladores do Suporte à Vida e das baterias de Energia. */
export function Fans({ dark }: { dark: boolean }) {
  const fans: Array<[number, number, number]> = [[1120, 815, 97], [1120, 1225, 97], [2690, 830, 119], [2810, 830, 119]];
  return (
    <g className="layer-fans decor">
      {fans.map(([x, y, z]) => (
        <g key={`${x}${y}`} transform={floorMatrix(z)}>
          <circle cx={x} cy={y} r={24} fill="#151A21" stroke="#8E98A6" strokeWidth={2} />
          <g className={dark ? undefined : "spin"} style={{ transformOrigin: `${x}px ${y}px` }}>
            {[0, 120, 240].map((a) => <path key={a} d={`M${x} ${y} l18 -5 a6 6 0 0 1 0 10 Z`} fill="#8E98A6" transform={`rotate(${a} ${x} ${y})`} />)}
          </g>
        </g>
      ))}
    </g>
  );
}

/** Água da piscina e luzes quentes do lazer. */
export function Leisure({ storm }: { storm: StormStage }) {
  const open = storm === "prevista";
  return (
    <g className="layer-leisure">
      {/* luz e cáusticas na lâmina d'água do tanque (recortadas pela borda da piscina) */}
      <g clipPath="url(#hv-pool-opening)">
        <g transform={floorMatrix(POOL.water)}>
          <rect x={POOL.x0} y={POOL.y0} width={POOL.x1 - POOL.x0} height={POOL.y1 - POOL.y0} fill="#2DA9C8" opacity={open ? 0.26 : 0.12} />
          <g className="caustics decor">
            {[0, 1, 2, 3].map((i) => <path key={i} d={`M${POOL.x0 + 10} ${POOL.y0 + 34 + i * 52} q 40 -14 80 0 t 80 0 t 80 0 t 60 0`} fill="none" stroke="#CFF6FF" strokeWidth={2} opacity={0.3} />)}
          </g>
        </g>
      </g>
      {[2230, 2450, 2670].map((x) => <FloorEllipse key={x} cx={x + 80} cy={1645} rx={120} ry={80} fill="url(#hv-lamp)" opacity={open ? 0.55 : 0.12} />)}
      {[1140, 1390].map((x) => <FloorEllipse key={x} cx={x} cy={1660} rx={200} ry={70} fill="url(#hv-lamp)" opacity={open ? 0.4 : 0.08} />)}
      <FloorEllipse cx={1960} cy={1500} rx={220} ry={60} fill="url(#hv-lamp)" opacity={open ? 0.45 : 0.1} />
    </g>
  );
}

/** Luz de estado em cada equipamento de posto, conforme a resposta mais recente do setor. */
export function StationLights({ views, effects, dark }: { views: ZoneView[]; effects: MapEffect[]; dark: boolean }) {
  const answers = effects.filter((effect): effect is Extract<MapEffect, { kind: "answer" }> => effect.kind === "answer");
  return (
    <g className="layer-station-lights">
      {views.filter((view) => SECTOR_SET.has(view.id)).map((view) => {
        const sectorId = view.id as SectorId;
        return STATIONS[sectorId].map((station, slot) => {
          const answer = answers.find((effect) => effect.sectorId === sectorId && effect.actorSlot === slot);
          const [x, y] = P(station.ex, station.ey, station.ez);
          const occupied = slot < view.crewVisible;
          const color = dark ? "#3A1418" : answer ? (answer.result === "correct" ? COL.ok : answer.result === "wrong" ? COL.warn : COL.crit) : view.status === "critico" || view.status === "falha" ? COL.crit : occupied ? SECTOR_COLOR[sectorId] : "#4E5662";
          return (
            <g key={`${sectorId}${slot}`} className={`station-light${answer ? ` station-light--${answer.result}` : ""}`}>
              {answer && <circle cx={x} cy={y} r={34} fill={color} opacity={0.18} className={answer.result === "correct" ? "glow-steady" : "blink"} />}
              <circle cx={x} cy={y} r={answer ? 10 : 7} fill={color} stroke={COL.ink} strokeWidth={2} className={answer && answer.result !== "correct" ? "blink" : undefined} />
              {answer && answer.result !== "correct" && <Sparks x={x} y={y} strong={answer.result !== "wrong"} />}
              {answer && (answer.result === "repeat" || answer.result === "timeout") && <Beacon x={x} y={y - 46} />}
            </g>
          );
        });
      })}
    </g>
  );
}

export function Sparks({ x, y, strong = false }: { x: number; y: number; strong?: boolean }) {
  return (
    <g className="sparks">
      {[[-14, -10], [12, -16], [18, 6], [-10, 12], [0, -22], [22, -4]].slice(0, strong ? 6 : 4).map(([dx, dy], i) => <line key={i} x1={x} y1={y} x2={x + dx} y2={y + dy} stroke="#FFE7A0" strokeWidth={2.5} className="spark" style={{ animationDelay: `${i * 0.07}s` }} />)}
    </g>
  );
}

function Beacon({ x, y }: { x: number; y: number }) {
  return (
    <g className="beacon">
      <rect x={x - 7} y={y} width={14} height={16} rx={3} fill="#2A2E37" />
      <circle cx={x} cy={y} r={9} fill={COL.crit} className="blink-fast" />
      <ellipse cx={x} cy={y} rx={40} ry={12} fill={COL.crit} opacity={0.25} className="beacon-sweep" />
    </g>
  );
}

/* ------------------------------------------------------------------ tempestade e escudo */

/** Poeira e luz de Marte vistas pelas janelas, cúpulas e no exterior. */
export function Storm({ intensity, stage }: { intensity: number; stage: StormStage }) {
  const streaks = Math.round(8 + intensity * 26);
  return (
    <g className="layer-storm" aria-hidden="true">
      <rect x={0} y={0} width={3840} height={250} fill="#C0582A" opacity={0.04 + intensity * 0.2} />
      <rect x={3660} y={0} width={180} height={2160} fill="#C0582A" opacity={0.03 + intensity * 0.14} />
      <rect x={0} y={0} width={190} height={2160} fill="#C0582A" opacity={0.03 + intensity * 0.14} />
      <g className="dust decor" style={{ animationDuration: `${Math.max(2.4, 9 - intensity * 7)}s` }}>
        {Array.from({ length: streaks }, (_, i) => {
          const y = (i * 97) % 250;
          const x = (i * 433) % 3840;
          return <line key={i} x1={x} y1={y} x2={x + 60 + intensity * 120} y2={y + 6} stroke="#E8A06A" strokeWidth={2} opacity={0.25 + intensity * 0.4} />;
        })}
        {Array.from({ length: Math.round(streaks / 2) }, (_, i) => {
          const y = 260 + ((i * 211) % 1800);
          return <line key={`s${i}`} x1={3680 + ((i * 53) % 140)} y1={y} x2={3740 + ((i * 53) % 140)} y2={y + 4} stroke="#E8A06A" strokeWidth={2} opacity={0.2 + intensity * 0.35} />;
        })}
      </g>
      {/* janelas e cúpulas recebem a cor da tempestade */}
      <path d={`M${P(700, 90, 34)[0]} ${P(700, 90, 34)[1]} Q ${P(700, 210, 150)[0]} ${P(700, 210, 150)[1]} ${P(700, 290, 34)[0]} ${P(700, 290, 34)[1]} L ${P(1180, 290, 34)[0]} ${P(1180, 290, 34)[1]} Q ${P(1180, 210, 150)[0]} ${P(1180, 210, 150)[1]} ${P(1180, 90, 34)[0]} ${P(1180, 90, 34)[1]} Z`} fill="#E07A3A" opacity={0.04 + intensity * 0.14} />
      {stage === "frente" && <rect x={0} y={0} width={3840} height={2160} fill="url(#hv-haze)" opacity={0.18 + intensity * 0.2} className="storm-gust" />}
    </g>
  );
}

/**
 * Projetor Helios e cúpula: pronto antes da onda, indisponível depois. Quem chama decide se a cúpula
 * existe (`dome`): escudo > 0 e, no acolhimento, a integração da tecnologia de Phi já registrada.
 * `risingMs` é o instante do nascimento da cúpula (só na janela da integração e com animação).
 */
export function Shield({ shield, storm, programmed, dome = shield > 0, risingMs = null }: { shield: number; storm: StormStage; programmed?: boolean; dome?: boolean; risingMs?: number | null }) {
  const [tx, ty] = P(1825, -60, 232);
  // Na abertura o escudo aparece como programado até perder a energia de ativação.
  const ready = programmed ?? storm === "prevista";
  const color = shield > 0 ? "#8FD3FF" : ready ? "#7FE0A8" : COL.crit;
  // Rótulo longo em duas linhas para caber entre o painel da fase e o relógio da HUD.
  const lines = shield > 0 ? [`ESCUDO ${shield}%`] : programmed ? ["ESCUDO HELIOS", "PROGRAMADO"] : ready ? ["ESCUDO PRONTO"] : ["ESCUDO INDISPONÍVEL"];
  const width = Math.max(...lines.map((line) => line.length)) * 14 + 28;
  const height = 34 + (lines.length - 1) * 24;
  return (
    <g className="layer-shield">
      <circle cx={tx} cy={ty} r={12} fill={color} className={shield > 0 ? "glow-steady" : ready ? undefined : "blink"} />
      <g transform={`translate(${tx - 30 - width} ${ty + 4 - (lines.length - 1) * 12})`}>
        <rect x={0} y={-22} width={width} height={height} rx={6} fill="#0B0E13" opacity={0.85} stroke={color} strokeWidth={2} />
        <text x={14} y={2} fontSize={20} fontWeight={700} fill={color} className="map-decal">
          {lines.map((line, index) => <tspan key={line} x={14} dy={index === 0 ? 0 : 24}>{line}</tspan>)}
        </text>
      </g>
      {dome && shield > 0 && (
        <g className={`shield-dome${risingMs !== null ? " shield-dome--rising" : ""}`} opacity={0.18 + (shield / 100) * 0.5} style={risingMs !== null ? { animationDelay: `-${Math.round(risingMs)}ms` } : undefined}>
          <path d="M 120 1960 C 300 -160, 3560 -160, 3720 1960" fill="url(#hv-shield-hex)" stroke="#8FD3FF" strokeWidth={4} className="shield-shimmer" />
        </g>
      )}
    </g>
  );
}

/** Hangar no desfecho: frota pronta (estável) ou preparando evacuação (crítico). Só visual derivado. */
export function HangarOutcome({ outcome }: { outcome: "STABLE" | "CRITICAL" | null }) {
  if (!outcome) return null;
  const preparing = outcome === "CRITICAL";
  return (
    <g className={`hangar-outcome hangar-outcome--${preparing ? "evacuacao" : "pronta"}`}>
      {[850, 1100, 1350, 1600].map((y) => {
        const [lx, ly] = P(3135 - 150, y, 6);
        const [rx, ry] = P(3135 + 150, y, 6);
        return (
          <g key={y}>
            <circle cx={lx} cy={ly} r={9} fill={preparing ? COL.warn : COL.ok} className={preparing ? "blink" : undefined} />
            <circle cx={rx} cy={ry} r={9} fill={preparing ? COL.warn : COL.ok} className={preparing ? "blink" : undefined} style={{ animationDelay: ".4s" }} />
            {preparing && <Poly p={[P(3135 - 18, y + 58, 1), P(3135 + 18, y + 58, 1), P(3135 + 26, y + 110, 1), P(3135 - 26, y + 110, 1)]} fill="url(#hv-hazard)" opacity={0.85} />}
          </g>
        );
      })}
    </g>
  );
}

/* ------------------------------------------------------------------ Phi e Épsilon-21 */

/** Nave Épsilon-21: cargueiro de resgate alienígena, assimétrico e remendado. */
function EpsilonShip({ x, y, scale = 1, lights = true, damaged = false }: { x: number; y: number; scale?: number; lights?: boolean; damaged?: boolean }) {
  return (
    <g className="epsilon" transform={`translate(${x} ${y}) scale(${scale})`}>
      <ellipse cx={-2} cy={54} rx={142} ry={19} fill="#000" opacity={0.34} />

      {/* silhueta estrutural: nariz à direita, motores e radiadores à esquerda */}
      <path d="M-145 16 L-118 -8 L-72 -25 L14 -42 L84 -30 L145 -2 L112 22 L36 38 L-72 34 L-126 28 Z" fill="#343C46" stroke="#101318" strokeWidth={5} strokeLinejoin="round" />
      <path d="M-108 -10 L-52 -47 L-12 -52 L-30 -18 Z" fill="#4C5661" stroke="#101318" strokeWidth={4} strokeLinejoin="round" />
      <path d="M-96 30 L-48 60 L-6 58 L-28 32 Z" fill="#252C34" stroke="#101318" strokeWidth={4} strokeLinejoin="round" />
      <path d="M24 -37 L72 -60 L96 -54 L78 -27 Z" fill="#606A73" stroke="#101318" strokeWidth={4} strokeLinejoin="round" />

      {/* casco principal em placas sobrepostas */}
      <path d="M-102 7 C-74 -30 -22 -48 35 -42 C78 -38 112 -23 134 -2 C108 17 70 27 28 31 C-27 36 -74 27 -102 7 Z" fill="#7A858E" stroke="#151A20" strokeWidth={4} />
      <path d="M-78 3 C-51 -22 -8 -34 37 -31 C70 -29 97 -20 116 -6 C81 -9 45 -5 14 5 C-22 16 -50 17 -78 3 Z" fill="#A6AFB5" opacity={0.72} />
      <path d="M15 -34 L51 -28 L68 -12 L48 2 L3 0 L-9 -16 Z" fill="#16222B" stroke="#A9DDE5" strokeWidth={2.5} />
      <path d="M21 -28 L49 -22 L57 -13 L43 -6 L10 -7 L2 -16 Z" fill="#5C93A0" opacity={0.72} />

      {/* espinha dorsal, compartimentos e costuras mecânicas */}
      <path d="M-70 -23 L-38 -39 L-15 -39 L-28 -22 Z" fill="#232A31" stroke="#11151A" strokeWidth={3} />
      <path d="M-62 25 L-46 -16 M-18 33 L-7 -39 M31 31 L43 -40 M77 22 L83 -27" fill="none" stroke="#252C33" strokeWidth={2.4} opacity={0.9} />
      <path d="M-87 13 L-47 16 L-32 27 M68 10 L101 3 L117 -5" fill="none" stroke="#CBD3D6" strokeWidth={1.5} opacity={0.48} />
      {[-54, -20, 18, 56, 91].map((cx) => <circle key={cx} cx={cx} cy={19 - Math.abs(cx) * 0.06} r={2.4} fill="#171C22" />)}

      {/* dois propulsores independentes deixam a nave claramente tridimensional */}
      <g>
        <path d="M-136 -16 L-91 -19 L-77 -5 L-94 7 L-137 4 Z" fill="#252B32" stroke="#101318" strokeWidth={4} />
        <ellipse cx={-136} cy={-6} rx={12} ry={15} fill="#11161B" stroke="#66727B" strokeWidth={4} />
        <ellipse cx={-136} cy={-6} rx={5} ry={8} fill={lights ? "#7BD7E2" : "#27333A"} className={lights ? "engine-breath" : undefined} />
        <path d="M-142 16 L-96 14 L-82 27 L-101 39 L-143 35 Z" fill="#20262D" stroke="#101318" strokeWidth={4} />
        <ellipse cx={-142} cy={26} rx={12} ry={15} fill="#11161B" stroke="#66727B" strokeWidth={4} />
        <ellipse cx={-142} cy={26} rx={5} ry={8} fill={lights ? "#7BD7E2" : "#27333A"} className={lights ? "engine-breath" : undefined} style={{ animationDelay: ".35s" }} />
      </g>

      <path d="M-18 4 L20 4 L30 15 L12 25 L-28 20 Z" fill="#3A424A" stroke="#161B20" strokeWidth={2.5} />
      <text x={0} y={17} textAnchor="middle" fontSize={13} fontWeight={800} fill="#D6E0E2" className="map-decal">Ε–21</text>
      {lights && <circle cx={132} cy={-2} r={5} fill="#7FE0A8" className="blink" />}
      {lights && <circle cx={-73} cy={-27} r={4} fill={COL.crit} className="blink" style={{ animationDelay: ".5s" }} />}
      {damaged && <g><path d="M53 -18 l12 8 l-8 7 l14 9 l-7 8" stroke="#FF9447" strokeWidth={4} fill="none" /><circle cx={67} cy={1} r={16} fill="#FF7A32" opacity={0.16} className="pulse-fast" /></g>}
    </g>
  );
}

export function PhiScene({ phi, contamination, branchMs, phiArt }: { phi: PhiStage; contamination: number; branchMs: number | null; phiArt: string }) {
  if (phi === "nenhum") return null;
  const [dx, dy] = P(385, -230, 22);
  const tension = phi === "aproximacao" || phi === "votacao" || phi === "hipatia";
  const departing = phi === "recusado" && branchMs !== null && branchMs < 6000;
  return (
    <g className={`layer-phi phi--${phi}`}>
      {/* a nave chega pelo exterior à esquerda (fora do HUD) e encosta no anel da doca */}
      {phi === "detectado" && <EpsilonShip x={96} y={640} scale={0.32} />}
      {tension && <ellipse cx={dx - 60} cy={dy + 70} rx={280} ry={150} fill={COL.crit} opacity={0.16} className="tension" />}
      {tension && <EpsilonShip x={150} y={210} scale={0.8} />}
      {phi === "acolhido" && <EpsilonShip x={dx + 6} y={dy - 20} scale={0.6} lights={false} />}
      {departing && <g className="depart"><EpsilonShip x={150} y={210} scale={0.8} damaged /></g>}
      {phi === "acolhido" && (
        <g className="quarantine">
          <FloorRect x0={170} y0={30} x1={620} y1={600} fill="url(#hv-contam)" opacity={0.12 + (contamination / 100) * 0.28} className="contam-breath" />
          <FloorRect x0={650} y0={30} x1={1560} y1={600} fill="url(#hv-contam)" opacity={(contamination / 100) * 0.28} className="contam-breath" />
          <PhiCapsule phiArt={phiArt} />
          <BioMark at={P(522, 300, 104)} />
        </g>
      )}
      {phi === "recusado" && (
        <g className="impact">
          {/* cratera do impacto externo no flanco leste e marcas de dano nos setores afetados (sem vítimas) */}
          <FloorEllipse cx={3450} cy={360} rx={120} ry={90} fill="#1A0D08" opacity={0.9} />
          <FloorEllipse cx={3450} cy={360} rx={70} ry={50} fill="#3A1A10" />
          {[[3410, 300], [3500, 420], [3380, 420]].map(([x, y]) => <FloorEllipse key={`${x}${y}`} cx={x} cy={y} rx={18} ry={12} fill="#2C150D" />)}
          {[[3310, 200, 70], [3310, 420, 50], [2850, 30, 100], [1300, 30, 80], [1620, 30, 60]].map(([x, y, z]) => <Crack key={`${x}${y}`} at={P(x, y, z)} />)}
          {[[880, 1160], [2560, 1180], [1100, 470], [2700, 470]].map(([x, y]) => <FloorEllipse key={`${x}${y}`} cx={x} cy={y} rx={70} ry={40} fill="#120A06" opacity={0.45} />)}
          {[[880, 1160, 70], [2560, 1080, 10], [1500, 360, 60], [2790, 390, 60]].map(([x, y, z]) => { const [sx, sy] = P(x, y, z); return <Sparks key={`${x}${y}`} x={sx} y={sy} />; })}
          {branchMs !== null && branchMs < 1600 && <rect x={0} y={0} width={3840} height={2160} fill="#FF7A3A" opacity={0.4 * (1 - branchMs / 1600)} />}
        </g>
      )}
    </g>
  );
}

/*
 * Cápsula de isolamento de Phi (D06B). A prancha aprovada é usada inteira e sem distorção: o
 * recorte enquadra o corpo da cabeça aos pés (sem cortar os pés nem incluir a legenda) e mantém a
 * proporção exata do recorte. Phi nunca recebe efeito de contaminação; a mancha fica só no piso,
 * desenhada antes. Referências: luz fria e equipamento pesado (Dead Space), tecnologia usada,
 * mangueiras e mecanismos aparentes (Alien, 1979); atmosfera e contraste (referência de Phi).
 */
const PHI_CUT = { x: 405, y: 1425, w: 200, h: 623 } as const;
/** Câmara retangular de vidro: alta o bastante para que nenhuma aresta cruze o corpo nesta câmera. */
const PHI_POD = { cx: 325, cy: 190, x0: 248, x1: 402, y0: 148, y1: 232, floor: 12, top: 312 } as const;

function PhiCapsule({ phiArt }: { phiArt: string }) {
  const { cx, cy, x0, x1, y0, y1, floor, top } = PHI_POD;
  const [fx, fy] = P(cx, cy, floor);
  const height = 136;
  const width = (height * PHI_CUT.w) / PHI_CUT.h;
  const glassFace = (a: Pt, b: Pt, c: Pt, d: Pt, opacity: number) => <Poly p={[a, b, c, d]} fill="#BFE6F2" opacity={opacity} />;
  const column = (x: number, y: number, key: string) => <g key={key}><Line3 a={[x, y, floor]} b={[x, y, top]} stroke={COL.ink} sw={9} /><Line3 a={[x, y, floor]} b={[x, y, top]} stroke="#7E8996" sw={5} /></g>;
  return (
    <g className="phi-capsule" data-phi-capsula="isolamento">
      <defs>
        <radialGradient id="hv-phi-pod-light" cx="50%" cy="30%" r="70%">
          <stop offset="0" stopColor="#CDEFF6" stopOpacity={0.5} />
          <stop offset="0.6" stopColor="#4E8CA0" stopOpacity={0.14} />
          <stop offset="1" stopColor="#0B1A22" stopOpacity={0} />
        </radialGradient>
        {/* recorte por luminância: some só o fundo azul-escuro da prancha; traços e cores de Phi ficam intactos */}
        <filter id="hv-phi-cutout" colorInterpolationFilters="sRGB">
          <feColorMatrix type="matrix" values="1 0 0 0 0  0 1 0 0 0  0 0 1 0 0  1.8 3.54 0.66 0 -0.6" />
        </filter>
      </defs>
      {/* luz fria derramada no piso e mangueiras de suporte */}
      <FloorEllipse cx={cx} cy={cy + 10} rx={150} ry={96} fill="#9FD8E8" opacity={0.1} />
      <Pipe path={[[x1, y1 - 20], [x1 + 50, y1 - 20], [x1 + 50, y1 + 30]]} z={4} stroke="#3E4A55" sw={7} />
      <Pipe path={[[300, y0], [300, 44]]} z={top + 14} stroke="#3E4A55" sw={6} />
      {/* base com faixa de advertência */}
      <Box x0={x0 - 10} y0={y0 - 10} x1={x1 + 10} y1={y1 + 10} z1={floor} top="#5C6672" front="#3C444E" side="#343B44" sw={2} />
      <Poly p={[P(x0 - 10, y1 + 10, 3), P(x1 + 10, y1 + 10, 3), P(x1 + 10, y1 + 10, 9), P(x0 - 10, y1 + 10, 9)]} fill="url(#hv-hazard)" opacity={0.85} />
      {/* interior: fundo e lateral leste escuros, luz fria vinda do teto */}
      <Poly p={[P(x0, y0, floor), P(x1, y0, floor), P(x1, y0, top), P(x0, y0, top)]} fill="#0A161D" opacity={0.86} />
      <Poly p={[P(x1, y0, floor), P(x1, y1, floor), P(x1, y1, top), P(x1, y0, top)]} fill="#07111A" opacity={0.86} />
      <FloorRect x0={x0} y0={y0} x1={x1} y1={y1} z={floor + 0.2} fill="#24303A" />
      <ellipse cx={fx} cy={(fy + P(cx, cy, top)[1]) / 2} rx={70} ry={130} fill="url(#hv-phi-pod-light)" />
      {column(x0, y0, "bl")}{column(x1, y0, "br")}
      {/* sombra de contato e Phi (prancha aprovada, recorte inteiro, proporção exata) */}
      <ellipse cx={fx} cy={fy - 1} rx={27} ry={9} fill="#000" opacity={0.6} />
      <svg x={fx - width / 2} y={fy - 2 - height} width={width} height={height} viewBox={`${PHI_CUT.x} ${PHI_CUT.y} ${PHI_CUT.w} ${PHI_CUT.h}`} preserveAspectRatio="xMidYMax meet" className="phi-body">
        <image href={phiArt} x={0} y={0} width={3840} height={2160} filter="url(#hv-phi-cutout)" />
      </svg>
      {/* vidro frontal e oeste, quase transparentes; reflexos só junto às arestas */}
      {glassFace(P(x0, y1, floor), P(x1, y1, floor), P(x1, y1, top), P(x0, y1, top), 0.07)}
      {glassFace(P(x0, y0, floor), P(x0, y1, floor), P(x0, y1, top), P(x0, y0, top), 0.1)}
      <Poly p={[P(x0 + 8, y1, floor + 30), P(x0 + 18, y1, floor + 30), P(x0 + 18, y1, top - 40), P(x0 + 8, y1, top - 40)]} fill="#FFFFFF" opacity={0.16} />
      <Poly p={[P(x1 - 16, y1, floor + 60), P(x1 - 11, y1, floor + 60), P(x1 - 11, y1, top - 70), P(x1 - 16, y1, top - 70)]} fill="#FFFFFF" opacity={0.12} />
      {/* dobradiças e trinca da porta na face oeste */}
      {[80, 230].map((z) => <Line3 key={z} a={[x0, y0 + 20, z]} b={[x0, y0 + 34, z]} stroke="#AAB4C0" sw={5} />)}
      <Line3 a={[x0, y1 - 18, 150]} b={[x0, y1 - 18, 180]} stroke="#D9E2EA" sw={5} />
      {column(x0, y1, "fl")}{column(x1, y1, "fr")}
      {/* aro superior e unidade de filtragem/iluminação no teto */}
      <Poly p={[P(x0, y0, top), P(x1, y0, top), P(x1, y1, top), P(x0, y1, top)]} fill="#BFE6F2" opacity={0.08} stroke="#7E8996" sw={5} />
      <Box x0={280} y0={158} x1={372} y1={212} z0={top} z1={top + 26} top="#5C6672" front="#3C444E" side="#343B44" sw={1.5} />
      {[296, 312, 328, 344].map((x) => <Line3 key={x} a={[x, 212, top + 6]} b={[x, 212, top + 20]} stroke="#232A31" sw={3} />)}
      <circle cx={P(x1, y1, top - 26)[0] - 1} cy={P(x1, y1, top - 26)[1]} r={5} fill="#7FE0A8" stroke={COL.ink} strokeWidth={1.2} />
    </g>
  );
}

function BioMark({ at }: { at: Pt }) {
  const [x, y] = at;
  return (
    <g className="biomark">
      <rect x={x - 120} y={y - 30} width={240} height={36} rx={6} fill="#3D1218" stroke={COL.crit} strokeWidth={2} />
      <text x={x} y={y - 5} textAnchor="middle" fontSize={20} fontWeight={700} fill={COL.ivory} className="map-decal">⛨ QUARENTENA ATIVA</text>
    </g>
  );
}

function Crack({ at }: { at: Pt }) {
  const [x, y] = at;
  return <path d={`M${x} ${y} l14 10 l-8 12 l18 14 M${x} ${y} l-16 6 l-6 16`} stroke="#FF9447" strokeWidth={3} fill="none" className="crack" />;
}

/* ------------------------------------------------------------------ votos e placas */

export function VoteLamps({ state }: { state: SessionState }) {
  if (state.phase !== "VOTING" && state.phase !== "HIPATIA") return null;
  return (
    <g className="layer-votes">
      {(["life_support", "energy", "biohabitat", "communications"] as SectorId[]).map((sectorId) => {
        const room = ZONES[sectorId].rooms[0];
        const voted = Boolean(state.votes[sectorId]);
        const [x, y] = P(room.x0 + 40, room.y0 + 40, 108);
        return (
          <g key={sectorId} className={`vote-lamp${voted ? " vote-lamp--on" : ""}`}>
            <rect x={x} y={y - 26} width={voted ? 250 : 270} height={38} rx={19} fill="#0B0E13" opacity={0.9} stroke={voted ? COL.ok : "#8E98A6"} strokeWidth={2.5} strokeDasharray={voted ? undefined : "6 5"} />
            <text x={x + 18} y={y + 1} fontSize={22} fontWeight={700} fill={voted ? COL.ok : "#C9D2DE"} className="map-decal">{voted ? "✓ Voto registrado" : "◌ Aguardando voto"}</text>
          </g>
        );
      })}
    </g>
  );
}

/** Placa de cada área no mapa: símbolo + nome + situação (nunca só cor). */
export function ZonePlates({ views, focus }: { views: ZoneView[]; focus: ZoneId | null }) {
  return (
    <g className="layer-plates">
      {views.map((view) => {
        const room = ZONES[view.id].rooms[ZONES[view.id].rooms.length - 1];
        // A placa da doca fica no exterior, à direita do túnel, sem encostar no HUD superior.
        // Placa no canto sudoeste, dentro da sala (os postos ficam fora dessa faixa).
        const [x, y] = view.id === "doca" ? [486, 186] : (([px, py]) => [px, py - 64])(P(room.x0 + 26, room.y1 - 26, 0));
        const sector = SECTOR_SET.has(view.id);
        const color = sector ? SECTOR_COLOR[view.id as SectorId] : view.id === "nucleo" ? COL.core : "#C9D2DE";
        const title = ZONES[view.id].name.toUpperCase();
        const status = `${view.symbol} ${view.statusLabel}`;
        const width = Math.max(title.length * 15.5, status.length * 12.5) + 40;
        return (
          <g key={view.id} className={`plate${focus === view.id ? " plate--focus" : ""} plate--${view.status}`} transform={`translate(${x} ${y})`}>
            <rect width={width} height={62} rx={6} fill="#0B0E13" opacity={0.86} stroke={color} strokeWidth={sector ? 3 : 1.5} />
            <rect width={8} height={62} rx={3} fill={color} />
            <text x={22} y={26} fontSize={24} fontWeight={700} fill={COL.ivory} className="map-decal">{title}</text>
            <text x={22} y={52} fontSize={20} fill={view.status === "critico" || view.status === "falha" ? "#FF9AA2" : view.status === "atencao" ? "#FFC28F" : "#C9D2DE"} className="map-decal">{status}</text>
          </g>
        );
      })}
    </g>
  );
}

/** Contorno de seleção, desenhado sobre a sala em foco ou sob o cursor. */
export function ZoneOutline({ zone, kind }: { zone: ZoneId; kind: "hover" | "focus" }) {
  return (
    <g className={`zone-outline zone-outline--${kind}`}>
      {ZONES[zone].rooms.map((room, index) => <Poly key={index} p={[P(room.x0, room.y0, room.h), P(room.x1, room.y0, room.h), P(room.x1, room.y1, 0), P(room.x0, room.y1, 0)]} fill="none" stroke={kind === "focus" ? COL.ivory : "#C9D2DE"} sw={kind === "focus" ? 5 : 3} />)}
    </g>
  );
}

/** Área clicável de uma zona (a forma envolve piso e paredes). */
export function zoneHitPoints(zone: ZoneId): string[] {
  return ZONES[zone].rooms.map((room) => pts([P(room.x0, room.y0, room.h), P(room.x1, room.y0, room.h), P(room.x1, room.y1, 0), P(room.x0, room.y1, 0)]));
}
