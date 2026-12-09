import { useEffect, useRef, useState } from "react";
import type { SessionState } from "../../../domain";
import { EFFECT_MS, MapEventTracker, type MapEffect } from "./mapEvents";

export interface ActiveEffect {
  effect: MapEffect;
  /** Tempo de cena já decorrido (congela durante a pausa). */
  elapsedMs: number;
}

function sessionStore() {
  try {
    return typeof window !== "undefined" ? window.sessionStorage : null;
  } catch {
    return null;
  }
}

/**
 * Efeitos ativos do mapa. Cada evento anima uma única vez (chave estável, linha de base na
 * montagem, lista persistida em `hv:map:seen:<sessão>`), e o tempo de cena para na pausa.
 */
export function useMapEffects(state: SessionState, paused: boolean): ActiveEffect[] {
  const tracker = useRef<MapEventTracker | null>(null);
  const trackerId = useRef<string | null>(null);
  const active = useRef<Array<{ effect: MapEffect; elapsedMs: number }>>([]);
  const [snapshot, setSnapshot] = useState<ActiveEffect[]>([]);

  if (!tracker.current || trackerId.current !== state.id) {
    tracker.current = new MapEventTracker(state, sessionStore());
    trackerId.current = state.id;
    active.current = [];
  }

  useEffect(() => {
    const fresh = tracker.current!.track(state, Date.now());
    if (fresh.length === 0) return;
    active.current = [...active.current, ...fresh.map((effect) => ({ effect, elapsedMs: 0 }))];
    setSnapshot(active.current.map((item) => ({ ...item })));
  }, [state]);

  useEffect(() => {
    if (paused) return;
    let last = performance.now();
    const timer = window.setInterval(() => {
      if (active.current.length === 0) {
        last = performance.now();
        return;
      }
      const now = performance.now();
      const delta = now - last;
      last = now;
      active.current = active.current.map((item) => ({ ...item, elapsedMs: item.elapsedMs + delta })).filter((item) => item.elapsedMs < EFFECT_MS[item.effect.kind]);
      setSnapshot(active.current.map((item) => ({ ...item })));
    }, 200);
    return () => window.clearInterval(timer);
  }, [paused]);

  return snapshot;
}
