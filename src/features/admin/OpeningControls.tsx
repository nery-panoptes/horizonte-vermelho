import { useEffect, useState } from "react";
import { PHASE_DURATIONS_MS } from "../../app/config";
import { OPENING_SCENES, openingScene } from "../../app/opening";
import { useTvAudioStatus } from "../../components/audio/AudioAdminPanel";
import { activeParticipantCount, directedOpeningTransition, openingElapsedMs, openingRun, type AdminActor, type GameCommand, type SessionState } from "../../domain";

/**
 * Mesa de direção do prólogo. A abertura não possui reprodução automática: cada acontecimento
 * fica na TV até o administrador selecionar o seguinte pelo celular.
 */
export function OpeningControls({ state, admin, run, confirm = (text) => window.confirm(text) }: {
  state: SessionState;
  admin: AdminActor;
  run: (command: GameCommand, success?: string) => void;
  confirm?: (text: string) => boolean;
}) {
  const audio = useTvAudioStatus(state.id);
  const [nowMs, setNowMs] = useState(() => Date.now());
  const transition = directedOpeningTransition(state, nowMs);
  useEffect(() => {
    setNowMs(Date.now());
    if (!transition?.active) return;
    const interval = window.setInterval(() => setNowMs(Date.now()), 100);
    return () => window.clearInterval(interval);
  }, [state.version, transition?.active]);
  const runInfo = openingRun(state);
  const elapsed = openingElapsedMs(state, nowMs) ?? 0;
  const scene = openingScene(elapsed);
  const index = OPENING_SCENES.findIndex((item) => item.id === scene.id);
  const targetScene = transition?.active ? openingScene(transition.toMs) : scene;
  const crew = activeParticipantCount(state);
  const diagnosticDurationMs = PHASE_DURATIONS_MS.DIAGNOSTIC ?? 0;
  if (!runInfo) return null;

  const select = (targetIndex: number) => {
    if (transition?.active) return;
    const target = OPENING_SCENES[targetIndex];
    if (!target) return;
    run(
      { type: "SET_OPENING_SCENE", actor: admin, runId: runInfo.runId, elapsedMs: target.controlMs, nowMs: Date.now() },
      `Cena ${target.number} exibida: ${target.title}.`,
    );
  };
  const complete = () => run(
    { type: "COMPLETE_OPENING", actor: admin, runId: runInfo.runId, diagnosticDurationMs, nowMs: Date.now() },
    "Prólogo encerrado. Missão 1 iniciada.",
  );
  const skip = () => {
    if (!confirm("Pular o restante do prólogo e iniciar agora a Missão 1? O pulo será registrado no log.")) return;
    run({ type: "SKIP_OPENING", actor: admin, runId: runInfo.runId, diagnosticDurationMs, nowMs: Date.now() }, "Abertura pulada (registrado no log). Missão 1 iniciada.");
  };
  const restart = () => {
    if (!confirm("Voltar o prólogo à primeira cena? O reinício será registrado no log.")) return;
    run({ type: "RESTART_OPENING", actor: admin, runId: runInfo.runId, nowMs: Date.now() }, "Prólogo devolvido à primeira cena.");
  };

  return (
    <section className="panel opening-admin" aria-labelledby="abertura-titulo">
      <div className="section-heading">
        <div>
          <p className="eyebrow">Prólogo dirigido · avanço manual · {crew} {crew === 1 ? "astronauta" : "astronautas"}</p>
          <h2 id="abertura-titulo">{transition?.active ? `Transição para a cena ${targetScene.number}: ${targetScene.title}` : `Cena ${scene.number} de ${OPENING_SCENES.length}: ${scene.title}`}</h2>
        </div>
        <strong role="status">{transition?.active ? `Acontecimento em reprodução · ${Math.round(transition.progress * 100)}%` : "Aguardando seu comando"}</strong>
      </div>

      <ol className="opening-admin__scenes">
        {OPENING_SCENES.map((item, itemIndex) => (
          <li key={item.id} aria-current={item.id === scene.id ? "step" : undefined} className={item.number < scene.number ? "is-done" : item.id === scene.id ? "is-now" : ""}>
            <button className="button button--quiet" type="button" onClick={() => select(itemIndex)} disabled={transition?.active || item.id === scene.id}>
              <span>{String(item.number).padStart(2, "0")}</span> {item.title}
            </button>
          </li>
        ))}
      </ol>

      <div className="control-row">
        <button className="button" type="button" disabled={transition?.active || index <= 0} onClick={() => select(index - 1)}>Cena anterior</button>
        {index < OPENING_SCENES.length - 1
          ? <button className="button button--primary" type="button" disabled={transition?.active} onClick={() => select(index + 1)}>Próximo acontecimento</button>
          : <button className="button button--primary" type="button" disabled={transition?.active} onClick={complete}>Encerrar prólogo e iniciar Missão 1</button>}
        <button className="button" type="button" disabled={transition?.active || index === 0} onClick={restart}>Voltar ao início</button>
        <button className="button button--warning" type="button" disabled={transition?.active} onClick={skip}>Pular restante</button>
      </div>

      <p className="muted">Cada avanço reproduz a transição audiovisual e depois congela o novo acontecimento pelo tempo que você quiser. Avance apenas depois da leitura, da sua fala e da reação do grupo. Os astronautas mostrados no mapa correspondem às pessoas credenciadas.</p>
      <p className={`opening-admin__audio opening-admin__audio--${audio.tone}`} role="status"><strong>Áudio da TV:</strong> {audio.text} Sem áudio, o prólogo continua completo com legendas e texto na tela.</p>
    </section>
  );
}
