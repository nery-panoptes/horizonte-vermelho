import { useState, type CSSProperties } from "react";
import { buildMissionReport, type SessionState } from "../../domain";
import { sceneElapsedMs } from "../team/terminal/phiTech";
import "./finale.css";

/*
 * Cinemáticas finais (D06B). Câmera fixa e baixa sobre a planície, com a base inteira em quadro
 * (enquadramento e ritmo de câmera fixa de Resident Evil 3), malha hexagonal do Escudo Helios e
 * frente da tempestade vinda do leste (tensão e carga energética de Dead Space; leitura de malha do
 * mapa holográfico). No fracasso, a imagem perde telemetria e cai em estática analógica de TV antiga
 * (materialidade e interferência de Silent Hill 3). O critério do desfecho continua sendo o do
 * relatório do domínio (`finalState`); nada aqui decide resultado.
 *
 * A linha do tempo começa no `PHASE_ENTERED` de RESULTS, descontadas as pausas: uma recarga retoma
 * do mesmo ponto e a pausa pedagógica congela a cena. Movimento reduzido mostra o quadro final.
 */

const ECONOMY_KEY = "hv:tv:economico";

function readEconomy(): boolean {
  if (typeof window === "undefined") return false;
  const query = new URLSearchParams(window.location.search).get("economico");
  if (query === "1") return true;
  if (query === "0") return false;
  try {
    return window.localStorage.getItem(ECONOMY_KEY) === "1";
  } catch {
    return false;
  }
}

function finaleElapsed(state: SessionState): number {
  const entered = [...state.events].reverse().find((event) => event.type === "PHASE_ENTERED" && event.payload.phase === "RESULTS");
  return entered ? sceneElapsedMs(state, entered.atMs, Date.now()) : 0;
}

const TELEMETRY = ["SUPORTE À VIDA", "ENERGIA", "BIOHABITAT", "COMUNICAÇÃO"] as const;
/** Ponto de impacto no ombro leste da cúpula (ângulo de 35° sobre a elipse). */
const IMPACT = { x: 2821, y: 1054 } as const;
const DOME = "M820 1530 A1100 830 0 0 1 3020 1530 Z";

function BaseSilhouette() {
  const windowsLeft = Array.from({ length: 9 }, (_, n) => 1160 + n * 58);
  const windowsRight = Array.from({ length: 9 }, (_, n) => 2190 + n * 58);
  return (
    <g className="fin-base">
      <ellipse cx={1920} cy={1530} rx={1050} ry={60} fill="#000" opacity={0.45} />
      {/* alas pressurizadas, núcleo, hangar e tanques */}
      <path d="M1100 1520 L1110 1430 L1720 1416 L1730 1520 Z" fill="#2B2F37" stroke="#0B0D11" strokeWidth={6} />
      <path d="M2110 1520 L2120 1416 L2730 1430 L2740 1520 Z" fill="#2B2F37" stroke="#0B0D11" strokeWidth={6} />
      <path d="M1110 1430 L1720 1416 L1716 1400 L1114 1414 Z" fill="#4A515C" />
      <path d="M2120 1416 L2730 1430 L2726 1414 L2124 1400 Z" fill="#4A515C" />
      <path d="M1690 1520 A230 150 0 0 1 2150 1520 Z" fill="#363B45" stroke="#0B0D11" strokeWidth={6} />
      <path d="M1760 1470 A160 90 0 0 1 2080 1470" fill="none" stroke="#5B6470" strokeWidth={5} />
      <rect x={2760} y={1446} width={170} height={74} fill="#23272E" stroke="#0B0D11" strokeWidth={5} />
      {[920, 990].map((x) => <g key={x}><rect x={x} y={1440} width={52} height={80} rx={20} fill="#3A404A" stroke="#0B0D11" strokeWidth={4} /><rect x={x + 8} y={1452} width={36} height={6} fill="#7A8592" /></g>)}
      {windowsLeft.map((x, n) => <rect key={x} className="fin-window" style={{ "--i": n } as CSSProperties} x={x} y={1452} width={30} height={16} fill="#FFD48A" />)}
      {windowsRight.map((x, n) => <rect key={x} className="fin-window" style={{ "--i": n + 9 } as CSSProperties} x={x} y={1452} width={30} height={16} fill="#FFD48A" />)}
      {/* torre do Escudo Helios */}
      <path d="M1900 1400 L1890 1030 L1950 1030 L1940 1400 Z" fill="#3A404A" stroke="#0B0D11" strokeWidth={5} />
      {[1110, 1190, 1270, 1350].map((y) => <line key={y} x1={1893} y1={y} x2={1947} y2={y} stroke="#0B0D11" strokeWidth={4} />)}
      <ellipse cx={1920} cy={1022} rx={82} ry={20} fill="#5D6672" stroke="#0B0D11" strokeWidth={5} />
      <ellipse className="fin-emitter" cx={1920} cy={1016} rx={56} ry={12} fill="#8FD3FF" />
      {/* antena de comunicação com farol */}
      <path d="M2470 1416 L2486 1330 L2500 1330 L2512 1416 Z" fill="#3A404A" stroke="#0B0D11" strokeWidth={4} />
      <path d="M2420 1300 Q 2490 1360 2580 1290 L2560 1278 Q 2490 1330 2436 1288 Z" fill="#9AA5B1" stroke="#0B0D11" strokeWidth={4} />
      <line x1={2496} y1={1320} x2={2540} y2={1250} stroke="#C9D2DE" strokeWidth={4} />
      <g className="fin-beacon-wrap"><circle className="fin-beacon loop" cx={2540} cy={1246} r={11} fill="#7FE0A8" /></g>
      <g className="fin-transmit">
        {[60, 110, 160].map((r, n) => <path key={r} className="fin-arc loop" style={{ "--i": n } as CSSProperties} d={`M${2540 + r * 0.7} ${1246 - r * 0.7} A${r} ${r} 0 0 1 ${2540 + r} ${1246 + r * 0.05}`} fill="none" stroke="#7FE0A8" strokeWidth={6} strokeLinecap="round" />)}
      </g>
    </g>
  );
}

