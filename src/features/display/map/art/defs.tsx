import { floorMatrix } from "../projection";

const FM = floorMatrix(0);

function Tiles({ id, size, base, line, lineWidth = 2 }: { id: string; size: number; base: string; line: string; lineWidth?: number }) {
  return (
    <pattern id={id} width={size} height={size} patternUnits="userSpaceOnUse" patternTransform={FM}>
      <rect width={size} height={size} fill={base} />
      <path d={`M0 0 H${size} M0 0 V${size}`} stroke={line} strokeWidth={lineWidth} fill="none" />
    </pattern>
  );
}

/** Gradientes, padrões de piso e símbolos. Tudo local: nenhum recurso externo. */
export function MapDefs() {
  return (
    <defs>
      <linearGradient id="hv-ground" x1="0" y1="0" x2="0" y2="1">
        <stop offset="0" stopColor="#4A2416" />
        <stop offset="0.4" stopColor="#5C2F1F" />
        <stop offset="1" stopColor="#3A1C11" />
      </linearGradient>
      <linearGradient id="hv-sky" x1="0" y1="0" x2="0" y2="1">
        <stop offset="0" stopColor="#1A0F0C" />
        <stop offset="1" stopColor="#5A3022" />
      </linearGradient>
      <linearGradient id="hv-haze" x1="0" y1="0" x2="0" y2="1">
        <stop offset="0" stopColor="#8A4A30" stopOpacity="0.45" />
        <stop offset="1" stopColor="#8A4A30" stopOpacity="0" />
      </linearGradient>
      <linearGradient id="hv-tank" x1="0" y1="0" x2="1" y2="0">
        <stop offset="0" stopColor="#6E8C96" />
        <stop offset="0.4" stopColor="#B9D3DB" />
        <stop offset="1" stopColor="#5B7882" />
      </linearGradient>
      <radialGradient id="hv-lamp" cx="0.5" cy="0.5" r="0.5">
        <stop offset="0" stopColor="#FFE2A8" stopOpacity="0.55" />
        <stop offset="1" stopColor="#FFE2A8" stopOpacity="0" />
      </radialGradient>
      <radialGradient id="hv-core-glow" cx="0.5" cy="0.5" r="0.5">
        <stop offset="0" stopColor="#D8FF6A" stopOpacity="0.55" />
        <stop offset="0.6" stopColor="#A8E04A" stopOpacity="0.16" />
        <stop offset="1" stopColor="#A8E04A" stopOpacity="0" />
      </radialGradient>
      <linearGradient id="hv-core-fluid" x1="0" y1="0" x2="0" y2="1">
        <stop offset="0" stopColor="#E6FF8A" />
        <stop offset="0.5" stopColor="#B4E84A" />
        <stop offset="1" stopColor="#6FA82A" />
      </linearGradient>
      <radialGradient id="hv-room-light" cx="0.5" cy="0.5" r="0.5">
        <stop offset="0" stopColor="#fff" stopOpacity="0.9" />
        <stop offset="1" stopColor="#fff" stopOpacity="0" />
      </radialGradient>

      <Tiles id="hv-tile-clean" size={40} base="#46505C" line="#3A434E" />
      <Tiles id="hv-tile-bio" size={44} base="#2C3A2C" line="#24301F" />
      <Tiles id="hv-tile-comms" size={44} base="#2A2640" line="#221F36" />
      <Tiles id="hv-tile-pool" size={30} base="#C9D6DE" line="#A9B8C2" />
      <Tiles id="hv-tile-life" size={48} base="#2A3A41" line="#22303A" />
      <Tiles id="hv-corridor" size={60} base="#30343C" line="#272A31" />
      <Tiles id="hv-carpet" size={24} base="#3E3A38" line="#393533" lineWidth={1} />
      <pattern id="hv-tile-energy" width={56} height={56} patternUnits="userSpaceOnUse" patternTransform={FM}>
        <rect width="56" height="56" fill="#2E2A23" />
        <path d="M0 0H56M0 0V56" stroke="#262219" strokeWidth="2" />
        <circle cx="28" cy="28" r="3" fill="#3A3428" />
      </pattern>
      <pattern id="hv-grate" width={30} height={30} patternUnits="userSpaceOnUse" patternTransform={FM}>
        <rect width="30" height="30" fill="#24282F" />
        <path d="M0 15H30M15 0V30" stroke="#1B1E24" strokeWidth="5" />
      </pattern>
      <pattern id="hv-concrete" width={120} height={120} patternUnits="userSpaceOnUse" patternTransform={FM}>
        <rect width="120" height="120" fill="#34373D" />
        <path d="M0 0H120M0 0V120" stroke="#2A2D32" strokeWidth="3" />
        <circle cx="40" cy="70" r="6" fill="#2E3136" />
      </pattern>
      <pattern id="hv-checker" width={60} height={60} patternUnits="userSpaceOnUse" patternTransform={FM}>
        <rect width="60" height="60" fill="#4A4F58" />
        <rect width="30" height="30" fill="#3A3F48" />
        <rect x="30" y="30" width="30" height="30" fill="#3A3F48" />
      </pattern>
      <pattern id="hv-wood" width={200} height={36} patternUnits="userSpaceOnUse" patternTransform={FM}>
        <rect width="200" height="36" fill="#4A3324" />
        <path d="M0 0H200M0 18H200M60 0V18M150 18V36" stroke="#3A271B" strokeWidth="2" />
      </pattern>
      <pattern id="hv-hazard" width={28} height={28} patternUnits="userSpaceOnUse" patternTransform={`${FM} rotate(45)`}>
        <rect width="28" height="28" fill="#1A1D24" />
        <rect width="14" height="28" fill="#E8C66A" />
      </pattern>
      <pattern id="hv-quarantine-floor" width={24} height={24} patternUnits="userSpaceOnUse" patternTransform={`${FM} rotate(45)`}>
        <rect width="24" height="24" fill="#33414A" />
        <rect width="4" height="24" fill="#7FE3C4" opacity="0.35" />
      </pattern>
      <pattern id="hv-grille" width={8} height={8} patternUnits="userSpaceOnUse">
        <rect width="8" height="8" fill="#2A3038" />
        <path d="M0 4H8" stroke="#55606D" strokeWidth="2" />
      </pattern>
      <radialGradient id="hv-drain" cx="0.5" cy="0.5" r="0.5">
        <stop offset="0" stopColor="#1A1D24" />
        <stop offset="1" stopColor="#3A434E" />
      </radialGradient>

      {/* padrões de estado: a situação nunca depende só da cor */}
      <pattern id="hv-state-warn" width={36} height={36} patternUnits="userSpaceOnUse" patternTransform={`${FM} rotate(45)`}>
        <rect width="10" height="36" fill="#FF9447" opacity="0.35" />
      </pattern>
      <pattern id="hv-state-crit" width={30} height={30} patternUnits="userSpaceOnUse" patternTransform={`${FM} rotate(-45)`}>
        <rect width="14" height="30" fill="#FF4D5A" opacity="0.4" />
      </pattern>
      <pattern id="hv-state-off" width={18} height={18} patternUnits="userSpaceOnUse" patternTransform={FM}>
        <circle cx="9" cy="9" r="2.5" fill="#B5C0D0" opacity="0.35" />
      </pattern>
      <pattern id="hv-contam" width={60} height={60} patternUnits="userSpaceOnUse" patternTransform={FM}>
        <circle cx="16" cy="18" r="7" fill="#9BE05A" opacity="0.45" />
        <circle cx="42" cy="40" r="5" fill="#9BE05A" opacity="0.35" />
        <circle cx="36" cy="12" r="3" fill="#C8F25A" opacity="0.5" />
      </pattern>
      <pattern id="hv-shield-hex" width={84} height={48} patternUnits="userSpaceOnUse">
        <path d="M14 0 L42 0 L56 24 L42 48 L14 48 L0 24 Z" fill="none" stroke="#8FD3FF" strokeWidth="2" />
      </pattern>
      <filter id="hv-soft" x="-20%" y="-20%" width="140%" height="140%">
        <feGaussianBlur stdDeviation="6" />
      </filter>
    </defs>
  );
}
