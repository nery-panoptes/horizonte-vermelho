import { Fragment } from "react";
import { MISSION_BRAND_ASSET } from "../../../../components/MissionBrand";
import { P, pts, VIEW_H, VIEW_W } from "../projection";
import { CORRIDORS, ZONES } from "../layout";
import { BackWalls, Box, COL, Cyl, EastPanel, FloorEllipse, FloorRect, FrontWall, Line3, NorthPanel, Pipe, Poly } from "./prim";

/* ------------------------------------------------------------------ exterior */

const ROCKS: Array<[number, number, number]> = [
  [60, 1500, 40], [3500, 300, 60], [3600, 1500, 46], [3420, 1980, 30], [90, 760, 28], [2600, -120, 36], [1300, -160, 26],
  [3700, 900, 34], [40, 1980, 52], [1900, 2060, 40], [700, 2050, 30], [3100, 2080, 44], [3650, 180, 24], [980, -110, 20],
];

export function Exterior() {
  return (
    <g className="exterior">
      <rect x={0} y={0} width={VIEW_W} height={VIEW_H} fill="url(#hv-ground)" />
      <rect x={0} y={0} width={VIEW_W} height={210} fill="url(#hv-sky)" />
      <path d={`M0 210 L0 150 L260 128 L520 146 L760 118 L1080 140 L1360 112 L1720 136 L2100 120 L2460 142 L2800 116 L3180 138 L3520 120 L3840 134 L3840 210 Z`} fill={COL.marsDark} opacity={0.85} />
      <rect x={0} y={200} width={VIEW_W} height={60} fill="url(#hv-haze)" />
      {ROCKS.map(([x, y, r]) => {
        const [sx, sy] = P(x, y);
        return (
          <g key={`${x}-${y}`}>
            <ellipse cx={sx + r * 0.25} cy={sy + r * 0.2} rx={r * 1.15} ry={r * 0.45} fill="#000" opacity={0.25} />
            <ellipse cx={sx} cy={sy} rx={r} ry={r * 0.55} fill={COL.marsLight} />
            <ellipse cx={sx - r * 0.2} cy={sy - r * 0.15} rx={r * 0.55} ry={r * 0.25} fill="#9A5A38" opacity={0.6} />
          </g>
        );
      })}
      {/* trilhas de veículos até o hangar */}
      <path d={`M${P(3310, 1300)[0]} ${P(3310, 1300)[1]} C ${P(3500, 1260)[0]} ${P(3500, 1260)[1]}, ${P(3600, 1000)[0]} ${P(3600, 1000)[1]}, ${3840} ${P(3600, 900)[1]}`} fill="none" stroke="#4A2416" strokeWidth={34} opacity={0.5} />
    </g>
  );
}

export function Slab() {
  return (
    <g className="slab">
      <polygon points={pts([P(120, -10, 0), P(3360, -10, 0), P(3360, 1960, 0), P(120, 1960, 0)])} fill={COL.structTop} stroke={COL.ink} strokeWidth={3} />
      <polygon points={pts([P(120, 1960, 0), P(3360, 1960, 0), P(3360, 1960, -40), P(120, 1960, -40)])} fill="#14161B" />
      <polygon points={pts([P(120, -10, 0), P(120, 1960, 0), P(120, 1960, -40), P(120, -10, -40)])} fill="#191B21" />
    </g>
  );
}

/* ------------------------------------------------------------------ pisos */

const FLOOR_FILL: Record<string, string> = {
  enfermaria: "url(#hv-tile-clean)",
  biohabitat: "url(#hv-tile-bio)",
  nucleo: "url(#hv-grate)",
  communications: "url(#hv-tile-comms)",
  piscina: "url(#hv-tile-pool)",
  life_support: "url(#hv-tile-life)",
  energy: "url(#hv-tile-energy)",
  hangar: "url(#hv-concrete)",
  dormitorio: "url(#hv-carpet)",
  refeitorio: "url(#hv-checker)",
  bar: "url(#hv-wood)",
  doca: "#2A2E36",
};

export function Floors() {
  return (
    <g className="floors">
      {CORRIDORS.map((room) => <FloorRect key={`c${room.x0}-${room.y0}`} x0={room.x0} y0={room.y0} x1={room.x1} y1={room.y1} fill="url(#hv-corridor)" />)}
      {Object.values(ZONES).filter((zone) => zone.id !== "doca").map((zone) => zone.rooms.map((room, index) => (
        <FloorRect key={`${zone.id}${index}`} x0={room.x0} y0={room.y0} x1={room.x1} y1={room.y1} fill={FLOOR_FILL[zone.id] ?? "#2A2E36"} stroke={COL.ink} sw={2} />
      )))}
      {/* faixas de circulação no eixo */}
      <FloorRect x0={190} y0={660} x1={3290} y1={670} fill="#E8C66A" opacity={0.28} />
      <FloorRect x0={190} y0={1370} x1={2940} y1={1380} fill="#E8C66A" opacity={0.28} />
    </g>
  );
}

/* ------------------------------------------------------------------ pequenos objetos */

function Leaf({ x, y, z, s, rot, fill }: { x: number; y: number; z: number; s: number; rot: number; fill: string }) {
  const [sx, sy] = P(x, y, z);
  return <ellipse cx={sx} cy={sy} rx={s} ry={s * 0.42} fill={fill} transform={`rotate(${rot} ${sx} ${sy})`} />;
}

function Plant({ x, y, stage, seed }: { x: number; y: number; stage: 0 | 1 | 2; seed: number }) {
  const h = [10, 22, 38][stage];
  const s = [5, 8, 11][stage];
  const leaves = [2, 4, 6][stage];
  const [bx, by] = P(x, y, 34);
  const [tx, ty] = P(x, y, 34 + h);
  const greens = ["#4FAE5E", "#7FD27A", "#3C8F4B"];
  return (
    <g>
      <line x1={bx} y1={by} x2={tx} y2={ty} stroke="#2F6B37" strokeWidth={2} />
      {Array.from({ length: leaves }, (_, index) => (
        <Leaf key={index} x={x + ((index % 2 ? 1 : -1) * s * 0.6)} y={y} z={34 + h * ((index + 1) / (leaves + 0.5))} s={s} rot={(index % 2 ? -1 : 1) * (25 + ((seed + index * 13) % 20))} fill={greens[(seed + index) % 3]} />
      ))}
      {stage === 2 && seed % 3 === 0 && <circle cx={tx + 3} cy={ty + 4} r={4} fill="#E25B4F" />}
    </g>
  );
}

function Chair({ x, y, back }: { x: number; y: number; back: "n" | "s" }) {
  return (
    <g data-item="lugar-refeitorio">
      <Box x0={x} y0={y} x1={x + 36} y1={y + 28} z1={18} top="#3E6FB0" front="#2C4F80" side="#264670" />
      {back === "n"
        ? <Box x0={x} y0={y - 4} x1={x + 36} y1={y + 2} z0={18} z1={44} top="#3E6FB0" front="#335E98" side="#264670" />
        : <Box x0={x} y0={y + 26} x1={x + 36} y1={y + 32} z0={18} z1={44} top="#3E6FB0" front="#2C4F80" side="#264670" />}
    </g>
  );
}

const BLANKETS = ["#3F6E78", "#7A5A2E", "#3E6A45", "#5A4E86", "#6B6F78", "#8A4A3E", "#2F5A73"];

