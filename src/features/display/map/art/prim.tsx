import type { ReactNode } from "react";
import { C, P, pts, rectAt, type Pt } from "../projection";
import { CUT_H, DOORS, WALL_T, type Room, type Side, type ZoneId } from "../layout";

/** Paleta estrutural compartilhada (Planta Viva, D03). */
export const COL = {
  structTop: "#1A1D24",
  wallTop: "#59606D",
  wallFront: "#2A2E37",
  wallSide: "#343944",
  wallInner: "#3B414D",
  wallInnerDark: "#2E333D",
  trim: "#6F7888",
  metal: "#8E98A6",
  metalDark: "#4E5662",
  ink: "#12151B",
  mars: "#5C2F1F",
  marsLight: "#7D4329",
  marsDark: "#2C150D",
  glass: "#9FD8E8",
  life: "#3AD0E2",
  energy: "#FFB23A",
  bio: "#62D27C",
  comms: "#A68CFF",
  core: "#C8F25A",
  ivory: "#F4ECD8",
  warn: "#FF9447",
  crit: "#FF4D5A",
  ok: "#BFF3D8",
} as const;

export function Poly({ p, fill, stroke, sw, opacity, className }: { p: readonly Pt[]; fill: string; stroke?: string; sw?: number; opacity?: number; className?: string }) {
  return <polygon points={pts(p)} fill={fill} stroke={stroke} strokeWidth={sw} opacity={opacity} className={className} strokeLinejoin="round" />;
}

/** Caixa com topo, face sul e face oeste. */
export function Box({ x0, y0, x1, y1, z0 = 0, z1, top, front, side, stroke = COL.ink, sw = 1.5, className }: {
  x0: number; y0: number; x1: number; y1: number; z0?: number; z1: number; top: string; front: string; side: string; stroke?: string; sw?: number; className?: string;
}) {
  return (
    <g className={className}>
      <Poly p={[P(x0, y0, z0), P(x0, y1, z0), P(x0, y1, z1), P(x0, y0, z1)]} fill={side} stroke={stroke} sw={sw} />
      <Poly p={[P(x0, y1, z0), P(x1, y1, z0), P(x1, y1, z1), P(x0, y1, z1)]} fill={front} stroke={stroke} sw={sw} />
      <Poly p={rectAt(x0, y0, x1, y1, z1)} fill={top} stroke={stroke} sw={sw} />
    </g>
  );
}

/** Cilindro vertical com tampa elíptica. */
export function Cyl({ cx, cy, r, z0 = 0, z1, body, top, rim, sw = 1.5, className, children }: {
  cx: number; cy: number; r: number; z0?: number; z1: number; body: string; top: string; rim?: string; sw?: number; className?: string; children?: ReactNode;
}) {
  const [bx, by] = P(cx, cy, z0);
  const [tx, ty] = P(cx, cy, z1);
  const ry = r * C;
  return (
    <g className={className}>
      <path d={`M${bx - r} ${by} A${r} ${ry} 0 0 0 ${bx + r} ${by} L${tx + r} ${ty} L${tx - r} ${ty} Z`} fill={body} stroke={COL.ink} strokeWidth={sw} />
      {children}
      <ellipse cx={tx} cy={ty} rx={r} ry={ry} fill={top} stroke={rim ?? COL.ink} strokeWidth={rim ? 3 : sw} />
    </g>
  );
}

/** Elipse deitada no plano z (tampas, ralos, tapetes redondos). */
export function FloorEllipse({ cx, cy, rx, ry, z = 0, fill, stroke, sw, opacity, className }: { cx: number; cy: number; rx: number; ry: number; z?: number; fill: string; stroke?: string; sw?: number; opacity?: number; className?: string }) {
  const [x, y] = P(cx, cy, z);
  return <ellipse cx={x} cy={y} rx={rx} ry={ry * C} fill={fill} stroke={stroke} strokeWidth={sw} opacity={opacity} className={className} />;
}

/** Painel vertical preso numa parede norte (face visível voltada para o observador). */
export function NorthPanel({ x0, x1, y, z0, z1, fill, stroke = COL.ink, sw = 1.5, className, children }: { x0: number; x1: number; y: number; z0: number; z1: number; fill: string; stroke?: string; sw?: number; className?: string; children?: ReactNode }) {
  return (
    <g className={className}>
      <Poly p={[P(x0, y, z0), P(x1, y, z0), P(x1, y, z1), P(x0, y, z1)]} fill={fill} stroke={stroke} sw={sw} />
      {children}
    </g>
  );
}

/** Painel vertical preso numa parede leste (face voltada para oeste, visível). */
export function EastPanel({ x, y0, y1, z0, z1, fill, stroke = COL.ink, sw = 1.5, className }: { x: number; y0: number; y1: number; z0: number; z1: number; fill: string; stroke?: string; sw?: number; className?: string }) {
  return <Poly p={[P(x, y0, z0), P(x, y1, z0), P(x, y1, z1), P(x, y0, z1)]} fill={fill} stroke={stroke} sw={sw} className={className} />;
}

