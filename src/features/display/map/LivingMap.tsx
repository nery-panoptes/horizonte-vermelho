import { useCallback, useEffect, useMemo, useRef, useState, type PointerEvent as ReactPointerEvent, type ReactNode, type WheelEvent as ReactWheelEvent } from "react";
import { activeParticipantCount, SECTOR_IDS, type SectorId, type SessionState } from "../../../domain";
import { MapDefs } from "./art/defs";
import { PoolDome, QuarantineGlass } from "./art/rooms";
import { MissionFlag, StaticFront, StaticGround, StaticStructures } from "./art/StaticBase";
import { CrewLayer, OffFrameTag } from "./Crew";
import { FocusPanel, MapHud, NarrativeEventOverlay, RoomList, TransmissionPanel, TvPauseFrame, ZoneTooltip } from "./Hud";
import { ZONE_ORDER, zoneScreenBounds, type ZoneId } from "./layout";
import { CoreCapsule, Doors, Fans, HangarOutcome, FloorStates, Flows, Leisure, PhiScene, Radar, radarMode, Screens, Shield, StationLights, Storm, VoteLamps, ZoneOutline, ZonePlates, zoneHitPoints } from "./Living";
import { OpeningConsole, OpeningOverlay, openingDark, openingMapScene, openingWaveMs, useOpeningElapsed } from "./Opening";
import { allPlacedCrew, allZoneViews, isPaused, missionOutcome, PHI_ART_URL, phiStage, STORM_INTENSITY, stormStage, type StormStage } from "./mapState";
import { EnergyFocus, PhiTechFloor, PhiTechObjects, PhiTechTags, useDomeBirth } from "./PhiTech";
import { energyHoldsPhiTech, shieldDomeAllowed } from "../../team/terminal/phiTech";
import { TvStage } from "./TvStage";
import { useMapEffects } from "./useMapEffects";
import "./map.css";

const ECONOMY_KEY = "hv:tv:economico";
const MAP_WIDTH = 3840;
const MAP_HEIGHT = 2160;
export const MIN_MAP_ZOOM = 1;
export const MAX_MAP_ZOOM = 3.2;

export interface MapCamera { x: number; y: number; s: number }

/** Mantém parte suficiente da base no quadro e elimina qualquer folga ao voltar para 100%. */
export function constrainCamera(camera: MapCamera): MapCamera {
  const s = Math.max(MIN_MAP_ZOOM, Math.min(MAX_MAP_ZOOM, camera.s));
  if (s <= MIN_MAP_ZOOM) return { x: 0, y: 0, s: MIN_MAP_ZOOM };
  const margin = Math.min(720, (s - 1) * 2000);
  return {
    x: Math.max(MAP_WIDTH - MAP_WIDTH * s - margin, Math.min(margin, camera.x)),
    y: Math.max(MAP_HEIGHT - MAP_HEIGHT * s - margin, Math.min(margin, camera.y)),
    s,
  };
}

/** Aproxima em torno do ponto indicado, sem fazer o conteúdo sob o cursor escapar. */
export function zoomCameraAt(camera: MapCamera, point: { x: number; y: number }, requestedScale: number): MapCamera {
  const s = Math.max(MIN_MAP_ZOOM, Math.min(MAX_MAP_ZOOM, requestedScale));
  if (s === MIN_MAP_ZOOM) return { x: 0, y: 0, s };
  const worldX = (point.x - camera.x) / camera.s;
  const worldY = (point.y - camera.y) / camera.s;
  return constrainCamera({ x: point.x - worldX * s, y: point.y - worldY * s, s });
}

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

function readReducedMotion(): boolean {
  return typeof window !== "undefined" && typeof window.matchMedia === "function" && window.matchMedia("(prefers-reduced-motion: reduce)").matches;
}

/** Enquadramento da câmera para uma área: cabe na faixa à esquerda do painel de foco. */
export function cameraFor(zone: ZoneId | null): MapCamera {
  if (!zone) return { x: 0, y: 0, s: 1 };
  const box = zoneScreenBounds(zone);
  const pad = 60;
  const target = { x: 80, y: 250, w: 2440, h: 1600 };
  const s = Math.min(target.w / (box.w + pad * 2), target.h / (box.h + pad * 2), 2.6);
  const cx = box.x + box.w / 2;
  const cy = box.y + box.h / 2;
  return { x: target.x + target.w / 2 - cx * s, y: target.y + target.h / 2 - cy * s, s };
}

