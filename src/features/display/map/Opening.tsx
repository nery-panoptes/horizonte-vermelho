import { useEffect, useState } from "react";
import { OPENING_SCENES, OPENING_SUMMARY, OPENING_VISUAL, missionDeadlineMs, openingScene, openingSceneNarration, openingSceneReadouts, summaryLinesFor, type OpeningScene } from "../../../app/opening";
import { SECTORS } from "../../../app/config";
import { formatDuration } from "../../../components/clockDisplay";
import { directedOpeningTransition, openingElapsedMs, SECTOR_IDS, type SectorId, type SessionState } from "../../../domain";
import { COL, FloorRect } from "./art/prim";
import { SECTOR_COLOR, WAVE_TIMELINE } from "./Crew";
import { ZONES } from "./layout";
import { Sparks } from "./Living";
import type { OpeningMapScene } from "./mapState";
import { P } from "./projection";

/**
 * Abertura canônica no mapa vivo. O instante vem do relógio da sessão (`openingElapsedMs`):
 * pausa congela tudo, recarregar retoma do mesmo ponto e nada depende de um cronômetro local.
 *
 * Princípios das referências (estudo interno, nada copiado):
 * - habitats análogos e ISS: rotina crível, tripulação em descanso, base iluminada por igual;
 * - Destiny à noite, Alien e Dead Space: a luz funcional degrada; restam telas e luz de emergência;
 * - painel do NS Savannah: diagrama mimético de fluxo, que apaga trecho por trecho;
 * - RE3, Fatal Frame e XCOM 2: câmera fixa elevada, salas acesas ou apagadas uma a uma,
 *   texto em moldura discreta e deslocamento coletivo legível pela planta.
 */

/** Ordem da cascata: a distribuição de Energia cai primeiro e arrasta os demais setores. */
export const CASCADE_ORDER: SectorId[] = ["energy", "life_support", "biohabitat", "communications"];

export function sectorFailAtMs(sectorId: SectorId): number {
  return OPENING_VISUAL.powerDown + CASCADE_ORDER.indexOf(sectorId) * OPENING_VISUAL.cascadeStepMs;
}

const CASCADE_END = OPENING_VISUAL.powerDown + CASCADE_ORDER.length * OPENING_VISUAL.cascadeStepMs;

