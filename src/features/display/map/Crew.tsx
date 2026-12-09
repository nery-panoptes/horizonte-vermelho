import type { SectorId } from "../../../domain";
import { MISSION_BRAND_ASSET } from "../../../components/MissionBrand";
import { COL } from "./art/prim";
import { STATIONS, ZONES } from "./layout";
import type { MapEffect } from "./mapEvents";
import { runRoute, type PlacedCrew } from "./mapState";
import { P } from "./projection";

/** Escala dos sprites 3/4 no mapa (viewBox 0 −20 120 220, âncora no chão em 60,188). */
export const SPRITE_SCALE = 0.44;
const SW = 120 * SPRITE_SCALE;
const SH = 220 * SPRITE_SCALE;
const AX = 60 * SPRITE_SCALE;
const AY = 208 * SPRITE_SCALE;

export const SECTOR_COLOR: Record<SectorId, string> = {
  life_support: COL.life,
  energy: COL.energy,
  biohabitat: COL.bio,
  communications: COL.comms,
};

/** Linha do tempo da corrida aos postos; a abertura (`Opening.tsx`) converte o seu instante para esta escala. */
export const WAVE_TIMELINE = { flash: 0, powerDown: 2200, electricFail: 3300, reboot: 5000, runStart: 5200, clockStart: 7200, runEnd: 8800 };

function along(route: Array<[number, number]>, t: number): { x: number; y: number; dir: 1 | -1 } {
  const lengths = route.slice(1).map((point, index) => Math.hypot(point[0] - route[index][0], point[1] - route[index][1]));
  const total = lengths.reduce((sum, value) => sum + value, 0) || 1;
  let remaining = Math.max(0, Math.min(1, t)) * total;
  for (let index = 0; index < lengths.length; index += 1) {
    if (remaining <= lengths[index] || index === lengths.length - 1) {
      const [x0, y0] = route[index];
      const [x1, y1] = route[index + 1];
      const k = lengths[index] === 0 ? 1 : Math.min(1, remaining / lengths[index]);
      return { x: x0 + (x1 - x0) * k, y: y0 + (y1 - y0) * k, dir: x1 > x0 ? 1 : x1 < x0 ? -1 : 1 };
    }
    remaining -= lengths[index];
  }
  const last = route[route.length - 1];
  return { x: last[0], y: last[1], dir: 1 };
}

/** Posição do astronauta durante a corrida aos postos, ou null se a corrida não se aplica. */
export function runPosition(sectorId: SectorId, slot: number, elapsedMs: number): { x: number; y: number; dir: 1 | -1; running: boolean } | null {
  const start = WAVE_TIMELINE.runStart + slot * 140;
  const duration = WAVE_TIMELINE.runEnd - WAVE_TIMELINE.runStart - 4 * 140;
  const route = runRoute(sectorId, slot);
  if (elapsedMs < start) return { x: route[0][0], y: route[0][1], dir: 1, running: false };
  const t = (elapsedMs - start) / duration;
  if (t >= 1) return null;
  const point = along(route, t);
  return { ...point, running: true };
}

interface SpriteProps {
  crew: PlacedCrew;
  x: number;
  y: number;
  facing: 1 | -1;
  pose: "posto" | "acao";
  running?: boolean;
  emergency?: boolean;
  badge?: { text: string; tone: "ok" | "warn" | "crit" } | null;
}

function Sprite({ crew, x, y, facing, pose, running, emergency, badge }: SpriteProps) {
  const [sx, sy] = P(x, y, 0);
  const href = pose === "acao" ? crew.spriteAction : crew.sprite;
  const flip = facing === 1 ? `translate(${sx * 2} 0) scale(-1 1)` : undefined;
  const color = SECTOR_COLOR[crew.sectorId];
  return (
    <g className={`astro${running ? " astro--run" : ""}${pose === "acao" ? " astro--acao" : ""}${emergency ? " astro--emerg" : ""}`} data-sector={crew.sectorId} data-leader={crew.member.isLeader || undefined} data-code={crew.member.identity?.code} data-participant={crew.member.participant.id}>
      <ellipse cx={sx} cy={sy} rx={SW * 0.36} ry={SW * 0.13} fill="#000" opacity={0.42} />
      {crew.member.isLeader && <ellipse cx={sx} cy={sy} rx={SW * 0.5} ry={SW * 0.18} fill="none" stroke={COL.ivory} strokeWidth={2.5} strokeDasharray="6 4" opacity={0.85} />}
      {!crew.member.isLeader && <ellipse cx={sx} cy={sy} rx={SW * 0.44} ry={SW * 0.16} fill="none" stroke={color} strokeWidth={2} opacity={0.55} />}
      <g transform={flip}>
        <image href={href} x={sx - AX} y={sy - AY} width={SW} height={SH} preserveAspectRatio="xMidYMid meet" />
      </g>
      <g className="mission-patch" aria-hidden="true">
        <circle cx={sx} cy={sy - 47} r={7.5} fill="#080B10" stroke={COL.ivory} strokeWidth={1.25} />
        <svg x={sx - 6.2} y={sy - 53.2} width={12.4} height={12.4} viewBox="190 0 1120 900" preserveAspectRatio="xMidYMid slice" overflow="hidden">
          <image href={MISSION_BRAND_ASSET} x={0} y={0} width={1536} height={1024} />
        </svg>
      </g>
      {badge && (
        <g className={`astro-badge astro-badge--${badge.tone}`} transform={`translate(${sx} ${sy - AY - 14})`}>
          <rect x={-badge.text.length * 7.6 - 14} y={-24} width={badge.text.length * 15.2 + 28} height={34} rx={17} fill={badge.tone === "ok" ? "#123222" : badge.tone === "warn" ? "#3A2610" : "#3D1218"} stroke={badge.tone === "ok" ? COL.ok : badge.tone === "warn" ? COL.warn : COL.crit} strokeWidth={2.5} />
          <text y={0} textAnchor="middle" fontSize={22} fontWeight={700} fill={COL.ivory} className="map-decal">{badge.text}</text>
        </g>
      )}
    </g>
  );
}