function Bunk({ x, y, index }: { x: number; y: number; index: number }) {
  const w = 86;
  const d = 140;
  const blanketA = BLANKETS[index % BLANKETS.length];
  const blanketB = BLANKETS[(index + 3) % BLANKETS.length];
  return (
    <g data-item="beliche" data-camas={2}>
      <Box x0={x} y0={y} x1={x + w} y1={y + d} z0={0} z1={12} top="#2A2D33" front="#1E2126" side="#1A1C21" />
      <Box x0={x + 4} y0={y + 4} x1={x + w - 4} y1={y + d - 4} z0={12} z1={24} top="#D9DCE2" front="#B9BDC6" side="#A9AEB8" />
      <FloorRect x0={x + 6} y0={y + 40} x1={x + w - 6} y1={y + d - 6} z={24.5} fill={blanketA} />
      <FloorRect x0={x + 14} y0={y + 10} x1={x + w - 14} y1={y + 34} z={26} fill="#F1F3F6" stroke="#9AA0AA" sw={1} />
      {[x, x + w - 6].map((px) => [y, y + d - 6].map((py) => <Box key={`${px}-${py}`} x0={px} y0={py} x1={px + 6} y1={py + 6} z1={112} top="#8E98A6" front="#5D6672" side="#4E5662" />))}
      <Box x0={x + 2} y0={y + 2} x1={x + w - 2} y1={y + d - 2} z0={78} z1={88} top="#2A2D33" front="#1E2126" side="#1A1C21" />
      <Box x0={x + 5} y0={y + 5} x1={x + w - 5} y1={y + d - 5} z0={88} z1={98} top="#D9DCE2" front="#B9BDC6" side="#A9AEB8" />
      <FloorRect x0={x + 7} y0={y + 40} x1={x + w - 7} y1={y + d - 7} z={98.5} fill={blanketB} />
      <FloorRect x0={x + 15} y0={y + 10} x1={x + w - 15} y1={y + 34} z={100} fill="#F1F3F6" stroke="#9AA0AA" sw={1} />
      {index % 3 === 0 && <FloorRect x0={x + 50} y0={y + 70} x1={x + 70} y1={y + 92} z={25} fill="#E8D7A0" />}
      {index % 4 === 1 && <FloorRect x0={x + 20} y0={y + 90} x1={x + 44} y1={y + 106} z={99} fill="#B8473A" />}
    </g>
  );
}

function PoolTable({ x, y }: { x: number; y: number }) {
  const w = 180;
  const d = 104;
  return (
    <g data-item="sinuca">
      {[x + 12, x + w - 24].map((lx) => [y + 10, y + d - 22].map((ly) => <Box key={`${lx}-${ly}`} x0={lx} y0={ly} x1={lx + 12} y1={ly + 12} z1={24} top="#3A2418" front="#2A1810" side="#22140D" />))}
      <Box x0={x} y0={y} x1={x + w} y1={y + d} z0={24} z1={38} top="#4A2C1C" front="#3A2216" side="#301B11" />
      <FloorRect x0={x + 12} y0={y + 12} x1={x + w - 12} y1={y + d - 12} z={38.5} fill="#1F7D73" />
      {[[x + 12, y + 12], [x + w / 2, y + 12], [x + w - 12, y + 12], [x + 12, y + d - 12], [x + w / 2, y + d - 12], [x + w - 12, y + d - 12]].map(([px, py]) => <FloorEllipse key={`${px}-${py}`} cx={px} cy={py} rx={6} ry={6} z={39} fill="#0B0D10" />)}
      {[[60, 40, "#F4ECD8"], [110, 52, "#E2B23A"], [118, 62, "#B83A3A"], [126, 46, "#2E4FA8"], [104, 66, "#1A1A1A"]].map(([dx, dy, color]) => {
        const [sx, sy] = P(x + (dx as number), y + (dy as number), 41);
        return <circle key={`${dx}-${dy}`} cx={sx} cy={sy} r={4.5} fill={color as string} stroke="#000" strokeWidth={0.6} />;
      })}
      <Line3 a={[x + 30, y + 30, 42]} b={[x + 90, y + 78, 42]} stroke="#C9A26A" sw={2.4} />
    </g>
  );
}

/** Interceptador angular original: asa delta facetada, cabine de sete lugares e dois motores. */
function Ship({ cx, cy, index }: { cx: number; cy: number; index: number }) {
  const z = 34;
  const nose: [number, number] = [cx, cy - 110];
  const wl: [number, number] = [cx - 132, cy + 52];
  const wr: [number, number] = [cx + 132, cy + 52];
  const notchL: [number, number] = [cx - 70, cy + 30];
  const notchR: [number, number] = [cx + 70, cy + 30];
  const tail: [number, number] = [cx, cy + 58];
  const at = (p: [number, number], dz = 0) => P(p[0], p[1], z + dz);
  return (
    <g data-item="nave" data-lugares={7}>
      <polygon points={pts([P(nose[0], nose[1] + 30, 0), P(wl[0] + 20, wl[1], 0), P(tail[0], tail[1] + 10, 0), P(wr[0] - 20, wr[1], 0)])} fill="#000" opacity={0.35} />
      {[[cx - 50, cy + 10], [cx + 50, cy + 10], [cx, cy - 60]].map(([gx, gy]) => <Line3 key={`${gx}${gy}`} a={[gx, gy, 0]} b={[gx, gy, z]} stroke="#3A3F48" sw={5} />)}
      <polygon points={pts([at(nose), at(wl), at(notchL), at(tail), at(notchR), at(wr)])} fill="#5B6370" stroke={COL.ink} strokeWidth={2} />
      <polygon points={pts([at(nose, 10), at([cx - 46, cy + 8], 10), at(tail, 6), at([cx + 46, cy + 8], 10)])} fill="#7A8392" stroke={COL.ink} strokeWidth={1.6} />
      <polygon points={pts([at(nose), at(wl), at(notchL)])} fill="#4C5360" opacity={0.6} />
      <polygon points={pts([at([cx, cy - 86], 12), at([cx - 24, cy - 20], 14), at([cx, cy + 6], 14), at([cx + 24, cy - 20], 14)])} fill="#1D3B4A" stroke="#9FD8E8" strokeWidth={1.6} />
      {Array.from({ length: 7 }, (_, seat) => {
        const sy = cy - 66 + seat * 10;
        const [sx1, sy1] = P(cx - 6, sy, 15 + z);
        return <rect key={seat} x={sx1} y={sy1} width={12} height={5} fill="#9FD8E8" opacity={0.55} />;
      })}
      {[cx - 34, cx + 34].map((ex) => <Box key={ex} x0={ex - 14} y0={cy + 30} x1={ex + 14} y1={cy + 62} z0={z} z1={z + 18} top="#3B414D" front="#2A2E37" side="#262A32" />)}
      <svg x={at([cx, cy - 1], 17)[0] - 15} y={at([cx, cy - 1], 17)[1] - 10} width={30} height={20} viewBox="0 0 1536 1024" overflow="hidden" aria-hidden="true">
        <image href={MISSION_BRAND_ASSET} width={1536} height={1024} />
      </svg>
      <polygon points={pts([at([cx - 110, cy + 44], 1), at([cx - 132, cy + 52], 1), at([cx - 120, cy + 56], 1)])} fill={COL.energy} />
      <polygon points={pts([at([cx + 110, cy + 44], 1), at([cx + 132, cy + 52], 1), at([cx + 120, cy + 56], 1)])} fill={COL.energy} />
      <text x={at([cx - 100, cy + 30], 2)[0]} y={at([cx - 100, cy + 30], 2)[1]} className="map-decal" fontSize={15} fill="#C9D2DE">{`N-${index + 1}`}</text>
    </g>
  );
}

/* ------------------------------------------------------------------ salas */

