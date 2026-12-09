import { memo } from "react";
import { MISSION_BRAND_ASSET } from "../../../../components/MissionBrand";
import { P } from "../projection";
import { Exterior, Floors, FrontWalls, Slab, Structures } from "./rooms";

/** Camadas que não mudam: desenhadas uma única vez por montagem. */
export const StaticGround = memo(function StaticGround() {
  return (
    <g className="layer-ground" aria-hidden="true">
      <Exterior />
      <Slab />
      <Floors />
    </g>
  );
});

export const StaticStructures = memo(function StaticStructures() {
  return <g className="layer-structures" aria-hidden="true"><Structures /></g>;
});

/** Bandeira oficial da missão, instalada junto ao acesso externo da base. */
export const MissionFlag = memo(function MissionFlag() {
  const [x, y] = P(170, 640, 0);
  return (
    <g className="mission-flag" aria-label="Bandeira da Missão Horizonte Vermelho">
      <line x1={x} y1={y + 24} x2={x} y2={y - 238} stroke="#AAB3BF" strokeWidth={8} />
      <circle cx={x} cy={y - 244} r={10} fill="#E8C66A" stroke="#0B0E13" strokeWidth={3} />
      <rect x={x + 8} y={y - 236} width={300} height={196} rx={4} fill="#070A0E" stroke="#C9D2DE" strokeWidth={5} />
      <image href={MISSION_BRAND_ASSET} x={x + 12} y={y - 232} width={292} height={188} preserveAspectRatio="xMidYMid meet" />
      <path d={`M ${x + 8} ${y - 40} Q ${x + 154} ${y - 22} ${x + 308} ${y - 40}`} fill="none" stroke="#7B2F21" strokeWidth={4} opacity={0.7} />
    </g>
  );
});

export const StaticFront = memo(function StaticFront() {
  return <g className="layer-front" aria-hidden="true"><FrontWalls /></g>;
});