const RESULT_BADGE: Record<string, { symbol: string; tone: "ok" | "warn" | "crit" }> = {
  correct: { symbol: "✓", tone: "ok" },
  wrong: { symbol: "⚠", tone: "warn" },
  repeat: { symbol: "⬣", tone: "crit" },
  timeout: { symbol: "⧗", tone: "crit" },
};

function firstName(name: string): string {
  return name.trim().split(/\s+/)[0]?.slice(0, 14) ?? name;
}

/** Ponto de emergência do setor: o astronauta sai do posto para o equipamento crítico. */
function emergencyOffset(sectorId: SectorId, slot: number): [number, number] {
  const station = STATIONS[sectorId][slot];
  const dx = station.ex - station.x;
  const dy = station.ey - station.y;
  const length = Math.hypot(dx, dy) || 1;
  return [station.x + (dx / length) * 46, station.y + (dy / length) * 30];
}

export function CrewLayer({ crew, effects, waveElapsedMs, animate, working = null }: { crew: PlacedCrew[]; effects: MapEffect[]; waveElapsedMs: number | null; animate: boolean; working?: SectorId | null }) {
  const answers = new Map<string, Extract<MapEffect, { kind: "answer" }>>();
  effects.forEach((effect) => {
    if (effect.kind === "answer") answers.set(`${effect.sectorId}:${effect.actorSlot}`, effect);
  });
  const items = crew.map((member) => {
    const answer = answers.get(`${member.sectorId}:${member.slot}`);
    let x = member.x;
    let y = member.y;
    let facing = member.facing;
    let running = false;
    if (waveElapsedMs !== null && animate && !member.atLeisure) {
      const run = runPosition(member.sectorId, member.slot, waveElapsedMs);
      if (run) {
        x = run.x;
        y = run.y;
        facing = run.dir;
        running = run.running;
      }
    }
    const emergency = answer && (answer.result === "repeat" || answer.result === "timeout");
    if (emergency && !running) [x, y] = emergencyOffset(member.sectorId, member.slot);
    const badge = answer ? { text: `${RESULT_BADGE[answer.result].symbol} ${firstName(answer.participantName)}${answer.offFrame ? " · equipe" : ""}`, tone: RESULT_BADGE[answer.result].tone } : null;
    // Setor em tarefa exclusiva (módulo de Phi em Energia): a equipe trabalha nos postos.
    const busy = working === member.sectorId;
    return { member, x, y, facing, running, pose: ((answer || busy) && !running ? "acao" : "posto") as "posto" | "acao", emergency: Boolean(emergency), badge };
  });
  items.sort((a, b) => a.y - b.y);
  return (
    <g className="layer-crew">
      {items.map((item) => <Sprite key={item.member.member.participant.id} crew={item.member} x={item.x} y={item.y} facing={item.facing} pose={item.pose} running={item.running} emergency={item.emergency} badge={item.badge} />)}
    </g>
  );
}

/** Marcador “+1/+2 fora de quadro” no piso do setor. */
export function OffFrameTag({ sectorId, count }: { sectorId: SectorId; count: number }) {
  if (count <= 0) return null;
  const room = ZONES[sectorId].rooms[0];
  const [x, y] = P(room.x1 - 210, room.y1 - 34, 0);
  return (
    <g className="offframe-tag" data-sector={sectorId}>
      <rect x={x} y={y - 26} width={190} height={40} rx={20} fill="#0B0E13" opacity={0.86} stroke={SECTOR_COLOR[sectorId]} strokeWidth={2.5} strokeDasharray="7 5" />
      <text x={x + 95} y={y + 2} textAnchor="middle" fontSize={22} fontWeight={700} fill={COL.ivory} className="map-decal">+{count} Fora de quadro</text>
    </g>
  );
}
