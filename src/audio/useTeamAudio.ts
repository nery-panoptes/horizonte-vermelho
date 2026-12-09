import { useCallback, useEffect, useRef, useState } from "react";
import type { OneshotId } from "./cues";
import { AudioEngine } from "./engine";
import { browserStorage, loadMix, saveMix } from "./preferences";
import type { EngineStatus } from "./types";

/**
 * Som do celular do líder: começa desligado. Ligado, toca só confirmações curtas
 * sintetizadas (acerto, erro, pista, voto). Nenhum arquivo é baixado no celular.
 *
 * A preferência fica no aparelho. Depois de recarregar, o navegador exige um novo toque
 * para liberar o som; até lá o botão avisa.
 */
export function useTeamAudio(paused: boolean, finished: boolean) {
  const engineRef = useRef<AudioEngine | null>(null);
  const [enabled, setEnabled] = useState(() => !loadMix(browserStorage(), "team").muted);
  const [status, setStatus] = useState<EngineStatus>("locked");

  useEffect(() => {
    const created = new AudioEngine({ assets: [], mix: loadMix(browserStorage(), "team") });
    engineRef.current = created;
    const unsubscribe = created.subscribe((snapshot) => setStatus(snapshot.status));
    return () => {
      unsubscribe();
      created.dispose();
      if (engineRef.current === created) engineRef.current = null;
    };
  }, []);

  useEffect(() => {
    const engine = engineRef.current;
    if (!engine) return;
    if (finished) engine.finish();
    else engine.reopen();
    if (paused) engine.pause({ chime: false });
    else engine.resume();
  }, [paused, finished]);

  const toggle = useCallback(() => {
    const engine = engineRef.current;
    const storage = browserStorage();
    // Ligado mas ainda bloqueado (após recarregar): o toque só libera.
    const turnOn = !enabled || (engine !== null && engine.snapshot().status !== "running");
    const next = { ...loadMix(storage, "team"), muted: !turnOn };
    saveMix(storage, "team", next);
    setEnabled(turnOn);
    if (!engine) return;
    engine.setMix(next);
    if (turnOn) void engine.unlock();
  }, [enabled]);

  const play = useCallback((cueId: OneshotId, delayMs = 0) => {
    if (!enabled) return;
    engineRef.current?.play(cueId, { delayMs });
  }, [enabled]);

  return { enabled, status, toggle, play };
}