function Enfermaria() {
  return (
    <g>
      <FloorRect x0={200} y0={60} x1={450} y1={300} fill="url(#hv-quarantine-floor)" />
      <Box x0={250} y0={130} x1={400} y1={210} z1={30} top="#E6EBF1" front="#B9C2CC" side="#A7B0BB" />
      <FloorRect x0={262} y0={140} x1={300} y1={200} z={31} fill="#F5F7FA" />
      {[[470, 110], [470, 250]].map(([bx, by]) => (
        <g key={by}>
          <Box x0={bx} y0={by} x1={bx + 120} y1={by + 70} z1={32} top="#DDE3EA" front="#AEB7C2" side="#9BA5B1" />
          <FloorRect x0={bx + 6} y0={by + 8} x1={bx + 34} y1={by + 62} z={33} fill="#F5F7FA" />
          <FloorRect x0={bx + 40} y0={by + 6} x1={bx + 114} y1={by + 64} z={33} fill="#6E9CB0" />
          <Line3 a={[bx + 126, by + 10, 0]} b={[bx + 126, by + 10, 96]} stroke="#AEB7C2" sw={3} />
          <rect x={P(bx + 126, by + 10, 96)[0] - 7} y={P(bx + 126, by + 10, 96)[1]} width={14} height={20} rx={3} fill="#BFE6F2" opacity={0.8} />
        </g>
      ))}
      <EastPanel x={600} y0={330} y1={390} z0={30} z1={95} fill="#DDE3EA" />
      <Poly p={[P(600, 352, 70), P(600, 368, 70), P(600, 368, 50), P(600, 352, 50)]} fill={COL.life} />
      <Poly p={[P(600, 345, 64), P(600, 375, 64), P(600, 375, 56), P(600, 345, 56)]} fill={COL.life} />
      <FloorEllipse cx={330} cy={480} rx={60} ry={60} fill="none" stroke="#9FD8E8" sw={3} opacity={0.6} />
      <FloorEllipse cx={330} cy={480} rx={44} ry={44} fill="url(#hv-drain)" />
    </g>
  );
}

/** Vidro frontal da cela de quarentena: desenhado depois do conteúdo dinâmico. */
export function QuarantineGlass() {
  return (
    <g className="quarantine-glass">
      <Poly p={[P(200, 300, 0), P(450, 300, 0), P(450, 300, 100), P(200, 300, 100)]} fill={COL.glass} opacity={0.16} stroke="#BFE6F2" sw={2} />
      {/* divisória de vidro com montantes só nas extremidades: a cápsula de Phi fica inteira à vista */}
      {[200, 450].map((x) => <Line3 key={x} a={[x, 300, 0]} b={[x, 300, 100]} stroke="#8FA3B3" sw={5} />)}
      <Line3 a={[200, 300, 0]} b={[450, 300, 0]} stroke="#8FA3B3" sw={4} />
      <Poly p={[P(450, 60, 0), P(450, 300, 0), P(450, 300, 100), P(450, 60, 100)]} fill={COL.glass} opacity={0.1} stroke="#BFE6F2" sw={1.5} />
      <Line3 a={[200, 300, 100]} b={[450, 300, 100]} stroke="#8FA3B3" sw={4} />
    </g>
  );
}

function Biohabitat() {
  const rows = [{ y: 90, stage: 2 as const }, { y: 210, stage: 1 as const }, { y: 330, stage: 0 as const }];
  return (
    <g>
      {rows.map((row, rowIndex) => (
        <g key={row.y}>
          <Box x0={700} y0={row.y} x1={1180} y1={row.y + 80} z1={34} top="#4A3424" front="#5A3E2A" side="#4A3221" />
          <FloorRect x0={708} y0={row.y + 8} x1={1172} y1={row.y + 72} z={34.5} fill="#3A2A1C" />
          {Array.from({ length: 11 }, (_, index) => [0, 1].map((lane) => <Plant key={`${index}-${lane}`} x={728 + index * 42} y={row.y + 24 + lane * 32} stage={((rowIndex + index) % 5 === 0 ? Math.max(0, row.stage - 1) : row.stage) as 0 | 1 | 2} seed={index * 7 + lane * 3 + rowIndex} />))}
          <Pipe path={[[690, row.y + 40], [1190, row.y + 40]]} z={38} stroke="#5FA8C8" sw={2.5} opacity={0.7} />
        </g>
      ))}
      {/* túnel de estufa sobre as duas primeiras fileiras */}
      {[700, 820, 940, 1060, 1180].map((x) => (
        <path key={x} d={`M${P(x, 90, 34)[0]} ${P(x, 90, 34)[1]} Q ${P(x, 210, 150)[0]} ${P(x, 210, 150)[1]} ${P(x, 290, 34)[0]} ${P(x, 290, 34)[1]}`} fill="none" stroke="#BFE6F2" strokeWidth={2.4} opacity={0.55} />
      ))}
      <path d={`M${P(700, 90, 34)[0]} ${P(700, 90, 34)[1]} Q ${P(700, 210, 150)[0]} ${P(700, 210, 150)[1]} ${P(700, 290, 34)[0]} ${P(700, 290, 34)[1]} L ${P(1180, 290, 34)[0]} ${P(1180, 290, 34)[1]} Q ${P(1180, 210, 150)[0]} ${P(1180, 210, 150)[1]} ${P(1180, 90, 34)[0]} ${P(1180, 90, 34)[1]} Z`} fill={COL.glass} opacity={0.09} />
      <Cyl cx={760} cy={500} r={42} z1={96} body="#3D6B7E" top="#6FB3CC" />
      <Pipe path={[[760, 470], [690, 470], [690, 130]]} z={40} stroke="#5FA8C8" sw={3} />
      <Box x0={1250} y0={50} x1={1540} y1={130} z1={45} top="#D8DEE6" front="#A9B3BF" side="#97A1AE" />
      <Box x0={1300} y0={68} x1={1326} y1={96} z0={45} z1={80} top="#E6EBF1" front="#9AA4B0" side="#8892A0" />
      <Cyl cx={1380} cy={88} r={16} z0={45} z1={62} body="#9AA4B0" top="#E6EBF1" />
      <Box x0={1420} y0={60} x1={1500} y1={80} z0={45} z1={92} top="#2A2E37" front="#1C2129" side="#1A1E25" />
      <Box x0={1450} y0={280} x1={1540} y1={440} z1={104} top="#D8DEE6" front="#B4BEC9" side="#A2ACB8" />
      <NorthPanel x0={680} x1={1220} y={50} z0={60} z1={100} fill="#25332A" />
      {[700, 830, 960, 1090].map((x) => <rect key={x} x={P(x, 50, 96)[0]} y={P(x, 50, 96)[1]} width={110} height={18} fill="#1A221C" stroke="#3E5A44" />)}
    </g>
  );
}

function ControlRoom() {
  return (
    <g>
      <NorthPanel x0={1620} x1={2030} y={50} z0={24} z1={100} fill="#1A1F28" />
      {[1640, 1780, 1910].map((x) => (
        <g key={x}>
          <Box x0={x} y0={250} x1={x + 104} y1={310} z1={36} top="#3B414D" front="#2A2E37" side="#262A32" />
          <Box x0={x + 12} y0={256} x1={x + 92} y1={264} z0={36} z1={72} top="#22262E" front="#151A21" side="#12161C" />
        </g>
      ))}
      <Box x0={1700} y0={400} x1={1960} y1={470} z1={30} top="#3B414D" front="#2A2E37" side="#262A32" />
      <FloorRect x0={1712} y0={410} x1={1948} y1={460} z={30.5} fill="#10161E" stroke="#3E4C60" sw={1} />
      <Pipe path={[[1825, 470], [1825, 600]]} z={6} stroke={COL.core} sw={4} opacity={0.6} />
    </g>
  );
}

