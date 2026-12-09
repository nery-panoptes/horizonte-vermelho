import type { SectorId } from "../../../domain";

/** Símbolos setoriais do banco aprovado (Planta Viva), os mesmos dos retratos e do mapa. */
export function SectorGlyph({ sectorId, className }: { sectorId: SectorId; className?: string }) {
  return (
    <svg className={className} viewBox="-50 -50 100 100" aria-hidden="true" focusable="false">
      {sectorId === "life_support" && <path d="M0 -40V-6M0 -6C-6 4 -14 6 -22 2C-34 -4 -38 18 -34 32C-30 44 -14 44 -8 34C-4 26 -4 10 0 -6ZM0 -6C6 4 14 6 22 2C34 -4 38 18 34 32C30 44 14 44 8 34C4 26 4 10 0 -6Z" fill="none" stroke="currentColor" strokeWidth="7" strokeLinejoin="round" strokeLinecap="round" />}
      {sectorId === "energy" && <><path d="M0 -44L38 -22V22L0 44L-38 22V-22Z" fill="none" stroke="currentColor" strokeWidth="6" /><path d="M8 -28L-12 4H4L-6 28L16 -6H0Z" fill="currentColor" /></>}
      {sectorId === "biohabitat" && <><rect x="-26" y="-42" width="52" height="84" rx="26" fill="none" stroke="currentColor" strokeWidth="6" /><path d="M0 30V-18M0 4C-14 0 -16 -14 -12 -24C0 -22 6 -10 0 4ZM0 -6C12 -10 16 -22 12 -30C2 -28 -2 -18 0 -6Z" fill="none" stroke="currentColor" strokeWidth="5" strokeLinejoin="round" /></>}
      {sectorId === "communications" && <><ellipse cx="0" cy="4" rx="42" ry="14" fill="none" stroke="currentColor" strokeWidth="5" transform="rotate(-18)" /><path d="M0 40V-8M-14 -18A20 20 0 0 1 14 -18M-24 -28A34 34 0 0 1 24 -28" fill="none" stroke="currentColor" strokeWidth="6" strokeLinecap="round" /><circle cx="0" cy="-8" r="6" fill="currentColor" /></>}
    </svg>
  );
}

interface MeterProps { label: string; value: number }

function clamp(value: number): number {
  return Math.max(0, Math.min(100, Math.round(value)));
}

/** Leitura física: número gravado ao lado do instrumento, nunca só cor ou ponteiro. */
function Readout({ label, value }: MeterProps) {
  return <span className="inst__readout"><span className="inst__label">{label}</span><strong>{clamp(value)}%</strong></span>;
}

function Screw({ x, y }: { x: number; y: number }) {
  return <g transform={`translate(${x} ${y})`}><circle r="3.2" className="svg-screw" /><path d="M-2 -0.6H2M-0.6 -2V2" className="svg-screw-slot" transform="rotate(35)" /></g>;
}

/* ───────────────────────── Suporte à Vida: manômetro, onda respiratória, filtros ───────────────────────── */
function Manometer({ value }: { value: number }) {
  const v = clamp(value);
  const angle = -120 + (v / 100) * 240;
  const ticks = Array.from({ length: 11 }, (_, index) => -120 + index * 24);
  return (
    <svg className="inst__svg inst__svg--dial" viewBox="-36 -36 72 72" aria-hidden="true" focusable="false">
      <circle r="34" className="svg-bezel" />
      <circle r="28.5" className="svg-face" />
      <path d="M-24.6 14.2 A28.5 28.5 0 0 1 -26.8 -9.7" className="svg-zone" />
      {ticks.map((tick, index) => <line key={tick} x1="0" y1="-27" x2="0" y2={index % 5 === 0 ? -21 : -24} className="svg-tick" transform={`rotate(${tick})`} />)}
      <text y="13" className="svg-face-label">O₂</text>
      <line x1="0" y1="5" x2="0" y2="-24" className="svg-needle" transform={`rotate(${angle})`} />
      <circle r="3.6" className="svg-hub" />
    </svg>
  );
}