function StormFront() {
  const streaks = [360, 470, 560, 690, 780, 900, 1010, 1120, 1240, 1330, 1450, 1560, 1660];
  return (
    <g className="fin-storm">
      <path d="M0 260 L60 420 L-20 600 L70 800 L-10 1000 L80 1200 L0 1400 L60 1620 L0 1760 L3200 1760 L3200 260 Z" fill="url(#fin-storm-grad)" />
      <path d="M0 260 L60 420 L-20 600 L70 800 L-10 1000 L80 1200 L0 1400 L60 1620 L0 1760" fill="none" stroke="#FFF1C4" strokeWidth={9} strokeLinejoin="round" opacity={0.75} />
      {streaks.map((y, n) => <line key={y} x1={60 + (n % 3) * 70} y1={y} x2={900 + (n % 4) * 260} y2={y} stroke={n % 2 ? "#FFB070" : "#FFE1A0"} strokeWidth={n % 3 ? 4 : 7} opacity={0.45} />)}
    </g>
  );
}

export function FinaleOverlay({ state }: { state: SessionState }) {
  const report = buildMissionReport(state);
  const stable = report.finalState === "STABLE";
  // Calculado uma vez na montagem: depois disso o CSS conduz a cena (e a pausa a congela).
  const [elapsed] = useState(() => finaleElapsed(state));
  const [economy] = useState(readEconomy);
  const paused = state.clock.status === "paused";
  const cls = ["finale", `finale--${stable ? "stable" : "lost"}`, economy && "finale--economy", paused && "is-paused"].filter(Boolean).join(" ");
  const finalText = "SINAL PERDIDO · BASE HORIZONTE VERMELHO";
  return (
    <section className={cls} role="status" aria-live="assertive" aria-label={stable ? "Escudo Helios resistiu. Parabéns, tripulação." : finalText} style={{ "--t": `-${Math.round(elapsed)}ms` } as CSSProperties} data-finale={stable ? "sucesso" : "fracasso"}>
      <svg className="finale__scene" viewBox="0 0 3840 2160" preserveAspectRatio="xMidYMid slice" aria-hidden="true">
        <defs>
          <linearGradient id="fin-sky" x1="0" y1="0" x2="0" y2="1">
            <stop offset="0" stopColor="#03050A" />
            <stop offset="0.55" stopColor="#0C0B12" />
            <stop offset="0.64" stopColor="#2A1210" />
          </linearGradient>
          <linearGradient id="fin-ground" x1="0" y1="0" x2="0" y2="1">
            <stop offset="0" stopColor="#4A2216" />
            <stop offset="1" stopColor="#170A06" />
          </linearGradient>
          <linearGradient id="fin-storm-grad" x1="0" y1="0" x2="1" y2="0">
            <stop offset="0" stopColor="#FFE6B0" stopOpacity={0.78} />
            <stop offset="0.025" stopColor="#FF8A40" stopOpacity={0.58} />
            <stop offset="0.16" stopColor="#A02448" stopOpacity={0.36} />
            <stop offset="1" stopColor="#3A0820" stopOpacity={0} />
          </linearGradient>
          <radialGradient id="fin-flash">
            <stop offset="0" stopColor="#FFFFFF" />
            <stop offset="0.2" stopColor="#CFF2FF" stopOpacity={0.9} />
            <stop offset="1" stopColor="#56BFFF" stopOpacity={0} />
          </radialGradient>
          <pattern id="fin-hex" width={84} height={48.5} patternUnits="userSpaceOnUse">
            <path d="M0 24.25 L14 0 H42 L56 24.25 L42 48.5 H14 Z M56 24.25 H84" fill="none" stroke="#8FD3FF" strokeWidth={2.4} />
          </pattern>
          <clipPath id="fin-dome-clip"><path d={DOME} /></clipPath>
          <mask id="fin-outside-dome">
            <rect width={3840} height={2160} fill="#fff" />
            <path d={DOME} fill="#000" />
          </mask>
        </defs>
        <rect width={3840} height={2160} fill="url(#fin-sky)" />
        {[[300, 220], [760, 140], [1320, 300], [2210, 180], [2900, 260], [3500, 120], [3700, 420]].map(([x, y]) => <circle key={x} cx={x} cy={y} r={3} fill="#C9D2DE" opacity={0.6} />)}
        <path d="M0 1380 L280 1330 L620 1352 L980 1310 L1400 1342 L1880 1318 L2380 1346 L2860 1312 L3300 1340 L3840 1320 L3840 1400 L0 1400 Z" fill="#1C0E0B" />
        <rect y={1380} width={3840} height={780} fill="url(#fin-ground)" />
        {/* a frente fica fora da cúpula no sucesso; no fracasso atravessa tudo */}
        <g mask={stable ? "url(#fin-outside-dome)" : undefined}><StormFront /></g>
        <BaseSilhouette />
        <g className="fin-dome">
          <path d={DOME} fill="#56BFFF" opacity={0.07} />
          <path d={DOME} fill="url(#fin-hex)" className="fin-dome__mesh" />
          <path d="M820 1530 A1100 830 0 0 1 3020 1530" fill="none" stroke={stable ? "#8FD3FF" : "#FF7A6E"} strokeWidth={10} className="fin-dome__rim" />
          {stable && (
            <g clipPath="url(#fin-dome-clip)">
              {[0, 1, 2, 3].map((n) => <circle key={n} className="fin-ripple" style={{ "--i": n } as CSSProperties} cx={IMPACT.x} cy={IMPACT.y} r={100} fill="none" stroke="#DDF6FF" strokeWidth={10} vectorEffect="non-scaling-stroke" />)}
            </g>
          )}
          {!stable && (
            <g className="fin-cracks">
              {["l -260 -120 l -130 -160", "l -340 60 l -220 -40", "l -180 210 l -160 90", "l -60 -280 l -120 -200", "l 90 220 l 40 170"].map((d, n) => <path key={d} className="fin-crack" style={{ "--i": n } as CSSProperties} d={`M${IMPACT.x} ${IMPACT.y} ${d}`} fill="none" stroke="#FFE1D6" strokeWidth={7} strokeLinejoin="round" pathLength={1} />)}
            </g>
          )}
        </g>
        {stable && (
          <g className="fin-deflect">
            <path d={`M${IMPACT.x} ${IMPACT.y} Q 2600 760 2050 690`} fill="none" stroke="#FFE1A0" strokeWidth={12} strokeLinecap="round" />
            <path d={`M${IMPACT.x} ${IMPACT.y} Q 3000 1300 3060 1520`} fill="none" stroke="#FFB070" strokeWidth={10} strokeLinecap="round" />
            <path d={`M${IMPACT.x + 30} ${IMPACT.y - 60} Q 2680 820 2250 760`} fill="none" stroke="#FFF1C4" strokeWidth={5} strokeLinecap="round" opacity={0.7} />
          </g>
        )}
        {!stable && (
          <g className="fin-shards">
            {[[-120, -180], [-260, 40], [80, -220], [160, 120], [-40, 200], [-320, -90]].map(([dx, dy], n) => <path key={n} className="fin-shard" style={{ "--dx": `${dx}px`, "--dy": `${dy}px` } as CSSProperties} d={`M${IMPACT.x} ${IMPACT.y} l 28 -16 l 28 16 l -28 16 Z`} fill="#FF9C8F" opacity={0.85} />)}
          </g>
        )}
        <circle className="fin-impact" cx={IMPACT.x} cy={IMPACT.y} r={520} fill="url(#fin-flash)" />
      </svg>
      <div className="finale__flash" aria-hidden="true" />
      <div className="finale__bar finale__bar--top" aria-hidden="true" />
      <div className="finale__bar finale__bar--bottom" aria-hidden="true" />

      <aside className="finale__telemetry" aria-hidden="true">
        <p className="finale__telemetry-head">TELEMETRIA · BASE HORIZONTE</p>
        {TELEMETRY.map((name, n) => (
          <p key={name} className="finale__link" style={{ "--i": n } as CSSProperties}>
            <span>{name}</span><i />
            <b className="finale__link-ok">ENLACE</b>
            {!stable && <b className="finale__link-lost">SEM SINAL</b>}
          </p>
        ))}
        <p className="finale__link finale__link--shield"><span>ESCUDO HELIOS</span><i /><b>{stable ? "ÍNTEGRO" : "ROMPIDO"}</b></p>
      </aside>

      {stable ? (
        <div className="finale__message">
          <p className="finale__kicker">IMPACTO DA FRENTE PRINCIPAL</p>
          <h2>ESCUDO HELIOS RESISTIU</h2>
          <strong>PARABÉNS, TRIPULAÇÃO</strong>
          <span>A Base Horizonte permanece operacional e em contato.</span>
        </div>
      ) : (
        <>
          <div className="finale__tear" aria-hidden="true"><i /><i /><i /></div>
          <div className="finale__static" aria-hidden="true"><div className="finale__noise loop" /><div className="finale__roll loop" /></div>
          <div className="finale__lost"><h2 className="loop">{finalText}</h2></div>
        </>
      )}
      <div className="finale__crt" aria-hidden="true" />
    </section>
  );
}