function Communications() {
  return (
    <g>
      <NorthPanel x0={2120} x1={2290} y={50} z0={30} z1={125} fill="#1A1630" />
      {/* mapa de trajetória na parede: limbo de Marte, órbita e corredor de aproximação (fixo) */}
      <NorthPanel x0={2310} x1={2620} y={50} z0={22} z1={128} fill="#120F20" stroke="#7E86A0" sw={4} />
      {(() => {
        const [ax, ay] = P(2310, 50, 128);
        const [bx, by] = P(2620, 50, 22);
        const w = bx - ax;
        const h = by - ay;
        return (
          <g data-item="trajectory-map">
            {[0.25, 0.5, 0.75].map((t) => <line key={`v${t}`} x1={ax + w * t} y1={ay + 6} x2={ax + w * t} y2={by - 6} stroke="#3B355A" strokeWidth={1} />)}
            {[0.33, 0.66].map((t) => <line key={`h${t}`} x1={ax + 6} y1={ay + h * t} x2={bx - 6} y2={ay + h * t} stroke="#3B355A" strokeWidth={1} />)}
            <path d={`M${ax + w * 0.08} ${by - 4} A ${w * 0.5} ${h * 0.9} 0 0 1 ${ax + w * 0.62} ${by - 4}`} fill="#3A1C14" stroke="#B5583A" strokeWidth={2} />
            <ellipse cx={ax + w * 0.35} cy={by - 4} rx={w * 0.36} ry={h * 0.62} fill="none" stroke="#7C66D6" strokeWidth={1.5} strokeDasharray="6 5" />
            <text x={ax + 10} y={ay + 16} fontSize={11} fontWeight={800} fill="#B7A6FF" className="map-decal">TRAJETÓRIA · ÓRBITA BAIXA</text>
          </g>
        );
      })()}
      <NorthPanel x0={2640} x1={2830} y={50} z0={30} z1={125} fill="#1A1630" />
      <Box x0={2740} y0={330} x1={2830} y1={450} z1={66} top="#3B3656" front="#2A2640" side="#25213A" />
      <EastPanel x={2830} y0={330} y1={450} z0={70} z1={125} fill="#14112A" />
      <Box x0={2150} y0={420} x1={2330} y1={520} z1={40} top="#28233F" front="#1E1A31" side="#1A162B" />
      <Pipe path={[[2120, 590], [2120, 70]]} z={110} stroke="#5A4E86" sw={5} />
    </g>
  );
}

/*
 * Piscina pressurizada (D06B). Leitura em planta: tanque rebaixado com parede interna e nível
 * d'água visíveis, borda de pedra, duas escadas, cascata no muro leste, chuveiro junto à eclusa,
 * três espreguiçadeiras no deque norte, drenagem linear e sinalização de módulo pressurizado.
 * Referências: circulação e borda (Paranal), deque e mobiliário (Tropical Islands), estrutura
 * aparente e vegetação contida (Biosfera 2), escotilha e sinalização de pressão (câmara de Rainier).
 * Escala: uma espreguiçadeira tem o comprimento de um tripulante deitado (≈ 140 unidades).
 */
export const POOL = { x0: 2930, y0: 212, x1: 3240, y1: 440, depth: 60, water: -9, rim: 14 } as const;

function PoolTank() {
  const { x0, y0, x1, y1, depth, water, rim } = POOL;
  const opening = pts([P(x0, y0, 0), P(x1, y0, 0), P(x1, y1, 0), P(x0, y1, 0)]);
  return (
    <g data-item="pool-tank">
      <defs><clipPath id="hv-pool-opening"><polygon points={opening} /></clipPath></defs>
      {/* dreno linear contornando a borda (grelha escura) */}
      <FloorRect x0={x0 - rim - 10} y0={y1 + rim} x1={x1 + rim} y1={y1 + rim + 8} z={0.4} fill="#2A3238" />
      <FloorRect x0={x0 - rim - 10} y0={y0 - rim} x1={x0 - rim} y1={y1 + rim + 8} z={0.4} fill="#2A3238" />
      {Array.from({ length: 22 }, (_, k) => x0 - rim + k * 15).map((x) => <Line3 key={x} a={[x, y1 + rim + 1, 0.6]} b={[x, y1 + rim + 7, 0.6]} stroke="#7F8C94" sw={1.5} />)}
      <g clipPath="url(#hv-pool-opening)">
        {/* fundo, parede norte (azulejo) e a fresta da parede leste: profundidade legível */}
        <FloorRect x0={x0} y0={y0} x1={x1} y1={y1} z={-depth} fill="#0E5C78" />
        <Line3 a={[x0 + 20, (y0 + y1) / 2, -depth]} b={[x1 - 20, (y0 + y1) / 2, -depth]} stroke="#0A3E52" sw={9} />
        <Poly p={[P(x0, y0, 0), P(x1, y0, 0), P(x1, y0, -depth), P(x0, y0, -depth)]} fill="#86C9D8" />
        {Array.from({ length: 10 }, (_, k) => x0 + (k + 1) * 31).map((x) => <Line3 key={x} a={[x, y0, 0]} b={[x, y0, -depth]} stroke="#6FB0C2" sw={1.2} />)}
        {[-20, -40].map((z) => <Line3 key={z} a={[x0, y0, z]} b={[x1, y0, z]} stroke="#6FB0C2" sw={1.2} />)}
        <Poly p={[P(x1, y0, 0), P(x1, y1, 0), P(x1, y1, -depth), P(x1, y0, -depth)]} fill="#5C9FB2" />
        {/* banco submerso no lado leste */}
        <Box x0={x1 - 46} y0={y0} x1={x1} y1={y1} z0={-depth} z1={-30} top="#5EA3B6" front="#4E8FA2" side="#47879A" sw={1} />
        {/* lâmina d'água: nível abaixo da borda, reflexos estáticos */}
        <FloorRect x0={x0} y0={y0} x1={x1} y1={y1} z={water} fill="#1E9CC0" opacity={0.58} />
        <Line3 a={[x0, y0, water]} b={[x1, y0, water]} stroke="#D9F6FF" sw={3} opacity={0.8} />
        {[[2980, 300, 70], [3070, 360, 90], [3150, 270, 60], [3010, 400, 50]].map(([x, y, w]) => (
          <path key={`${x}${y}`} d={`M${P(x, y, water)[0]} ${P(x, y, water)[1]} q ${w / 4} -6 ${w / 2} 0 t ${w / 2} 0`} fill="none" stroke="#CFF6FF" strokeWidth={2.5} opacity={0.55} />
        ))}
      </g>
      {/* borda de pedra (copa) por cima da água */}
      <Box x0={x0 - rim} y0={y0 - rim} x1={x1 + rim} y1={y0} z1={5} top="#E8E1D3" front="#C9BFAE" side="#BDB3A2" sw={1} />
      <Box x0={x0 - rim} y0={y0} x1={x0} y1={y1} z1={5} top="#E8E1D3" front="#C9BFAE" side="#BDB3A2" sw={1} />
      <Box x0={x1} y0={y0} x1={x1 + rim} y1={y1} z1={5} top="#E8E1D3" front="#C9BFAE" side="#BDB3A2" sw={1} />
      <Box x0={x0 - rim} y0={y1} x1={x1 + rim} y1={y1 + rim} z1={5} top="#E8E1D3" front="#C9BFAE" side="#BDB3A2" sw={1} />
      {/* marcação de profundidade gravada na borda */}
      <text x={P(x0 + 30, y1 + 8, 5)[0]} y={P(x0 + 30, y1 + 8, 5)[1] + 5} fontSize={15} fontWeight={800} fill="#33515E" className="map-decal">RASO</text>
      <text x={P(x1 - 70, y1 + 8, 5)[0]} y={P(x1 - 70, y1 + 8, 5)[1] + 5} fontSize={15} fontWeight={800} fill="#33515E" className="map-decal">FUNDO</text>
    </g>
  );
}