export function LifeSupportInstruments({ label, value }: MeterProps) {
  return (
    <div className="inst inst--vida">
      <div className="inst__filter inst__filter--a" aria-hidden="true"><svg viewBox="-14 -14 28 28"><circle r="13" className="svg-bezel" /><circle r="9.5" className="svg-filter" />{[0, 45, 90, 135].map((a) => <rect key={a} x="-8" y="-1" width="16" height="2" className="svg-slot" transform={`rotate(${a})`} />)}</svg><span>FILTRO A</span></div>
      <div className="inst__meter" role="meter" aria-label={`${label} da base`} aria-valuemin={0} aria-valuemax={100} aria-valuenow={clamp(value)} aria-valuetext={`${clamp(value)}%`}>
        <Manometer value={value} />
        <Readout label="O₂" value={value} />
      </div>
      <div className="inst__wave" aria-hidden="true">
        <span className="inst__label">FLUXO RESP.</span>
        <div className="inst__wave-window"><svg viewBox="0 0 240 40" preserveAspectRatio="none"><path className="svg-wave" d="M0 20 C10 4 20 4 30 20 S50 36 60 20 S80 4 90 20 S110 36 120 20 S140 4 150 20 S170 36 180 20 S200 4 210 20 S230 36 240 20" /></svg></div>
      </div>
      <div className="inst__filter inst__filter--b" aria-hidden="true"><svg viewBox="-14 -14 28 28"><circle r="13" className="svg-bezel" /><circle r="9.5" className="svg-filter" />{[0, 45, 90, 135].map((a) => <rect key={a} x="-8" y="-1" width="16" height="2" className="svg-slot" transform={`rotate(${a})`} />)}</svg><span>FILTRO B</span></div>
    </div>
  );
}

/* ───────────────────────── Energia: barra de carga, fusíveis, chave protegida ───────────────────────── */
export function EnergyInstruments({ label, value }: MeterProps) {
  const lit = Math.round(clamp(value) / 10);
  return (
    <div className="inst inst--energia">
      <div className="inst__meter inst__meter--bars" role="meter" aria-label={`${label} da base`} aria-valuemin={0} aria-valuemax={100} aria-valuenow={clamp(value)} aria-valuetext={`${clamp(value)}%`}>
        <span className="inst__bars" aria-hidden="true">{Array.from({ length: 10 }, (_, index) => <i key={index} className={index < lit ? "is-lit" : ""} />)}</span>
        <Readout label="CARGA" value={value} />
      </div>
      <div className="inst__fuses" aria-hidden="true">
        {["F1", "F2", "F3", "F4"].map((fuse) => <span key={fuse} className="inst__fuse"><svg viewBox="0 0 14 40"><rect x="2" y="0" width="10" height="7" className="svg-cap" /><rect x="3" y="7" width="8" height="26" className="svg-glass" /><path d="M7 7 V12 L5 16 L9 20 L5 24 L9 28 L7 30 V33" className="svg-filament" /><rect x="2" y="33" width="10" height="7" className="svg-cap" /></svg><span>{fuse}</span></span>)}
      </div>
      <div className="inst__guard" aria-hidden="true">
        <svg viewBox="0 0 44 52"><rect x="4" y="10" width="36" height="38" className="svg-plate" /><Screw x={9} y={44} /><Screw x={35} y={44} /><rect x="17" y="16" width="10" height="20" className="svg-lever-slot" /><rect x="18.5" y="14" width="7" height="14" className="svg-lever" /><path d="M2 4 H42 V30 H2 Z" className="svg-guard" /><path d="M6 8 L14 8 L8 14 Z M18 8 L26 8 L20 14 Z M30 8 L38 8 L32 14 Z" className="svg-hazard" /></svg>
        <span>ISOLAR</span>
      </div>
    </div>
  );
}

