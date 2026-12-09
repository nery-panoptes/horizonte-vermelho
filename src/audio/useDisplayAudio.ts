import { useCallback, useEffect, useRef, useState } from "react";
import { openingElapsedMs, type SectorId, type SessionState } from "../domain";
import { CaptionController, routeCaptions, type Caption } from "./captionController";
import { CUES } from "./cues";
import { commandId, CommandDeduper, createBroadcastTransport, STATUS_HEARTBEAT_MS, type DisplayAudioStatus } from "./audioLink";
import { CueTracker, deriveLoops } from "./director";
import { AudioEngine } from "./engine";
import { OpeningCueTracker, openingLoopBand, openingLoops } from "./openingAudio";
import { browserStorage, loadMix, saveMix } from "./preferences";
import type { AudioMix, EngineSnapshot } from "./types";
import { registerStationAudioHandler } from "./stationAudioBridge";
import type { StationAudioAction } from "../remote/controlProtocol";

export type { Caption } from "./captionController";

export function prefersReducedMotion(): boolean {
  return typeof window !== "undefined" && typeof window.matchMedia === "function" && window.matchMedia("(prefers-reduced-motion: reduce)").matches;
}

/**
 * Áudio da TV.
 *
 * - O motor só toca depois do botão ATIVAR ÁUDIO E ENTRAR EM TELA CHEIA.
 * - As legendas não dependem do som: aparecem mesmo com o áudio bloqueado ou recusado.
 * - O `CaptionController` cuida das legendas agendadas: pausa, FINISHED, PARAR TODOS OS SONS e
 *   desmontagem cancelam o que estava pendente, e retomar não ressuscita nada.
 * - Os eventos que já existiam ao abrir a TV não tocam (recarga sem repetição).
 */
