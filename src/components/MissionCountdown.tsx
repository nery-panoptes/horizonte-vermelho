import { useEffect, useRef, useState } from "react";
import { formatDuration } from "./Clock";

export function MissionCountdown({ timerKey, durationSeconds, paused, finished, onExpire }: { timerKey: string; durationSeconds: number; paused: boolean; finished: boolean; onExpire: () => void }) {
  const storageKey = `hv:mission-time:${timerKey}`;
  const expiredKey = `hv:mission-expired:${timerKey}`;
  const [remainingMs, setRemainingMs] = useState(() => Number(localStorage.getItem(storageKey)) || durationSeconds * 1_000);
  const expireRef = useRef(onExpire);
  expireRef.current = onExpire;

  useEffect(() => {
    setRemainingMs(Number(localStorage.getItem(storageKey)) || durationSeconds * 1_000);
  }, [durationSeconds, storageKey]);

  useEffect(() => {
    if (paused || finished || remainingMs <= 0) return;
    const interval = window.setInterval(() => {
      setRemainingMs((current) => {
        const next = Math.max(0, current - 250);
        localStorage.setItem(storageKey, String(next));
        return next;
      });
    }, 250);
    return () => window.clearInterval(interval);
  }, [finished, paused, remainingMs, storageKey]);

  useEffect(() => {
    if (remainingMs > 0 || finished || localStorage.getItem(expiredKey)) return;
    localStorage.setItem(expiredKey, "true");
    expireRef.current();
  }, [expiredKey, finished, remainingMs]);

  return (
    <div className={`mission-countdown ${remainingMs <= 15_000 ? "mission-countdown--danger" : ""}`} role="timer" aria-label={`Tempo da missão: ${formatDuration(remainingMs)}`}>
      <span>Tempo da missão</span><strong>{formatDuration(remainingMs)}</strong>{paused && <small>Congelado</small>}
    </div>
  );
}