/** Escada de aço inox presa à borda norte: corrimãos sobre o deque e degraus na parede interna. */
function PoolLadder({ x }: { x: number }) {
  const { y0, rim } = POOL;
  const rail = (rx: number) => {
    const path = [P(rx, y0 - rim - 16, 0), P(rx, y0 - rim - 16, 58), P(rx, y0 - 8, 70), P(rx, y0 + 2, 52), P(rx, y0 + 2, -34)];
    const d = path.map(([sx, sy], k) => `${k ? "L" : "M"}${sx.toFixed(1)} ${sy.toFixed(1)}`).join(" ");
    return <g key={rx}><path d={d} fill="none" stroke={COL.ink} strokeWidth={9} strokeLinejoin="round" strokeLinecap="round" /><path d={d} fill="none" stroke="#E9F2F5" strokeWidth={5} strokeLinejoin="round" strokeLinecap="round" /></g>;
  };
  return (
    <g data-item="pool-ladder">
      {[-12, -26, -40].map((z) => <Line3 key={z} a={[x, y0 + 2, z]} b={[x + 34, y0 + 2, z]} stroke="#E9F2F5" sw={4} />)}
      {rail(x)}{rail(x + 34)}
      <FloorEllipse cx={x} cy={y0 - rim - 16} rx={7} ry={6} z={0.5} fill="#5D6870" />
      <FloorEllipse cx={x + 34} cy={y0 - rim - 16} rx={7} ry={6} z={0.5} fill="#5D6870" />
    </g>
  );
}

/** Espreguiçadeira de alumínio com almofada; encosto voltado à parede, pés para a água. */
function SunLounger({ x }: { x: number }) {
  const y0 = 64;
  const y1 = 194;
  return (
    <g data-item="sun-lounger">
      <FloorRect x0={x + 2} y0={y0 + 40} x1={x + 66} y1={y1 + 4} z={0.3} fill="#000" opacity={0.1} />
      {[[x + 4, y1 - 6], [x + 58, y1 - 6], [x + 4, y0 + 40], [x + 58, y0 + 40]].map(([lx, ly]) => <Line3 key={`${lx}${ly}`} a={[lx, ly, 0]} b={[lx, ly, 16]} stroke="#8D979E" sw={4} />)}
      <Box x0={x} y0={y0 + 34} x1={x + 62} y1={y1} z0={14} z1={20} top="#D7DEE2" front="#9AA5AC" side="#8A959C" sw={1.2} />
      <FloorRect x0={x + 5} y0={y0 + 40} x1={x + 57} y1={y1 - 6} z={20.5} fill="#E08A4E" />
      {[0.35, 0.6, 0.85].map((t) => <Line3 key={t} a={[x + 5, y0 + 40 + (y1 - y0 - 46) * t, 20.6]} b={[x + 57, y0 + 40 + (y1 - y0 - 46) * t, 20.6]} stroke="#B9663A" sw={1.5} />)}
      <Poly p={[P(x + 2, y0 + 38, 20), P(x + 60, y0 + 38, 20), P(x + 60, y0 + 6, 62), P(x + 2, y0 + 6, 62)]} fill="#E39A62" stroke={COL.ink} sw={1.2} />
      <Poly p={[P(x + 2, y0 + 38, 14), P(x + 2, y0 + 38, 20), P(x + 2, y0 + 6, 62), P(x + 2, y0 + 6, 56)]} fill="#8A959C" stroke={COL.ink} sw={1} />
      {/* toalha dobrada nos pés */}
      <FloorRect x0={x + 10} y0={y1 - 34} x1={x + 52} y1={y1 - 14} z={21} fill="#F2EEE6" stroke="#B8B2A6" sw={1} />
    </g>
  );
}

function Piscina() {
  const { x1, y1 } = POOL;
  return (
    <g data-room="pool-furnished">
      {/* sinalização: módulo pressurizado, manômetro e luz de selo */}
      <g data-item="pool-signage">
      <NorthPanel x0={3168} x1={3286} y={50} z0={52} z1={104} fill="#0B151C" stroke="#9FD8E8" sw={2.5} />
      <text x={P(3227, 50, 92)[0]} y={P(3227, 50, 92)[1] + 4} textAnchor="middle" fontSize={14} fontWeight={800} fill="#CFF6FF" className="map-decal">MÓDULO</text>
      <text x={P(3227, 50, 72)[0]} y={P(3227, 50, 72)[1] + 4} textAnchor="middle" fontSize={14} fontWeight={800} fill="#CFF6FF" className="map-decal">PRESSURIZADO</text>
      <circle cx={P(3140, 50, 82)[0]} cy={P(3140, 50, 82)[1]} r={15} fill="#EDEFF0" stroke={COL.ink} strokeWidth={3} />
      <line x1={P(3140, 50, 82)[0]} y1={P(3140, 50, 82)[1]} x2={P(3140, 50, 82)[0] + 8} y2={P(3140, 50, 82)[1] - 9} stroke="#C2452F" strokeWidth={2.5} />
      <circle cx={P(3140, 50, 82)[0] - 12} cy={P(3140, 50, 82)[1] + 26} r={5} fill="#7FE0A8" stroke={COL.ink} strokeWidth={1.5} />
      </g>

      {[2930, 3022, 3114].map((x) => <SunLounger key={x} x={x} />)}

      <PoolTank />
      <PoolLadder x={2972} />
      <PoolLadder x={3170} />

      {/* cascata curta no muro leste: bica de pedra, lâmina d'água e espuma no ponto de queda */}
      <g data-item="waterfall">
        <Box x0={x1 + 14} y0={262} x1={3290} y1={392} z1={74} top="#56656B" front="#44525A" side="#4C5B62" />
        <Box x0={x1 + 4} y0={294} x1={x1 + 20} y1={360} z0={64} z1={72} top="#7C8B90" front="#5F6E74" side="#6A797F" sw={1} />
        {[[3270, 284], [3276, 330], [3268, 372]].map(([px, py]) => <g key={py}><ellipse cx={P(px, py, 80)[0]} cy={P(px, py, 80)[1]} rx={14} ry={9} fill="#3E8F55" /><ellipse cx={P(px - 6, py - 4, 88)[0]} cy={P(px - 6, py - 4, 88)[1]} rx={9} ry={6} fill="#5DB36F" /></g>)}
        <Poly p={[P(x1 + 6, 298, 66), P(x1 + 6, 356, 66), P(x1 - 2, 356, POOL.water), P(x1 - 2, 298, POOL.water)]} fill="#BFEFFF" opacity={0.92} stroke="#FFFFFF" sw={2} />
        {[306, 318, 330, 342].map((py) => <Line3 key={py} a={[x1 + 5, py, 62]} b={[x1 - 1, py, POOL.water + 4]} stroke="#FFFFFF" sw={1.5} opacity={0.75} />)}
        <FloorEllipse cx={x1 - 10} cy={327} rx={16} ry={30} z={POOL.water} fill="#F2FCFF" opacity={0.75} />
        {[0, 1].map((k) => <FloorEllipse key={k} cx={x1 - 18 - k * 14} cy={327} rx={10 + k * 10} ry={34 + k * 10} z={POOL.water} fill="none" stroke="#E4FAFF" sw={1.5} opacity={0.6 - k * 0.2} />)}
      </g>

      {/* boia e armário de emergência no muro leste */}
      <ellipse cx={P(3290, 412, 64)[0]} cy={P(3290, 412, 64)[1]} rx={9} ry={18} fill="none" stroke="#E2563E" strokeWidth={7} />
      <EastPanel x={3290} y0={532} y1={578} z0={14} z1={84} fill="#C2452F" />
      <Poly p={[P(3290, 544, 58), P(3290, 566, 58), P(3290, 566, 38), P(3290, 544, 38)]} fill="#F4ECD8" />

      {/* chuveiro pré-piscina junto à eclusa: base com ralo, coluna, braço e crivo */}
      <g data-item="pool-shower">
        <Box x0={3236} y0={458} x1={3288} y1={516} z1={3} top="#A7B3BA" front="#7F8A91" side="#77838A" sw={1} />
        {[0, 1, 2, 3].map((k) => <Line3 key={k} a={[3242, 466 + k * 13, 3.3]} b={[3282, 466 + k * 13, 3.3]} stroke="#6E7980" sw={1.5} />)}
        <Line3 a={[3280, 506, 3]} b={[3280, 506, 176]} stroke={COL.ink} sw={10} />
        <Line3 a={[3280, 506, 3]} b={[3280, 506, 176]} stroke="#DCE7EE" sw={6} />
        <Line3 a={[3280, 506, 176]} b={[3254, 488, 176]} stroke="#DCE7EE" sw={6} />
        <FloorEllipse cx={3254} cy={488} rx={15} ry={13} z={170} fill="#9FD8E8" stroke={COL.ink} sw={1.5} />
        <circle cx={P(3280, 506, 92)[0]} cy={P(3280, 506, 92)[1]} r={6} fill="#C2452F" stroke={COL.ink} strokeWidth={1.5} />
        {[0, 1, 2].map((k) => <Line3 key={k} a={[3248 + k * 6, 486 + k * 3, 160]} b={[3248 + k * 6, 486 + k * 3, 120]} stroke="#8DDBF0" sw={2} opacity={0.7} />)}
      </g>
      <g data-item="pool-drain"><FloorEllipse cx={3150} cy={y1 + 70} rx={10} ry={9} z={0.5} fill="#2A3238" stroke="#7F8C94" sw={1.5} /></g>

    </g>
  );
}

