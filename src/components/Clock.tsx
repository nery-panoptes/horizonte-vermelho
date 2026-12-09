import { useEffect, useState } from "react";
import type { SessionState } from "../domain";
import { clockDisplay } from "./clockDisplay";

export { formatDuration } from "./clockDisplay";

export function Clock({ state, compact = false }: { state: SessionState; compact?: boolean }) {
  const [, rerender] = useState(0);
  const display = clockDisplay(state, Date.now());
  useEffect(() => {
    if (!display.ticking) return;
    const interval = window.setInterval(() => rerender((value) => value + 1), 250);
    return () => window.clearInterval(interval);
  }, [display.ticking, state.clock.startedAtMs]);

  // Credenciamento e contato com Phi duram o tempo necessário para a mediação.
  if (["WARMUP", "CONTACT_ARMED", "PHI_CONTACT"].includes(state.phase)) return null;

  return (
    <div className={`clock ${compact ? "clock--compact" : ""} ${state.phase === "FINISHED" ? "clock--ended" : ""}`} role="timer" aria-label={display.ariaLabel}>
      <span className="eyebrow">{state.phase === "FINISHED" ? "Oficina concluída" : "Tempo da etapa"}</span>
      <strong>{display.value}</strong>
      <span className={`status-pill status-pill--${display.status}`}>{display.statusLabel}</span>
    </div>
  );
}