export interface LivingMapProps {
  state: SessionState;
  /** Setor em foco, para o áudio ambiente acompanhar a câmera. */
  onSectorFocus?: (sectorId: SectorId | null) => void;
  /** Transmissão de Phi (componente de áudio/legenda já aprovado). */
  transmission?: ReactNode;
  /** Painel de credenciamento (QR) mostrado depois da aula introdutória. */
  setupPanel?: ReactNode;
  /**
   * Oculto (treinamento): o mapa continua montado e já carregado quando a abertura começar,
   * sem atraso entre o fim do treinamento e a primeira cena.
   */
  hidden?: boolean;
}

/** Projetor e cúpula do Escudo Helios; no acolhimento a cúpula nasce com o som da carga do escudo. */
function HeliosShield({ state, storm, programmed, paused, animate }: { state: SessionState; storm: StormStage; programmed?: boolean; paused: boolean; animate: boolean }) {
  const birth = useDomeBirth(state, paused);
  const dome = shieldDomeAllowed(state) && birth.visible;
  return <Shield shield={state.resources.shield} storm={storm} programmed={programmed} dome={dome} risingMs={animate ? birth.risingMs : null} />;
}

export default function LivingMap({ state, onSectorFocus, transmission, setupPanel, hidden = false }: LivingMapProps) {
  const [focus, setFocus] = useState<ZoneId | null>(null);
  const [hover, setHover] = useState<ZoneId | null>(null);
  const [camera, setCamera] = useState<MapCamera>(() => cameraFor(null));
  const [dragging, setDragging] = useState(false);
  const [cameraInteracting, setCameraInteracting] = useState(false);
  const [economy, setEconomy] = useState(readEconomy);
  const [reduced, setReduced] = useState(readReducedMotion);
  const [listOpen, setListOpen] = useState(false);
  const drag = useRef<{ pointerId: number; clientX: number; clientY: number; camera: MapCamera; moved: boolean } | null>(null);
  const suppressClick = useRef(false);
  const wheelTimer = useRef<number | null>(null);
  const paused = isPaused(state);
  const animate = !economy && !reduced;

  useEffect(() => {
    if (typeof window.matchMedia !== "function") return;
    const query = window.matchMedia("(prefers-reduced-motion: reduce)");
    const update = () => setReduced(query.matches);
    query.addEventListener?.("change", update);
    return () => query.removeEventListener?.("change", update);
  }, []);

  useEffect(() => () => {
    if (wheelTimer.current !== null) window.clearTimeout(wheelTimer.current);
  }, []);

  const toggleEconomy = useCallback(() => {
    setEconomy((value) => {
      try {
        window.localStorage.setItem(ECONOMY_KEY, value ? "0" : "1");
      } catch {
        // Sem armazenamento: vale até recarregar.
      }
      return !value;
    });
  }, []);

  const pick = useCallback((zone: ZoneId | null) => {
    setFocus(zone);
    setCamera(cameraFor(zone));
    setCameraInteracting(false);
    onSectorFocus?.(zone && (SECTOR_IDS as readonly string[]).includes(zone) ? (zone as SectorId) : null);
  }, [onSectorFocus]);

  const previousPhase = useRef<SessionState["phase"] | null>(null);
  useEffect(() => {
    const wasContact = previousPhase.current === "CONTACT_ARMED" || previousPhase.current === "PHI_CONTACT";
    const isContact = state.phase === "CONTACT_ARMED" || state.phase === "PHI_CONTACT";
    if (isContact && previousPhase.current !== state.phase) {
      // Enquadramento narrativo automático sem abrir o painel genérico da sala.
      setFocus(null);
      setCamera(cameraFor("communications"));
      setCameraInteracting(false);
      onSectorFocus?.("communications");
    } else if (wasContact && !isContact) {
      setFocus(null);
      setCamera(cameraFor(null));
      setCameraInteracting(false);
      onSectorFocus?.(null);
    }
    previousPhase.current = state.phase;
  }, [state.phase, onSectorFocus]);

  const zoomBy = useCallback((factor: number, point = { x: MAP_WIDTH / 2, y: MAP_HEIGHT / 2 }) => {
    setCamera((current) => zoomCameraAt(current, point, current.s * factor));
  }, []);

  const pointerPoint = (element: SVGSVGElement, clientX: number, clientY: number) => {
    const rect = element.getBoundingClientRect();
    return { x: (clientX - rect.left) * MAP_WIDTH / rect.width, y: (clientY - rect.top) * MAP_HEIGHT / rect.height };
  };

  const beginDrag = (event: ReactPointerEvent<SVGSVGElement>) => {
    if (event.button !== 0 || hidden) return;
    drag.current = { pointerId: event.pointerId, clientX: event.clientX, clientY: event.clientY, camera, moved: false };
    event.currentTarget.setPointerCapture(event.pointerId);
    setDragging(true);
    setCameraInteracting(true);
  };

  const moveDrag = (event: ReactPointerEvent<SVGSVGElement>) => {
    const start = drag.current;
    if (!start || start.pointerId !== event.pointerId) return;
    const rect = event.currentTarget.getBoundingClientRect();
    const dx = (event.clientX - start.clientX) * MAP_WIDTH / rect.width;
    const dy = (event.clientY - start.clientY) * MAP_HEIGHT / rect.height;
    if (Math.hypot(dx, dy) > 8) start.moved = true;
    if (!start.moved) return;
    event.preventDefault();
    setCamera(constrainCamera({ ...start.camera, x: start.camera.x + dx, y: start.camera.y + dy }));
  };

  const endDrag = (event: ReactPointerEvent<SVGSVGElement>) => {
    const start = drag.current;
    if (!start || start.pointerId !== event.pointerId) return;
    suppressClick.current = start.moved;
    drag.current = null;
    if (event.currentTarget.hasPointerCapture(event.pointerId)) event.currentTarget.releasePointerCapture(event.pointerId);
    setDragging(false);
    setCameraInteracting(false);
    window.setTimeout(() => { suppressClick.current = false; }, 0);
  };

  const handleWheel = (event: ReactWheelEvent<SVGSVGElement>) => {
    event.preventDefault();
    const point = pointerPoint(event.currentTarget, event.clientX, event.clientY);
    const factor = Math.max(.78, Math.min(1.28, Math.exp(-event.deltaY * .0015)));
    setCamera((current) => zoomCameraAt(current, point, current.s * factor));
    setCameraInteracting(true);
    if (wheelTimer.current !== null) window.clearTimeout(wheelTimer.current);
    wheelTimer.current = window.setTimeout(() => setCameraInteracting(false), 120);
  };

  const step = useCallback((delta: number) => {
    const index = focus ? ZONE_ORDER.indexOf(focus) : -1;
    pick(ZONE_ORDER[(index + delta + ZONE_ORDER.length) % ZONE_ORDER.length]);
  }, [focus, pick]);

  useEffect(() => {
    if (hidden) return;
    const onKey = (event: KeyboardEvent) => {
      if (event.defaultPrevented || event.metaKey || event.ctrlKey || event.altKey) return;
      const target = event.target as HTMLElement | null;
      if (target && (target.tagName === "INPUT" || target.tagName === "TEXTAREA")) return;
      if (event.key === "Escape") {
        if (focus || camera.s !== 1 || camera.x !== 0 || camera.y !== 0) {
          pick(null);
          event.preventDefault();
        } else if (listOpen) setListOpen(false);
      } else if (event.key === "ArrowRight" || event.key === "ArrowDown") {
        if (focus) {
          step(1);
          event.preventDefault();
        }
      } else if (event.key === "ArrowLeft" || event.key === "ArrowUp") {
        if (focus) {
          step(-1);
          event.preventDefault();
        }
      } else if (event.key === "e" || event.key === "E") toggleEconomy();
      else if (event.key === "l" || event.key === "L") setListOpen((value) => !value);
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [focus, listOpen, pick, step, toggleEconomy, hidden, camera]);

  const activeEffects = useMapEffects(state, paused);
  const effects = activeEffects.map((item) => item.effect);
  const branch = activeEffects.find((item) => item.effect.kind === "branch");
  const contactFlash = activeEffects.some((item) => item.effect.kind === "contact");

  // Abertura: tudo vem do instante da abertura no relógio da sessão.
  const openingMs = useOpeningElapsed(state, animate && !hidden);
  const scene = openingMs === null ? undefined : openingMapScene(openingMs);
  const sceneKey = scene ? `${scene.storm}:${scene.failedSectors.size}:${scene.leisure}:${scene.task}` : "";
  // eslint-disable-next-line react-hooks/exhaustive-deps
  const views = useMemo(() => allZoneViews(state, scene), [state, sceneKey]);
  // eslint-disable-next-line react-hooks/exhaustive-deps
  const crew = useMemo(() => allPlacedCrew(state, scene), [state, sceneKey]);
  // Energia com o módulo de Phi: equipe do setor em ação; os demais setores seguem visíveis, em espera.
  const energyAtWork = energyHoldsPhiTech(state);
  // Corrida aos postos: só com animação; em movimento reduzido/econômico a troca é discreta.
  const waveMs = openingMs !== null && animate ? openingWaveMs(openingMs) : null;
  const storm = scene ? scene.storm : stormStage(state.phase);
  const phi = phiStage(state);
  const outcome = missionOutcome(state);
  const dark = openingMs !== null && openingDark(openingMs);
  const focusView = focus ? views.find((view) => view.id === focus) ?? null : null;
  const hoverView = hover && hover !== focus ? views.find((view) => view.id === hover) ?? null : null;
  const hoverAnchor = useMemo(() => {
    if (!hover) return null;
    const box = zoneScreenBounds(hover);
    const cx = camera.x + (box.x + box.w / 2) * camera.s;
    const cy = camera.y + box.y * camera.s;
    return [Math.min(3300, Math.max(40, cx - 260)), Math.max(220, cy - 30)] as [number, number];
  }, [hover, camera.x, camera.y, camera.s]);

  const rootClass = ["living-map", openingMs !== null && "is-opening", paused && "is-paused", economy && "is-economy", reduced && "is-reduced", focus && "is-focused", (state.phase === "CONTACT_ARMED" || state.phase === "PHI_CONTACT") && "is-contact-focus", dragging && "is-dragging", cameraInteracting && "is-camera-interacting", `storm--${storm}`, `phi--${phi}`, outcome && `outcome--${outcome.toLowerCase()}`].filter(Boolean).join(" ");

  return (
    <TvStage className={rootClass} hidden={hidden}>
      <svg className="hv-map" viewBox="0 0 3840 2160" role="group" aria-label="Mapa vivo da Base Horizonte. Use a rodinha para aplicar zoom e arraste para navegar." onPointerDown={beginDrag} onPointerMove={moveDrag} onPointerUp={endDrag} onPointerCancel={endDrag} onWheel={handleWheel}>
        <MapDefs />
        <g className="cam" style={{ transform: `translate(${camera.x}px, ${camera.y}px) scale(${camera.s})` }}>
          <StaticGround />
          <FloorStates views={views} storm={storm} dark={dark} outcome={outcome} />
          <Doors storm={storm} phi={phi} />
          <PhiTechFloor state={state} paused={paused} animate={animate} />
          <Leisure storm={storm} />
          <StaticStructures />
          <MissionFlag />
          <Screens views={views} dark={dark} />
          <Radar mode={radarMode({ phi, dark, commsStatus: views.find((view) => view.id === "communications")?.status, restored: state.sectors.communications.radarRestored || views.find((view) => view.id === "communications")?.status === "restaurado" })} contactFlash={contactFlash} docked={phi === "acolhido"} />
          <Flows views={views} dark={dark} />
          <Fans dark={dark} />
          <CoreCapsule energy={state.resources.energy} dark={dark} waveMs={null} />
          <StationLights views={views} effects={effects} dark={dark} />
          <CrewLayer crew={crew} effects={effects} waveElapsedMs={waveMs} animate={animate} working={energyAtWork ? "energy" : null} />
          <HangarOutcome outcome={outcome} />
          <PhiScene phi={phi} contamination={state.resources.contamination} branchMs={branch?.elapsedMs ?? null} phiArt={PHI_ART_URL} />
          <PhiTechObjects state={state} paused={paused} animate={animate} />
          <QuarantineGlass />
          <PoolDome />
          <StaticFront />
          {SECTOR_IDS.map((sectorId) => <OffFrameTag key={sectorId} sectorId={sectorId} count={views.find((view) => view.id === sectorId)?.offFrame ?? 0} />)}
          <VoteLamps state={state} />
          <EnergyFocus active={energyAtWork} />
          <ZonePlates views={views} focus={focus} />
          <HeliosShield state={state} storm={storm} programmed={scene?.shieldProgrammed} paused={paused} animate={animate} />
          <PhiTechTags state={state} paused={paused} />
          <Storm intensity={scene ? (scene.storm === "prevista" ? 0.1 : 0.25) : STORM_INTENSITY[state.phase] ?? 0.2} stage={storm} />
          {openingMs !== null && <OpeningOverlay elapsed={openingMs} animate={animate} />}
          {hover && hover !== focus && <ZoneOutline zone={hover} kind="hover" />}
          {focus && <ZoneOutline zone={focus} kind="focus" />}
          <g className="layer-hits">
            {ZONE_ORDER.map((zone) => {
              const view = views.find((item) => item.id === zone)!;
              return (
                <g
                  key={zone}
                  className="zone-hit"
                  role="button"
                  tabIndex={0}
                  data-zone={zone}
                  aria-pressed={focus === zone}
                  aria-label={`${view.name}: ${view.statusLabel}. ${view.team}. ${view.task}.`}
                  onMouseEnter={() => setHover(zone)}
                  onMouseLeave={() => setHover((value) => (value === zone ? null : value))}
                  onFocus={() => setHover(zone)}
                  onBlur={() => setHover((value) => (value === zone ? null : value))}
                  onClick={() => { if (!suppressClick.current) pick(zone); }}
                  onKeyDown={(event) => {
                    if (event.key === "Enter" || event.key === " ") {
                      event.preventDefault();
                      pick(zone);
                    }
                  }}
                >
                  {zoneHitPoints(zone).map((points, index) => <polygon key={index} points={points} />)}
                </g>
              );
            })}
          </g>
        </g>
      </svg>
      <nav className="map-navigation" aria-label="Controles de navegação do mapa">
        <button type="button" onClick={() => zoomBy(1 / 1.25)} aria-label="Diminuir zoom">−</button>
        <output aria-live="polite" aria-label={`Zoom do mapa: ${Math.round(camera.s * 100)}%`}>{Math.round(camera.s * 100)}%</output>
        <button type="button" className="map-navigation__overview" onClick={() => pick(null)} aria-keyshortcuts="Escape">Visão geral</button>
        <button type="button" onClick={() => zoomBy(1.25)} aria-label="Aumentar zoom">+</button>
      </nav>
      <MapHud state={state} effects={effects} economy={economy} listOpen={listOpen} onToggleEconomy={toggleEconomy} onToggleList={() => setListOpen((value) => !value)} focused={Boolean(focus)} openingMs={openingMs} participantCount={activeParticipantCount(state)} />
      <NarrativeEventOverlay state={state} />
      {hoverView && hoverAnchor && <ZoneTooltip view={hoverView} at={hoverAnchor} />}
      {focusView && <FocusPanel state={state} view={focusView} onClose={() => pick(null)} onStep={step} />}
      {!focusView && setupPanel && <div className="setup-panel">{setupPanel}</div>}
      {!focusView && openingMs !== null && <OpeningConsole elapsed={openingMs} paused={paused} participantCount={activeParticipantCount(state)} />}
      {transmission && <TransmissionPanel state={state} phiArt={PHI_ART_URL}>{transmission}</TransmissionPanel>}
      <RoomList views={views} visible={listOpen} onPick={(zone) => { setListOpen(false); pick(zone); }} />
      <TvPauseFrame state={state} />
    </TvStage>
  );
}