/** Sinalização da piscina agora vive na parede norte da sala (sem cúpula sobre a água). */
export function PoolDome() {
  return null;
}

function LifeSupport() {
  return (
    <g>
      <NorthPanel x0={620} x1={900} y={750} z0={22} z1={96} fill="#152A30" />
      <Box x0={600} y0={752} x1={1160} y1={790} z0={74} z1={104} top="#7D8896" front="#5F6A78" side="#55606D" />
      {[700, 860, 1020].map((x) => <Box key={x} x0={x} y0={790} x1={x + 34} y1={812} z0={40} z1={74} top="#7D8896" front="#5F6A78" side="#55606D" />)}
      {[270, 390, 510].map((x) => (
        <Cyl key={x} cx={x} cy={840} r={52} z1={150} body="url(#hv-tank)" top="#CFE3EA">
          <path d={`M${P(x, 840, 100)[0] - 52} ${P(x, 840, 100)[1]} A 52 41.6 0 0 0 ${P(x, 840, 100)[0] + 52} ${P(x, 840, 100)[1]}`} fill="none" stroke={COL.life} strokeWidth={6} />
          <text x={P(x, 840, 70)[0]} y={P(x, 840, 70)[1] + 40} textAnchor="middle" fontSize={22} className="map-decal" fill="#16343C">O₂</text>
        </Cyl>
      ))}
      <Pipe path={[[300, 900], [300, 965], [900, 965], [900, 1110]]} z={30} stroke="#7FB8C6" sw={6} />
      <Pipe path={[[420, 900], [420, 965]]} z={30} stroke="#7FB8C6" sw={6} />
      <Pipe path={[[540, 900], [540, 965]]} z={30} stroke="#7FB8C6" sw={6} />
      {[{ y0: 770, y1: 860 }, { y0: 870, y1: 960 }, { y0: 1080, y1: 1170 }, { y0: 1180, y1: 1270 }].map(({ y0, y1 }) => (
        <g key={y0}>
          <Box x0={1080} y0={y0} x1={1160} y1={y1} z1={96} top="#5F6A78" front="#3E4651" side="#36404A" />
          <Poly p={[P(1080, y0 + 12, 84), P(1080, y1 - 12, 84), P(1080, y1 - 12, 20), P(1080, y0 + 12, 20)]} fill="url(#hv-grille)" />
        </g>
      ))}
      <Box x0={820} y0={1110} x1={960} y1={1210} z1={88} top="#6B7684" front="#4B5562" side="#424B57" />
      <Box x0={70} y0={1080} x1={170} y1={1240} z1={92} top="#4A4F5A" front="#2A2E37" side="#30353F" />
      <Poly p={[P(70, 1110, 10), P(70, 1210, 10), P(70, 1210, 80), P(70, 1110, 80)]} fill="#1F242C" stroke="#E8C66A" sw={3} />
      <FloorRect x0={190} y0={1110} x1={260} y1={1210} fill="url(#hv-hazard)" opacity={0.8} />
    </g>
  );
}

function Energy() {
  return (
    <g>
      <FloorRect x0={2100} y0={870} x1={2400} y1={890} fill="url(#hv-hazard)" opacity={0.7} />
      {[0, 1, 2, 3, 4, 5].map((index) => (
        <Box key={index} x0={2110 + index * 46} y0={760} x1={2150 + index * 46} y1={850} z1={92} top="#3A3428" front="#2B261D" side="#252018" />
      ))}
      {[2690, 2810].map((x) => (
        <g key={x}>
          <Cyl cx={x} cy={830} r={50} z1={118} body="#6B5A3A" top="#9A8556" />
          <polygon points={pts(Array.from({ length: 6 }, (_, index) => { const a = (Math.PI / 3) * index; return P(x + Math.cos(a) * 30, 830 + Math.sin(a) * 30, 119); }))} fill="#2B261D" stroke={COL.energy} strokeWidth={2} />
        </g>
      ))}
      <EastPanel x={2910} y0={920} y1={1100} z0={20} z1={100} fill="#2A2620" />
      {[0, 1, 2].map((bar) => <FloorRect key={bar} x0={2140} y0={1060 + bar * 16} x1={2720} y1={1068 + bar * 16} fill="#B87333" stroke="#6A3E18" sw={1} />)}
      <Pipe path={[[2690, 880], [2690, 1060]]} z={4} stroke="#D96B2B" sw={5} />
      <Pipe path={[[2810, 880], [2810, 1000], [2720, 1060]]} z={4} stroke="#D96B2B" sw={5} />
      <Pipe path={[[2140, 1076], [2070, 1020]]} z={4} stroke="#D96B2B" sw={5} />
      <Box x0={2600} y0={1220} x1={2690} y1={1280} z1={44} top="#C24A2C" front="#922F1A" side="#7E2816" />
      {[2612, 2632, 2652, 2672].map((x) => <Line3 key={x} a={[x, 1230, 44]} b={[x, 1230, 74]} stroke="#E8C66A" sw={3} />)}
      {Array.from({ length: 4 }, (_, index) => {
        const cx = 2250 + index * 110;
        const cy = 1230;
        return <polygon key={index} points={pts(Array.from({ length: 6 }, (_, k) => { const a = (Math.PI / 3) * k; return P(cx + Math.cos(a) * 36, cy + Math.sin(a) * 36, 0.5); }))} fill="none" stroke={COL.energy} strokeWidth={2} opacity={0.35} />;
      })}
    </g>
  );
}