export function useDisplayAudio(
  state: SessionState,
  focus: SectorId | null,
  remoteStation = false,
  publishRemoteStatus?: (status: DisplayAudioStatus) => Promise<void>,
) {
  const storage = browserStorage();
  const engineRef = useRef<AudioEngine | null>(null);
  const [engine, setEngine] = useState<AudioEngine | null>(null);
  const [snapshot, setSnapshot] = useState<EngineSnapshot | null>(null);
  const [mix, setMixState] = useState<AudioMix>(() => loadMix(storage, "display"));
  const mixRef = useRef(mix);
  mixRef.current = mix;
  const [gateOpen, setGateOpen] = useState(true);
  const [silentByChoice, setSilentByChoice] = useState(false);
  const [captions, setCaptions] = useState<Caption[]>([]);
  const [phiRunKey, setPhiRunKey] = useState<string | null>(null);
  const trackerRef = useRef<CueTracker | null>(null);
  if (!trackerRef.current) trackerRef.current = new CueTracker(state, { nowMs: Date.now(), storage: typeof sessionStorage === "undefined" ? null : sessionStorage });
  const openingRef = useRef<OpeningCueTracker | null>(null);
  if (!openingRef.current) openingRef.current = new OpeningCueTracker(state, { nowMs: Date.now(), storage: typeof sessionStorage === "undefined" ? null : sessionStorage });
  const stateRef = useRef(state);
  stateRef.current = state;
  const [openingBand, setOpeningBand] = useState(() => openingLoopBand(openingElapsedMs(state, Date.now())));

  // Um motor por montagem. No StrictMode a montagem dupla descarta o primeiro.
  useEffect(() => {
    const created = new AudioEngine({ mix: loadMix(browserStorage(), "display") });
    engineRef.current = created;
    setEngine(created);
    // Só em desenvolvimento: permite inspecionar o motor no console durante os ensaios.
    if (import.meta.env.DEV) (window as unknown as { __hvAudio?: AudioEngine }).__hvAudio = created;
    const unsubscribe = created.subscribe(setSnapshot);
    return () => {
      unsubscribe();
      created.dispose();
      if (engineRef.current === created) engineRef.current = null;
    };
  }, []);

  // Legendas: um controlador por montagem; desmontar cancela todos os seus timers.
  const captionsRef = useRef<CaptionController | null>(null);
  useEffect(() => {
    const controller = new CaptionController({ onChange: setCaptions });
    captionsRef.current = controller;
    return () => {
      controller.dispose();
      if (captionsRef.current === controller) captionsRef.current = null;
    };
  }, []);

  // Outra sessão: a sequência narrativa anterior deixa de valer.
  useEffect(() => () => captionsRef.current?.cancelPending(), [state.id]);

  const pushCaption = useCallback((key: string, text: string) => {
    captionsRef.current?.show(key, text);
  }, []);

  // Eventos novos: legenda sempre, som quando possível. Cada chave sai uma única vez.
  useEffect(() => {
    const current = engineRef.current;
    const captionsCtl = captionsRef.current;
    const result = trackerRef.current!.track(state, Date.now());
    // Legendas: fim e pausa valem antes de qualquer legenda nova; nada pendente sobrevive a eles.
    if (captionsCtl) routeCaptions(captionsCtl, { finished: state.phase === "FINISHED", paused: state.clock.status === "paused" }, result, CUES.pause_chime.caption ?? undefined);
    for (const control of result.controls) {
      if (control.kind === "pause") current?.pause({ chime: true, key: control.key });
      else if (control.kind === "resume") current?.resume();
      else if (control.kind === "phi-transmission") setPhiRunKey(control.key);
    }
    for (const cue of result.cues) current?.play(cue.cueId, { key: cue.key, delayMs: cue.delayMs });
  }, [state, engine]);

  // Abertura: as batidas seguem o instante da abertura (relógio da sessão), não eventos.
  // O prólogo automático usa o relógio; o dirigido mantém o relógio ocioso entre cenas.
  // Mesmo assim, o rastreador precisa continuar vivo para acompanhar a pequena transição
  // sincronizada disparada por cada comando do Controle.
  const openingActive = state.phase === "OPENING";
  useEffect(() => {
    const tick = () => {
      const current = stateRef.current;
      const nowMs = Date.now();
      setOpeningBand(openingLoopBand(openingElapsedMs(current, nowMs)));
      const cues = openingRef.current!.track(current, nowMs);
      if (cues.length === 0) return;
      const captionsCtl = captionsRef.current;
      if (captionsCtl) routeCaptions(captionsCtl, { finished: false, paused: false }, { cues, controls: [] }, CUES.pause_chime.caption ?? undefined);
      for (const cue of cues) engineRef.current?.play(cue.cueId, { key: cue.key });
    };
    tick();
    if (!openingActive) return;
    const interval = window.setInterval(tick, 200);
    return () => window.clearInterval(interval);
  }, [openingActive, state.clock.startedAtMs, engine]);

  // Estado contínuo: pausa, fim e laços.
  useEffect(() => {
    if (!engine) return;
    if (state.phase === "FINISHED") engine.finish();
    else engine.reopen();
    if (state.clock.status === "paused") engine.pause({ chime: false });
    else engine.resume();
    const opening = openingElapsedMs(state, Date.now());
    engine.setLoops(opening === null ? deriveLoops(state, focus) : state.clock.status === "paused" ? {} : openingLoops(state, opening, focus));
  }, [engine, state, focus, openingBand]);

  // Canal com o administrador.
  const statusRef = useRef<() => DisplayAudioStatus>(() => ({ kind: "status", status: "locked", silentByChoice: false, mix, paused: false, halted: false, finished: false, missingAssets: 0, sentAtMs: Date.now() }));
  statusRef.current = () => {
    const snap = engineRef.current?.snapshot();
    return {
      kind: "status",
      status: snap?.status ?? "locked",
      silentByChoice,
      mix: mixRef.current,
      paused: snap?.paused ?? false,
      halted: snap?.halted ?? false,
      finished: snap?.finished ?? false,
      missingAssets: snap?.missingAssets.length ?? 0,
      sentAtMs: Date.now(),
    };
  };

  const transportRef = useRef<ReturnType<typeof createBroadcastTransport> | null>(null);
  useEffect(() => {
    if (remoteStation) return;
    const transport = createBroadcastTransport(state.id);
    transportRef.current = transport;
    const deduper = new CommandDeduper();
    const unsubscribe = transport.subscribe((message) => {
      if (message.kind !== "command" || !deduper.accept(message.id)) return;
      const current = engineRef.current;
      if (message.type === "set-mix") {
        setMixState(message.mix);
        saveMix(browserStorage(), "display", message.mix);
        current?.setMix(message.mix);
      } else if (message.type === "test") {
        current?.testChannel(message.channel);
      } else if (message.type === "stop-all") {
        current?.stopAll();
        // As legendas ainda por vir pertencem aos sons interrompidos.
        captionsRef.current?.cancelPending();
      } else if (message.type === "release") {
        current?.release();
      }
      transport.send(statusRef.current());
    });
    const heartbeat = setInterval(() => transport.send(statusRef.current()), STATUS_HEARTBEAT_MS);
    transport.send(statusRef.current());
    return () => {
      clearInterval(heartbeat);
      unsubscribe();
      transport.close();
      transportRef.current = null;
    };
  }, [remoteStation, state.id]);

  // No Modo Estação o processador Firebase chama o motor diretamente. Os ids já aplicados ficam
  // no navegador do Mac, evitando repetir um teste de som após recarga ou retomada da fila.
  useEffect(() => {
    if (!remoteStation) return;
    const ledgerKey = `hv:audio:station-ledger:${state.id}`;
    const readLedger = () => {
      try {
        const parsed = JSON.parse(localStorage.getItem(ledgerKey) ?? "[]");
        return new Set<string>(Array.isArray(parsed) ? parsed.filter((value): value is string => typeof value === "string") : []);
      } catch {
        return new Set<string>();
      }
    };
    const seen = readLedger();
    const remember = (id: string) => {
      seen.add(id);
      while (seen.size > 500) seen.delete(seen.values().next().value as string);
      try { localStorage.setItem(ledgerKey, JSON.stringify([...seen])); } catch { /* modo privado */ }
    };
    const execute = async (action: StationAudioAction): Promise<DisplayAudioStatus> => {
      if (seen.has(action.id)) return statusRef.current();
      const current = engineRef.current;
      if (action.type !== "request-status" && !current) throw new Error("O motor de áudio da Estação ainda não foi montado.");
      if (action.type === "set-mix") {
        mixRef.current = action.mix;
        setMixState(action.mix);
        saveMix(browserStorage(), "display", action.mix);
        current?.setMix(action.mix);
      } else if (action.type === "test") current?.testChannel(action.channel);
      else if (action.type === "stop-all") {
        current?.stopAll();
        captionsRef.current?.cancelPending();
      } else if (action.type === "release") current?.release();
      remember(action.id);
      const status = statusRef.current();
      await publishRemoteStatus?.(status);
      return status;
    };
    return registerStationAudioHandler(execute);
  }, [publishRemoteStatus, remoteStation, state.id]);

  useEffect(() => {
    if (!remoteStation || !publishRemoteStatus) return;
    const publish = () => void publishRemoteStatus(statusRef.current()).catch(() => undefined);
    publish();
    const heartbeat = window.setInterval(publish, STATUS_HEARTBEAT_MS);
    return () => window.clearInterval(heartbeat);
  }, [publishRemoteStatus, remoteStation, state.id]);

  useEffect(() => {
    const status = statusRef.current();
    if (remoteStation) void publishRemoteStatus?.(status).catch(() => undefined);
    else transportRef.current?.send(status);
  }, [snapshot, mix, silentByChoice, remoteStation, publishRemoteStatus]);

  const unlock = useCallback(() => {
    const current = engineRef.current;
    setGateOpen(false);
    setSilentByChoice(false);
    const root = document.documentElement;
    if (!document.fullscreenElement && root.requestFullscreen) root.requestFullscreen().catch(() => undefined);
    if (!current) return;
    current.setMix(loadMix(browserStorage(), "display"));
    void current.unlock();
  }, []);

  const continueSilently = useCallback(() => {
    setGateOpen(false);
    setSilentByChoice(true);
  }, []);

  return { engine, snapshot, mix, gateOpen, silentByChoice, captions, phiRunKey, unlock, continueSilently, pushCaption, commandId };
}