function segments(a: number, b: number, gaps: Array<[number, number]>): Array<[number, number]> {
  const out: Array<[number, number]> = [];
  let cursor = a;
  for (const [g0, g1] of [...gaps].sort((m, n) => m[0] - n[0])) {
    if (g0 > cursor) out.push([cursor, g0]);
    cursor = Math.max(cursor, g1);
  }
  if (cursor < b) out.push([cursor, b]);
  return out;
}

function doorGaps(zone: ZoneId | null, roomIndex: number, side: Side): Array<[number, number]> {
  if (!zone) return [];
  return DOORS.filter((door) => door.zone === zone && door.room === roomIndex && door.side === side).map((door) => [door.a, door.b]);
}

/**
 * Paredes do fundo de uma sala: norte e leste em altura cheia (as faces internas aparecem).
 * Também a parede oeste, cuja face externa fica fina nesta câmera.
 */
export function BackWalls({ room, zone, roomIndex = 0, inner = COL.wallInner, innerEast = COL.wallInnerDark }: { room: Room; zone: ZoneId | null; roomIndex?: number; inner?: string; innerEast?: string }) {
  const { x0, y0, x1, y1, h } = room;
  const T = WALL_T;
  const north = segments(x0, x1, doorGaps(zone, roomIndex, "n"));
  const east = segments(y0, y1, doorGaps(zone, roomIndex, "e"));
  const west = segments(y0, y1, doorGaps(zone, roomIndex, "w"));
  return (
    <g className="walls">
      {west.map(([a, b]) => <Box key={`w${a}`} x0={x0} y0={a} x1={x0 + T} y1={b} z1={h} top={COL.wallTop} front={COL.wallFront} side={COL.wallSide} />)}
      {north.map(([a, b]) => (
        <g key={`n${a}`}>
          <Box x0={a} y0={y0} x1={b} y1={y0 + T} z1={h} top={COL.wallTop} front={inner} side={COL.wallSide} />
          <Poly p={[P(a, y0 + T, h - 14), P(b, y0 + T, h - 14), P(b, y0 + T, h - 18), P(a, y0 + T, h - 18)]} fill={COL.trim} opacity={0.5} />
        </g>
      ))}
      {east.map(([a, b]) => <Box key={`e${a}`} x0={x1 - T} y0={a} x1={x1} y1={b} z1={h} top={COL.wallTop} front={COL.wallFront} side={innerEast} />)}
    </g>
  );
}

/** Parede sul cortada baixa: deixa ver o interior e fica por cima dos astronautas. */
export function FrontWall({ room, zone, roomIndex = 0 }: { room: Room; zone: ZoneId | null; roomIndex?: number }) {
  const { x0, x1, y1 } = room;
  const south = segments(x0, x1, doorGaps(zone, roomIndex, "s"));
  return (
    <g className="walls walls--front">
      {south.map(([a, b]) => <Box key={`s${a}`} x0={a} y0={y1 - WALL_T} x1={b} y1={y1} z1={CUT_H} top={COL.wallTop} front={COL.wallFront} side={COL.wallSide} />)}
    </g>
  );
}

/** Decalque retangular no piso (faixas, marcações). */
export function FloorRect({ x0, y0, x1, y1, z = 0, fill, stroke, sw, opacity, className }: { x0: number; y0: number; x1: number; y1: number; z?: number; fill: string; stroke?: string; sw?: number; opacity?: number; className?: string }) {
  return <Poly p={rectAt(x0, y0, x1, y1, z)} fill={fill} stroke={stroke} sw={sw} opacity={opacity} className={className} />;
}

/** Linha entre dois pontos de planta. */
export function Line3({ a, b, stroke, sw = 3, opacity, dash, className }: { a: [number, number, number?]; b: [number, number, number?]; stroke: string; sw?: number; opacity?: number; dash?: string; className?: string }) {
  const [x1, y1] = P(a[0], a[1], a[2] ?? 0);
  const [x2, y2] = P(b[0], b[1], b[2] ?? 0);
  return <line x1={x1} y1={y1} x2={x2} y2={y2} stroke={stroke} strokeWidth={sw} opacity={opacity} strokeDasharray={dash} strokeLinecap="round" className={className} />;
}

/** Polilinha de planta (tubos, cabos). */
export function Pipe({ path, z = 0, stroke, sw = 6, opacity, className }: { path: Array<[number, number]>; z?: number; stroke: string; sw?: number; opacity?: number; className?: string }) {
  const d = path.map(([x, y], index) => { const [sx, sy] = P(x, y, z); return `${index === 0 ? "M" : "L"}${sx.toFixed(1)} ${sy.toFixed(1)}`; }).join(" ");
  return (
    <g className={className} opacity={opacity}>
      <path d={d} fill="none" stroke={COL.ink} strokeWidth={sw + 3} strokeLinecap="round" strokeLinejoin="round" />
      <path d={d} fill="none" stroke={stroke} strokeWidth={sw} strokeLinecap="round" strokeLinejoin="round" />
    </g>
  );
}