function NucleoHall() {
  return (
    <g>
      {[[1250, 760], [1920, 760], [1250, 1210], [1920, 1210]].map(([x, y]) => (
        <g key={`${x}${y}`}>
          <Box x0={x} y0={y} x1={x + 80} y1={y + 60} z1={82} top="#3B414D" front="#2A2E37" side="#262A32" />
          <rect x={P(x + 12, y + 60, 64)[0]} y={P(x + 12, y + 60, 64)[1]} width={52} height={16} fill="#10161E" stroke="#3E4C60" />
        </g>
      ))}
      <FloorEllipse cx={1625} cy={1010} rx={190} ry={190} fill="none" stroke="#E8C66A" sw={4} opacity={0.45} />
      <FloorEllipse cx={1625} cy={1010} rx={160} ry={160} fill="url(#hv-hazard)" opacity={0.25} />
      <Pipe path={[[1625, 1010], [1210, 1020]]} z={3} stroke="#2E3A2A" sw={14} />
      <Pipe path={[[1625, 1010], [2040, 1020]]} z={3} stroke="#2E3A2A" sw={14} />
      <Pipe path={[[1625, 1010], [1625, 730]]} z={3} stroke="#2E3A2A" sw={14} />
    </g>
  );
}

function Dormitorio() {
  return (
    <g>
      {Array.from({ length: 7 }, (_, index) => <Bunk key={`n${index}`} x={196 + index * 108} y={1462} index={index} />)}
      <EastPanel x={940} y0={1620} y1={1760} z0={0} z1={100} fill="#4E5662" />
      {[1640, 1675, 1710].map((y) => <Line3 key={y} a={[940, y, 4]} b={[940, y, 96]} stroke="#2A2E37" sw={2} />)}
      <FloorEllipse cx={560} cy={1690} rx={120} ry={46} fill="#5A4E3E" opacity={0.7} />
      <Box x0={330} y0={1660} x1={380} y1={1700} z1={30} top="#6B5A44" front="#4E4232" side="#45392B" />
      <FloorRect x0={338} y0={1666} x1={372} y1={1690} z={31} fill="#C9B27A" />
      <Cyl cx={880} cy={1650} r={14} z1={30} body="#6B4A2E" top="#3E6A45" />
      {Array.from({ length: 7 }, (_, index) => <Bunk key={`s${index}`} x={196 + index * 108} y={1762} index={index + 7} />)}
    </g>
  );
}

function Refeitorio() {
  return (
    <g>
      <NorthPanel x0={1010} x1={1560} y={1460} z0={60} z1={100} fill="#3A3F48" />
      {[1030, 1150, 1270, 1390].map((x) => <rect key={x} x={P(x, 1460, 96)[0]} y={P(x, 1460, 96)[1]} width={100} height={12} fill="#2A2E37" />)}
      {[1040, 1066, 1092, 1170, 1196, 1300, 1326, 1352, 1420, 1446].map((x, index) => <rect key={x} x={P(x, 1460, 96)[0] + 4} y={P(x, 1460, 96)[1] - 14} width={14} height={14} rx={2} fill={["#C9A26A", "#B8473A", "#E8D7A0", "#6E9CB0"][index % 4]} />)}
      <Box x0={1010} y0={1462} x1={1560} y1={1532} z1={40} top="#B9C2CC" front="#6F7888" side="#5F6876" />
      {[[1090, 1490], [1130, 1490], [1090, 1514], [1130, 1514]].map(([x, y]) => <FloorEllipse key={`${x}${y}`} cx={x} cy={y} rx={12} ry={10} z={40.5} fill="#2A2E37" stroke="#E2563E" sw={1.5} />)}
      <FloorRect x0={1240} y0={1474} x1={1320} y1={1520} z={40.5} fill="#7E8C9A" stroke="#4E5662" sw={1} />
      <FloorRect x0={1400} y0={1478} x1={1450} y1={1514} z={40.5} fill="#C9A26A" />
      <Box x0={1060} y0={1462} x1={1180} y1={1500} z0={86} z1={104} top="#8E98A6" front="#6F7888" side="#5F6876" />
      <Box x0={1590} y0={1462} x1={1680} y1={1560} z1={108} top="#DDE3EA" front="#B9C2CC" side="#A7B0BB" />
      <EastPanel x={1680} y0={1580} y1={1720} z0={0} z1={96} fill="#4E4232" />
      {[20, 46, 72].map((z) => <Poly key={z} p={[P(1680, 1585, z), P(1680, 1715, z), P(1680, 1715, z + 4), P(1680, 1585, z + 4)]} fill="#2A2420" />)}
      {[1600, 1760].map((ty) => (
        <Fragment key={ty}>
          {Array.from({ length: 7 }, (_, index) => <Chair key={`n${index}`} x={1072 + index * 70} y={ty - 36} back="n" />)}
          <Box x0={1060} y0={ty} x1={1560} y1={ty + 56} z1={32} top="#2F5FA0" front="#22477A" side="#1E3E6A" />
          {Array.from({ length: 7 }, (_, index) => (
            <g key={`t${index}`}>
              <FloorRect x0={1078 + index * 70} y0={ty + 6} x1={1104 + index * 70} y1={ty + 22} z={32.5} fill="#B9C2CC" />
              <FloorRect x0={1078 + index * 70} y0={ty + 34} x1={1104 + index * 70} y1={ty + 50} z={32.5} fill="#B9C2CC" />
            </g>
          ))}
          {Array.from({ length: 7 }, (_, index) => <Chair key={`s${index}`} x={1072 + index * 70} y={ty + 64} back="s" />)}
        </Fragment>
      ))}
    </g>
  );
}

function Bar() {
  return (
    <g>
      <NorthPanel x0={1760} x1={2160} y={1460} z0={50} z1={100} fill="#3A2A20" />
      {[56, 78].map((z) => <Poly key={z} p={[P(1770, 1460, z), P(2150, 1460, z), P(2150, 1460, z + 3), P(1770, 1460, z + 3)]} fill="#1E1510" />)}
      {Array.from({ length: 22 }, (_, index) => {
        const [x, y] = P(1780 + index * 17, 1460, 60 + (index % 2) * 22);
        return <rect key={index} x={x} y={y - 16} width={8} height={16} rx={2} fill={["#4F8A5B", "#B8743A", "#6E9CB0", "#C9A26A", "#8A4A3E"][index % 5]} />;
      })}
      <Box x0={1760} y0={1468} x1={2160} y1={1532} z1={42} top="#2A1C14" front="#5A3A26" side="#4A2F1F" />
      {Array.from({ length: 6 }, (_, index) => <Cyl key={index} cx={1795 + index * 66} cy={1566} r={14} z1={34} body="#3A3F48" top="#B8473A" />)}
      {[2230, 2450, 2670].map((x) => <PoolTable key={x} x={x} y={1600} />)}
      <EastPanel x={2910} y0={1600} y1={1720} z0={20} z1={100} fill="#3A2A20" />
      {[1610, 1630, 1650, 1670, 1690, 1710].map((y) => <Line3 key={y} a={[2910, y, 24]} b={[2910, y, 96]} stroke="#C9A26A" sw={2} />)}
      <Box x0={1760} y0={1760} x1={1980} y1={1820} z1={26} top="#5A4E86" front="#433A66" side="#3A3258" />
      <Box x0={1760} y0={1740} x1={1980} y1={1760} z0={0} z1={56} top="#5A4E86" front="#4C4272" side="#3A3258" />
      <Box x0={1800} y0={1840} x1={1920} y1={1890} z1={22} top="#6B5A44" front="#4E4232" side="#45392B" />
      <FloorRect x0={1820} y0={1850} x1={1846} y1={1866} z={22.5} fill="#E8D7A0" />
      <Box x0={2010} y0={1820} x1={2070} y1={1880} z1={30} top="#5A4E86" front="#433A66" side="#3A3258" />
      <Cyl cx={2110} cy={1870} r={18} z1={26} body="#6B4A2E" top="#3E6A45" />
      <Plant x={2110} y={1870} stage={2} seed={3} />
      <EastPanel x={2910} y0={1760} y1={1880} z0={0} z1={92} fill="#4E4232" />
    </g>
  );
}

