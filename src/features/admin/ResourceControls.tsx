import type { GameCommand, ResourceKey, SessionState } from "../../domain";

const labels: Record<ResourceKey, string> = {
  oxygen: "Oxigênio",
  energy: "Energia",
  biohabitat: "Biohabitat",
  hull: "Integridade",
  contamination: "Contaminação",
  shield: "Escudo",
};

export function ResourceControls({ state, run, locked = false }: { state: SessionState; run: (command: GameCommand, success?: string) => void; locked?: boolean }) {
  return (
    <section className="panel resource-controls">
      <p className="eyebrow">Ajuste manual de recursos</p>
      {(Object.keys(labels) as ResourceKey[]).map((resource) => (
        <div key={resource}>
          <span>{labels[resource]}</span>
          <button className="button button--small" disabled={locked} onClick={() => run({ type: "ADJUST_RESOURCE", actor: { kind: "admin", uid: state.adminUid }, resource, delta: -5, reason: "Intervenção administrativa", nowMs: Date.now() }, `${labels[resource]} reduzido em 5 pontos.`)} aria-label={`Reduzir ${labels[resource]}`}>−5</button>
          <strong>{state.resources[resource]}%</strong>
          <button className="button button--small" disabled={locked} onClick={() => run({ type: "ADJUST_RESOURCE", actor: { kind: "admin", uid: state.adminUid }, resource, delta: 5, reason: "Intervenção administrativa", nowMs: Date.now() }, `${labels[resource]} aumentado em 5 pontos.`)} aria-label={`Aumentar ${labels[resource]}`}>+5</button>
        </div>
      ))}
    </section>
  );
}