/* ───────────────────────── Biohabitat: leitor de amostras, cápsula, indicadores ───────────────────────── */
export function BiohabitatInstruments({ label, value }: MeterProps) {
  const v = clamp(value);
  return (
    <div className="inst inst--bio">
      <div className="inst__lamps" aria-hidden="true">
        {["pH", "UMID", "NUTR"].map((lamp) => <span key={lamp}><i />{lamp}</span>)}
      </div>
      <div className="inst__meter inst__meter--capsule" role="meter" aria-label={`${label} da base`} aria-valuemin={0} aria-valuemax={100} aria-valuenow={v} aria-valuetext={`${v}%`}>
        <span className="inst__label">LEITOR DE AMOSTRAS</span>
        <svg className="inst__svg inst__svg--capsule" viewBox="0 0 150 34" aria-hidden="true" focusable="false">
          <rect x="1" y="5" width="148" height="24" className="svg-cradle" />
          <rect x="8" y="8" width="134" height="18" rx="9" className="svg-capsule-glass" />
          <clipPath id="bio-capsule-clip"><rect x="8" y="8" width="134" height="18" rx="9" /></clipPath>
          <g clipPath="url(#bio-capsule-clip)"><rect x="8" y="8" width={(134 * v) / 100} height="18" className="svg-capsule-fluid" /><circle cx="24" cy="18" r="2" className="svg-bubble" /><circle cx="40" cy="14" r="1.4" className="svg-bubble" /><circle cx="58" cy="20" r="1.8" className="svg-bubble" /></g>
          <rect x="8" y="10" width="134" height="3" rx="1.5" className="svg-capsule-shine" />
          {[25, 50, 75].map((mark) => <line key={mark} x1={8 + (134 * mark) / 100} y1="26" x2={8 + (134 * mark) / 100} y2="31" className="svg-tick" />)}
        </svg>
        <Readout label={label.toUpperCase()} value={v} />
      </div>
    </div>
  );
}

/* ───────────────────────── Comunicação e Navegação: radar, frequência, sintonia ───────────────────────── */
export function CommunicationsInstruments({ label, value }: MeterProps) {
  return (
    <div className="inst inst--com">
      <div className="inst__radar" aria-hidden="true">
        <svg viewBox="-36 -36 72 72">
          <circle r="34" className="svg-bezel" />
          <circle r="29" className="svg-scope" />
          {[9.5, 19, 28].map((r) => <circle key={r} r={r} className="svg-ring" />)}
          <path d="M-29 0H29M0 -29V29" className="svg-ring" />
          <g className="svg-sweep"><path d="M0 0 L0 -29 A29 29 0 0 1 20.5 -20.5 Z" className="svg-sweep-wedge" /><line x1="0" y1="0" x2="0" y2="-29" className="svg-sweep-line" /></g>
          <circle cx="11" cy="-14" r="2" className="svg-blip" /><circle cx="-16" cy="8" r="1.6" className="svg-blip" />
        </svg>
      </div>
      <div className="inst__freq" aria-hidden="true">
        <span className="inst__label">FREQ · MHz</span>
        <span className="inst__digits">401.25</span>
        <span className="inst__label">CANAL 04</span>
      </div>
      <div className="inst__meter inst__meter--knob" role="meter" aria-label={`${label} da base`} aria-valuemin={0} aria-valuemax={100} aria-valuenow={clamp(value)} aria-valuetext={`${clamp(value)}%`}>
        <svg className="inst__svg inst__svg--knob" viewBox="-20 -20 40 40" aria-hidden="true" focusable="false">
          {Array.from({ length: 24 }, (_, index) => <rect key={index} x="-1.4" y="-19" width="2.8" height="5" className="svg-knurl" transform={`rotate(${index * 15})`} />)}
          <circle r="15" className="svg-knob" />
          <line x1="0" y1="-4" x2="0" y2="-13" className="svg-needle" transform={`rotate(${-120 + (clamp(value) / 100) * 240})`} />
        </svg>
        <Readout label={label === "Escudo" ? "ESCUDO" : "CASCO"} value={value} />
      </div>
    </div>
  );
}

export function SectorInstruments({ sectorId, label, value }: { sectorId: SectorId } & MeterProps) {
  if (sectorId === "life_support") return <LifeSupportInstruments label={label} value={value} />;
  if (sectorId === "energy") return <EnergyInstruments label={label} value={value} />;
  if (sectorId === "biohabitat") return <BiohabitatInstruments label={label} value={value} />;
  return <CommunicationsInstruments label={label} value={value} />;
}

/** Antena de chicote da carcaça de Comunicação: peça física acima do visor. */
export function CommsAntenna() {
  return (
    <svg className="term__antenna" viewBox="0 0 40 120" aria-hidden="true" focusable="false">
      <rect x="10" y="96" width="20" height="24" className="svg-antenna-base" />
      <rect x="13" y="90" width="14" height="8" className="svg-antenna-collar" />
      <path d="M20 90 V6" className="svg-antenna-whip" />
      <circle cx="20" cy="5" r="4" className="svg-antenna-tip" />
      {[30, 50, 70].map((y) => <rect key={y} x="17" y={y} width="6" height="3" className="svg-antenna-ring" />)}
    </svg>
  );
}