function Hangar() {
  return (
    <g>
      {[850, 1100, 1350, 1600].map((y) => <FloorEllipse key={y} cx={3135} cy={y} rx={140} ry={110} fill="none" stroke="#E8C66A" sw={3} opacity={0.5} />)}
      <Line3 a={[3135, 760]} b={[3135, 1700]} stroke="#E8C66A" sw={3} dash="18 12" opacity={0.4} />
      <EastPanel x={3290} y0={1000} y1={1500} z0={0} z1={130} fill="#3A3F48" />
      {[1040, 1120, 1200, 1280, 1360, 1440].map((y) => <Poly key={y} p={[P(3290, y, 10), P(3290, y + 40, 10), P(3290, y + 40, 20), P(3290, y, 20)]} fill="#E8C66A" opacity={0.7} />)}
      <EastPanel x={3290} y0={1720} y1={1890} z0={20} z1={110} fill="#2A2E37" />
      {[[1740, 60], [1780, 40], [1820, 70], [1860, 50]].map(([y, h]) => <Poly key={y} p={[P(3290, y, 40), P(3290, y + 14, 40), P(3290, y + 14, 40 + h), P(3290, y, 40 + h)]} fill="#9AA4B0" />)}
      <Box x0={2990} y0={1760} x1={3150} y1={1830} z1={42} top="#6B5A44" front="#4E4232" side="#45392B" />
      <Box x0={3100} y0={1770} x1={3130} y1={1800} z0={42} z1={64} top="#5F6A78" front="#3E4651" side="#36404A" />
      <Box x0={3180} y0={1830} x1={3240} y1={1890} z1={50} top="#C24A2C" front="#922F1A" side="#7E2816" />
      {[850, 1100, 1350, 1600].map((y, index) => <Ship key={y} cx={3135} cy={y} index={index} />)}
    </g>
  );
}

function Doca() {
  return (
    <g>
      <Box x0={340} y0={-150} x1={430} y1={30} z1={62} top="#59606D" front="#2A2E37" side="#343944" />
      {[-130, -90, -50, -10].map((y) => <Poly key={y} p={[P(340, y, 0), P(340, y + 10, 0), P(340, y + 10, 62), P(340, y, 62)]} fill="#1F242C" />)}
      <Cyl cx={385} cy={-230} r={110} z1={22} body="#2A2E37" top="#3B414D" />
      <FloorEllipse cx={385} cy={-230} rx={80} ry={80} z={22.5} fill="none" stroke="#E8C66A" sw={4} />
      <FloorEllipse cx={385} cy={-230} rx={46} ry={46} z={22.5} fill="#1A1D24" stroke="#59606D" sw={3} />
    </g>
  );
}

function ShieldTower() {
  return (
    <g>
      <Box x0={1790} y0={-90} x1={1860} y1={-30} z1={40} top="#59606D" front="#2A2E37" side="#343944" />
      <Cyl cx={1825} cy={-60} r={18} z0={40} z1={210} body="#6F7888" top="#9AA4B0" />
      <Cyl cx={1825} cy={-60} r={46} z0={210} z1={226} body="#4E5662" top="#8FD3FF" />
      <Pipe path={[[1825, -30], [1825, 30]]} z={4} stroke="#2E3A2A" sw={10} />
    </g>
  );
}

function Antenna() {
  return (
    <g>
      <Line3 a={[2800, 20, 140]} b={[2800, 20, 420]} stroke="#9AA4B0" sw={6} />
      {[200, 260, 320, 380].map((z) => <Line3 key={z} a={[2770, 20, z]} b={[2830, 20, z]} stroke="#9AA4B0" sw={3} />)}
      <Box x0={2570} y0={-130} x1={2670} y1={-70} z1={40} top="#59606D" front="#2A2E37" side="#343944" />
      <Line3 a={[2620, -100, 40]} b={[2620, -100, 110]} stroke="#8E98A6" sw={8} />
    </g>
  );
}

/* ------------------------------------------------------------------ composição */

const INNER_TINT: Record<string, string> = {
  enfermaria: "#56606C",
  biohabitat: "#33463A",
  communications: "#2E2A48",
  piscina: "#4A5F6C",
  life_support: "#2C4248",
  energy: "#40382A",
  hangar: "#3A3F48",
  dormitorio: "#4A4540",
  refeitorio: "#4A4F58",
  bar: "#42322A",
};

/** Paredes do fundo e mobília: tudo o que fica atrás dos astronautas. */
export function Structures() {
  return (
    <g className="structures">
      <Antenna />
      <ShieldTower />
      <Doca />
      <BackWalls room={ZONES.enfermaria.rooms[0]} zone="enfermaria" inner={INNER_TINT.enfermaria} />
      <Enfermaria />
      <BackWalls room={ZONES.biohabitat.rooms[0]} zone="biohabitat" inner={INNER_TINT.biohabitat} />
      <Biohabitat />
      <BackWalls room={ZONES.nucleo.rooms[0]} zone="nucleo" roomIndex={0} />
      <ControlRoom />
      <BackWalls room={ZONES.communications.rooms[0]} zone="communications" inner={INNER_TINT.communications} />
      <Communications />
      <BackWalls room={ZONES.piscina.rooms[0]} zone="piscina" inner={INNER_TINT.piscina} />
      <Piscina />
      <BackWalls room={ZONES.life_support.rooms[0]} zone="life_support" inner={INNER_TINT.life_support} />
      <LifeSupport />
      <BackWalls room={ZONES.nucleo.rooms[1]} zone="nucleo" roomIndex={1} />
      <NucleoHall />
      <BackWalls room={ZONES.energy.rooms[0]} zone="energy" inner={INNER_TINT.energy} />
      <Energy />
      <BackWalls room={ZONES.hangar.rooms[0]} zone="hangar" inner={INNER_TINT.hangar} />
      <Hangar />
      <BackWalls room={ZONES.dormitorio.rooms[0]} zone="dormitorio" inner={INNER_TINT.dormitorio} />
      <Dormitorio />
      <BackWalls room={ZONES.refeitorio.rooms[0]} zone="refeitorio" inner={INNER_TINT.refeitorio} />
      <Refeitorio />
      <BackWalls room={ZONES.bar.rooms[0]} zone="bar" inner={INNER_TINT.bar} />
      <Bar />
    </g>
  );
}

/** Paredes sul cortadas, por cima de tudo o que está dentro das salas. */
export function FrontWalls() {
  return (
    <g className="front-walls">
      {Object.values(ZONES).filter((zone) => zone.id !== "doca").map((zone) => zone.rooms.map((room, index) => <FrontWall key={`${zone.id}${index}`} room={room} zone={zone.id} roomIndex={index} />))}
    </g>
  );
}
