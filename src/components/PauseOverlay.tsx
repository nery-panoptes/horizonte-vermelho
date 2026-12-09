import type { SessionState } from "../domain";

export function PauseOverlay({ state }: { state: SessionState }) {
  if (state.clock.status !== "paused") return null;
  return (
    <div className="pause-overlay" role="dialog" aria-modal="true" aria-labelledby="pause-title">
      <div className="pause-overlay__panel">
        <span className="pause-overlay__icon" aria-hidden="true">Ⅱ</span>
        <p className="eyebrow">Todos os cronômetros congelados</p>
        <h2 id="pause-title">Pausa Pedagógica</h2>
        <p>{state.pause?.reason || "Aguarde a mediação da equipe responsável."}</p>
        <p className="muted">Respostas em andamento foram preservadas.</p>
      </div>
    </div>
  );
}