/** Instante da abertura na TV. Suave (quadro a quadro) só quando há animação; senão 4 vezes por segundo. */
export function useOpeningElapsed(state: SessionState, smooth: boolean): number | null {
  const read = () => openingElapsedMs(state, Date.now());
  const [elapsed, setElapsed] = useState<number | null>(read);
  const running = state.phase === "OPENING" && (state.clock.status === "running" || Boolean(directedOpeningTransition(state, Date.now())?.active));
  useEffect(() => {
    setElapsed(read());
    if (!running) return;
    if (smooth && typeof requestAnimationFrame === "function") {
      let frame = 0;
      const tick = () => {
        setElapsed(read());
        if (state.clock.status === "running" || directedOpeningTransition(state, Date.now())?.active) frame = requestAnimationFrame(tick);
      };
      frame = requestAnimationFrame(tick);
      return () => cancelAnimationFrame(frame);
    }
    const interval = window.setInterval(() => {
      setElapsed(read());
      if (state.clock.status !== "running" && !directedOpeningTransition(state, Date.now())?.active) window.clearInterval(interval);
    }, 100);
    return () => window.clearInterval(interval);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [state, smooth, running]);
  return elapsed;
}

/**
 * Converte o instante da abertura na linha do tempo da corrida já aceita no mapa
 * (`WAVE_TIMELINE`), para reutilizar rotas, posturas e telas sem redesenhar nada.
 */
export function openingWaveMs(elapsed: number): number | null {
  const v = OPENING_VISUAL;
  if (elapsed < v.impact) return null;
  if (elapsed < v.powerDown) return ((elapsed - v.impact) / (v.powerDown - v.impact)) * WAVE_TIMELINE.powerDown;
  if (elapsed < v.electricFail) return WAVE_TIMELINE.powerDown + ((elapsed - v.powerDown) / (v.electricFail - v.powerDown)) * (WAVE_TIMELINE.electricFail - WAVE_TIMELINE.powerDown);
  if (elapsed < v.reboot) return WAVE_TIMELINE.electricFail + ((elapsed - v.electricFail) / (v.reboot - v.electricFail)) * (WAVE_TIMELINE.reboot - WAVE_TIMELINE.electricFail);
  if (elapsed < v.runStart) return WAVE_TIMELINE.reboot + 100;
  return Math.min(WAVE_TIMELINE.runEnd + 1, WAVE_TIMELINE.runStart + (elapsed - v.runStart) / v.runPace);
}

/** Apagão geral: depois que o último setor caiu e até o religamento parcial. */
export function openingDark(elapsed: number): boolean {
  return elapsed >= CASCADE_END && elapsed < OPENING_VISUAL.reboot;
}

/** Leitura da cena para o mapa: tempestade, setores em falha, lazer e tarefa exibida. */
export function openingMapScene(elapsed: number): OpeningMapScene {
  const scene = openingScene(elapsed);
  const failed = new Set<SectorId>(SECTOR_IDS.filter((sectorId) => elapsed >= sectorFailAtMs(sectorId)));
  const task =
    scene.id === "corrida" ? "Tripulação a caminho do posto"
      : scene.id === "missao" ? "Posto ocupado · Missão 1 em instantes"
        : failed.size > 0 ? "Equipamentos em falha · sem tripulação no posto"
          : "Tripulação em descanso";
  return {
    storm: elapsed < OPENING_VISUAL.impact ? "prevista" : "emergencia",
    failedSectors: failed,
    leisure: elapsed < OPENING_VISUAL.runStart,
    shieldProgrammed: elapsed < OPENING_SCENES[5].startMs,
    task,
  };
}

/* ------------------------------------------------------------------ camada visual sobre o mapa */

/** Clarão único e seguro: sobe devagar, apaga devagar, nunca alterna. */
export function flashOpacity(elapsed: number): number {
  const t = elapsed - OPENING_VISUAL.impact;
  if (t < 0) return 0;
  if (t < OPENING_VISUAL.flashRiseMs) return 0.4 * (t / OPENING_VISUAL.flashRiseMs);
  const fall = t - OPENING_VISUAL.flashRiseMs;
  if (fall < OPENING_VISUAL.flashFallMs) return 0.4 * (1 - fall / OPENING_VISUAL.flashFallMs);
  return 0;
}

export function OpeningOverlay({ elapsed, animate }: { elapsed: number; animate: boolean }) {
  const v = OPENING_VISUAL;
  const flash = animate ? flashOpacity(elapsed) : 0;
  const precursorStart = OPENING_SCENES[2].startMs;
  const precursorProgress = animate && elapsed >= precursorStart && elapsed < v.impact + 900
    ? Math.max(0, Math.min(1, (elapsed - precursorStart) / (v.impact - precursorStart)))
    : null;
  const precursorX = precursorProgress === null ? 0 : 4_450 - precursorProgress * 2_500;
  // Interferência: uma única faixa que desce devagar pela tela, sem piscar.
  const sweep = animate && elapsed >= v.impact && elapsed < v.powerDown ? (elapsed - v.impact) / (v.powerDown - v.impact) : null;
  const dark = openingDark(elapsed);
  const sparks = animate && elapsed >= v.electricFail && elapsed < v.reboot + 600;
  const reboot = elapsed >= v.reboot ? Math.min(1, (elapsed - v.reboot) / 2200) : 0;
  const emergency = elapsed >= v.powerDown && elapsed < v.runStart + 6000;
  return (
    <g className="layer-wave layer-opening" aria-hidden="true">
      {/* Frente visível da onda: atravessa o horizonte até a base antes do clarão. */}
      {precursorProgress !== null && (
        <g className="opening-precursor">
          <path d={`M ${precursorX} -260 Q ${precursorX - 620} 1080 ${precursorX} 2420`} fill="none" stroke="#FFD48A" strokeWidth={92} opacity={0.16 + precursorProgress * 0.24} />
          <path d={`M ${precursorX + 90} -260 Q ${precursorX - 500} 1080 ${precursorX + 90} 2420`} fill="none" stroke="#FFF2D2" strokeWidth={18} opacity={0.42 + precursorProgress * 0.38} />
          <path d={`M ${precursorX + 180} -260 Q ${precursorX - 380} 1080 ${precursorX + 180} 2420`} fill="none" stroke="#C96B3A" strokeWidth={54} opacity={0.2 + precursorProgress * 0.25} />
        </g>
      )}
      {elapsed >= precursorStart && elapsed < v.runStart && <rect className="opening-alert-frame" x={28} y={28} width={3784} height={2104} rx={32} fill="none" stroke={elapsed >= v.impact ? COL.crit : COL.warn} strokeWidth={12} opacity={0.75} />}
      {/* setores apagando um a um (cascata) */}
      {elapsed >= v.powerDown && elapsed < v.reboot && CASCADE_ORDER.filter((sectorId) => elapsed >= sectorFailAtMs(sectorId)).map((sectorId) => (
        <g key={sectorId} className="opening-cascade" data-sector={sectorId}>
          {ZONES[sectorId].rooms.map((room, index) => <FloorRect key={index} x0={room.x0} y0={room.y0} x1={room.x1} y1={room.y1} fill="#05070B" opacity={0.55} />)}
        </g>
      ))}
      {dark && <rect x={0} y={0} width={3840} height={2160} fill="#05070B" opacity={0.5} />}
      {/* luz de emergência: estática, sem alternância */}
      {emergency && SECTOR_IDS.map((sectorId) => {
        const room = ZONES[sectorId].rooms[0];
        const [x, y] = P((room.x0 + room.x1) / 2, (room.y0 + room.y1) / 2, 0);
        return elapsed >= sectorFailAtMs(sectorId) ? <ellipse key={sectorId} cx={x} cy={y} rx={150} ry={64} fill={COL.crit} opacity={dark ? 0.28 : 0.14} /> : null;
      })}
      {sparks && [[2560, 1080, 10], [2910, 1000, 70], [1625, 1010, 120], [1825, 470, 30], [1080, 960, 70]].map(([x, y, z]) => { const [sx, sy] = P(x, y, z); return <Sparks key={`${x}${y}`} x={sx} y={sy} />; })}
      {reboot > 0 && reboot < 1 && <rect x={0} y={0} width={3840} height={2160} fill="#05070B" opacity={0.45 * (1 - reboot)} />}
      {sweep !== null && <rect className="opening-sweep" x={0} y={-260 + sweep * 2420} width={3840} height={260} fill="url(#hv-haze)" opacity={0.22} />}
      {flash > 0 && <rect className="opening-flash" x={0} y={0} width={3840} height={2160} fill="#FFE6C4" opacity={flash} />}
    </g>
  );
}

/* ------------------------------------------------------------------ terminal da base (painel direito) */

function sceneStatus(scene: OpeningScene, current: OpeningScene): "feito" | "agora" | "depois" {
  if (scene.number < current.number) return "feito";
  return scene.number === current.number ? "agora" : "depois";
}

/** Diagrama mimético da distribuição: núcleo, quatro setores e projetor do escudo. */
function Mimic({ elapsed }: { elapsed: number }) {
  const shieldReady = elapsed < OPENING_SCENES[5].startMs;
  const rebooted = elapsed >= OPENING_VISUAL.reboot;
  const nodes: Array<{ sectorId: SectorId; x: number; y: number }> = [
    { sectorId: "life_support", x: 70, y: 210 },
    { sectorId: "energy", x: 590, y: 210 },
    { sectorId: "biohabitat", x: 70, y: 60 },
    { sectorId: "communications", x: 590, y: 60 },
  ];
  const coreFailed = elapsed >= OPENING_VISUAL.powerDown;
  return (
    <svg className="opening-mimic" viewBox="0 0 660 300" role="img" aria-label={`Diagrama da distribuição de energia: núcleo ${coreFailed ? (rebooted ? "em modo degradado" : "fora do ar") : "estável"}; escudo Helios ${shieldReady ? "programado" : "indisponível"}.`}>
      <rect x={250} y={4} width={160} height={40} rx={6} fill="#0B0E13" stroke={shieldReady ? COL.ok : COL.crit} strokeWidth={3} />
      <text x={330} y={31} textAnchor="middle" fontSize={20} fontWeight={700} fill={shieldReady ? COL.ok : COL.crit}>{shieldReady ? "ESCUDO ✓" : "ESCUDO ✕"}</text>
      <line x1={330} y1={44} x2={330} y2={110} stroke={shieldReady ? COL.ok : COL.crit} strokeWidth={5} strokeDasharray={shieldReady ? undefined : "8 8"} />
      {nodes.map(({ sectorId, x, y }) => {
        const failed = elapsed >= sectorFailAtMs(sectorId);
        const color = failed ? COL.crit : SECTOR_COLOR[sectorId];
        return (
          <g key={sectorId} data-sector={sectorId} data-failed={failed || undefined}>
            <polyline points={`330,150 ${x < 330 ? 200 : 460},150 ${x < 330 ? 200 : 460},${y + 20} ${x < 330 ? x + 60 : x - 60},${y + 20}`} fill="none" stroke={color} strokeWidth={5} strokeDasharray={failed ? "8 8" : undefined} opacity={failed ? 0.8 : 1} />
            <rect x={x - 60} y={y} width={120} height={40} rx={6} fill="#0B0E13" stroke={color} strokeWidth={3} />
            <text x={x} y={y + 27} textAnchor="middle" fontSize={18} fontWeight={700} fill={failed ? COL.crit : COL.ivory}>{failed ? "✕ " : "✓ "}{SECTORS[sectorId].shortName}</text>
          </g>
        );
      })}
      <circle cx={330} cy={150} r={40} fill="#0B0E13" stroke={coreFailed ? (rebooted ? COL.warn : COL.crit) : COL.core} strokeWidth={5} />
      <text x={330} y={157} textAnchor="middle" fontSize={18} fontWeight={700} fill={COL.ivory}>NÚCLEO</text>
    </svg>
  );
}

/** Previsão: A frente principal conhecida e, a partir da anomalia, a onda precursora à frente dela. */
function Forecast({ elapsed }: { elapsed: number }) {
  const anomaly = elapsed >= OPENING_SCENES[2].startMs;
  const hit = elapsed >= OPENING_VISUAL.impact;
  // A onda avança da previsão até a base durante a anomalia (visual qualitativo, sem números).
  const k = anomaly ? Math.min(1, (elapsed - OPENING_SCENES[2].startMs) / (OPENING_VISUAL.impact - OPENING_SCENES[2].startMs)) : 0;
  const precursorX = 470 - k * 380;
  return (
    <svg className="opening-forecast" viewBox="0 0 660 120" role="img" aria-label={anomaly ? "Previsão: A onda precursora chega antes da frente principal, que continua a caminho." : "Previsão: Frente solar conhecida, ainda distante da base."}>
      <line x1={70} y1={70} x2={640} y2={70} stroke="#3A4352" strokeWidth={4} />
      <circle cx={70} cy={70} r={22} fill="#1C222C" stroke={COL.ivory} strokeWidth={3} />
      <text x={70} y={112} textAnchor="middle" fontSize={17} fill={COL.ivory}>Marte</text>
      <rect x={560} y={42} width={60} height={56} rx={10} fill="#C0582A" opacity={0.75} />
      <text x={590} y={30} textAnchor="middle" fontSize={17} fill={COL.ivory}>Frente principal</text>
      {anomaly && !hit && <g><path d={`M${precursorX} 48 l26 22 l-26 22 z`} fill={COL.warn} /><text x={precursorX + 10} y={30} textAnchor="middle" fontSize={17} fontWeight={700} fill={COL.warn}>Onda precursora</text></g>}
      {hit && <text x={160} y={40} fontSize={18} fontWeight={700} fill={COL.crit}>Onda precursora atingiu a base</text>}
    </svg>
  );
}

export function OpeningConsole({ elapsed, paused, participantCount }: { elapsed: number; paused: boolean; participantCount: number }) {
  const scene = openingScene(elapsed);
  const summary = summaryLinesFor(scene.id);
  const countdown = scene.number >= 8;
  return (
    <aside className={`opening-console opening-console--${scene.id}`} aria-label="Terminal da base · abertura" data-scene={scene.id}>
      <div className="opening-console__content" key={scene.id}>
        <header className="opening-console__head">
          <p className="hud-eyebrow">Terminal da base · sensores</p>
          <p className="opening-console__step">Cena {scene.number} de {OPENING_SCENES.length}{paused ? " · Congelada" : ""}</p>
          <h2>{scene.title}</h2>
        </header>
        <ol className="opening-steps" aria-hidden="true">
          {OPENING_SCENES.map((item) => <li key={item.id} className={`opening-steps__item opening-steps__item--${sceneStatus(item, scene)}`} />)}
        </ol>
        <p className="opening-narration" aria-live="polite">{openingSceneNarration(scene, participantCount)}</p>
        <ul className="opening-readouts">
          {openingSceneReadouts(scene, participantCount).map((line) => <li key={line}>{line}</li>)}
        </ul>
        <Forecast elapsed={elapsed} />
        <Mimic elapsed={elapsed} />
        {countdown && (
          <div className="opening-deadline" role="timer" aria-label={`Prazo da Missão 1: ${formatDuration(missionDeadlineMs(elapsed))}`}>
            <span>Prazo da Missão 1</span>
            <strong>{formatDuration(missionDeadlineMs(elapsed))}</strong>
            <small>Frente principal a caminho</small>
          </div>
        )}
        <div className="opening-summary">
          {OPENING_SUMMARY.map((line, index) => <p key={line} className={index < summary ? "is-shown" : "is-hidden"} aria-hidden={index >= summary || undefined}>{line}</p>)}
        </div>
        {/* Para leitor de tela: a história completa até aqui, na ordem (o diário anuncia cada nova cena). */}
        <ol className="sr-only" aria-label="Abertura até aqui">
          {OPENING_SCENES.filter((item) => item.number <= scene.number).map((item) => <li key={item.id}>{openingSceneNarration(item, participantCount)}</li>)}
        </ol>
      </div>
    </aside>
  );
}

/** Linhas do diário durante a abertura (mais recente primeiro), na ordem causal da história. */
export function openingLogLines(elapsed: number, limit = 4, participantCount?: number): Array<{ key: string; label: string; text: string; tone: "info" | "warn" | "crit" | "ok" }> {
  const current = openingScene(elapsed);
  return OPENING_SCENES.filter((scene) => scene.number <= current.number)
    .map((scene) => ({
      key: `abertura-${scene.id}`,
      label: `${scene.number}/10`,
      text: openingSceneNarration(scene, participantCount),
      tone: (scene.number >= 4 && scene.number <= 6 ? "crit" : scene.number === 3 || scene.number === 7 || scene.number === 8 ? "warn" : scene.number >= 9 ? "ok" : "info") as "info" | "warn" | "crit" | "ok",
    }))
    .reverse()
    .slice(0, limit);
}

/** Linha da tempestade no HUD durante a abertura. */
export function openingStormLine(elapsed: number): string {
  if (elapsed < OPENING_SCENES[2].startMs) return "Tempestade prevista · escudo Helios programado";
  if (elapsed < OPENING_VISUAL.impact) return "Anomalia: onda precursora antecipada";
  if (elapsed < OPENING_SCENES[5].startMs) return "Onda precursora · energia em falha";
  return "Frente principal a caminho · escudo indisponível";
}

