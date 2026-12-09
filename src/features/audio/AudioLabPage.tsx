import { useEffect, useMemo, useState } from "react";
import { ASSETS, CUES, LOOP_IDS, ONESHOT_IDS, type CueDef, type LoopId, type OneshotId } from "../../audio/cues";
import { AudioEngine } from "../../audio/engine";
import { PHI_TRANSMISSION, planPhiSpeech } from "../../audio/phiSpeech";
import { browserStorage, loadMix, saveMix } from "../../audio/preferences";
import { prefersReducedMotion } from "../../audio/useDisplayAudio";
import { AUDIO_CHANNELS, CHANNEL_LABELS, type AudioMix, type EngineSnapshot } from "../../audio/types";
import { PhiTransmission } from "../../components/audio/PhiTransmission";

function sourceText(cue: CueDef): string {
  if (cue.source.type === "synth") return "Síntese original em Web Audio";
  const origin = ASSETS[cue.source.asset].origin;
  if (origin.kind === "original") return `Original · ${cue.source.asset}.m4a`;
  return `CC0 · “${origin.title}”, ${origin.author} · ${cue.source.asset}.m4a`;
}

/** Rota de audição: todos os sons finais, a fala de Phi e a pausa, num só lugar. */
export function AudioLabPage() {
  const [engine, setEngine] = useState<AudioEngine | null>(null);
  const [snapshot, setSnapshot] = useState<EngineSnapshot | null>(null);
  const [mix, setMix] = useState<AudioMix>(() => loadMix(browserStorage(), "lab"));
  const [loops, setLoops] = useState<Partial<Record<LoopId, number>>>({});
  const [phiRun, setPhiRun] = useState<{ key: string; ids: string[] } | null>(null);
  const [reduced, setReduced] = useState(() => prefersReducedMotion());
  const [runCounter, setRunCounter] = useState(0);

  useEffect(() => {
    const created = new AudioEngine({ mix: loadMix(browserStorage(), "lab") });
    setEngine(created);
    // Só em desenvolvimento: permite inspecionar o motor no console durante os ensaios.
    if (import.meta.env.DEV) (window as unknown as { __hvAudio?: AudioEngine }).__hvAudio = created;
    const unsubscribe = created.subscribe(setSnapshot);
    return () => { unsubscribe(); created.dispose(); };
  }, []);

  useEffect(() => { engine?.setLoops(loops); }, [engine, loops]);

  const updateMix = (next: AudioMix) => {
    setMix(next);
    saveMix(browserStorage(), "lab", next);
    engine?.setMix(next);
  };

  const phiMessages = useMemo(() => {
    const ids = phiRun?.ids ?? PHI_TRANSMISSION.map((message) => message.id);
    return PHI_TRANSMISSION.filter((message) => ids.includes(message.id));
  }, [phiRun]);

  const runPhi = (ids: string[]) => {
    setRunCounter((value) => value + 1);
    setPhiRun({ key: `lab-${runCounter + 1}`, ids });
  };

  const running = snapshot?.status === "running";
  const paused = Boolean(snapshot?.paused);
  const nodes = engine?.activeNodeCount() ?? 0;

  return (
    <main className="audio-lab">
      <header className="audio-lab__header">
        <div><p className="eyebrow">Horizonte Vermelho · D05</p><h1>Audição dos sons finais</h1><p className="muted">Cada som tem legenda, canal e origem. Nada aqui altera a sessão do jogo.</p></div>
        <div className="audio-lab__status" role="status">
          <strong>{snapshot?.status === "running" ? "Áudio ativo" : snapshot?.status === "loading" ? "Carregando…" : snapshot?.status === "unsupported" ? "Sem suporte a áudio" : "Áudio bloqueado"}</strong>
          <span>{snapshot?.loadedAssets ?? 0} arquivos decodificados · {snapshot?.activeLoops.length ?? 0} laços · {snapshot?.activeSounds ?? 0} sons · {snapshot?.speaking ? "Phi falando" : "Phi em silêncio"} · {nodes} nós ativos</span>
          {!running && <button className="button button--primary" onClick={() => void engine?.unlock()}>ATIVAR ÁUDIO</button>}
        </div>
      </header>

      <section className="panel audio-lab__section">
        <div className="section-heading"><div><p className="eyebrow">Mixagem desta página</p><h2>Canais</h2></div><div className="control-row"><button className="button button--danger" onClick={() => { setLoops({}); setPhiRun(null); engine?.stopAll(); }}>PARAR TODOS OS SONS</button>{snapshot?.halted && <button className="button" onClick={() => engine?.release()}>Retomar sons</button>}</div></div>
        <div className="audio-lab__mix">
          <label className="audio-admin__row"><span>Mestre</span><input type="range" min={0} max={100} value={Math.round(mix.master * 100)} onChange={(event) => updateMix({ ...mix, master: Number(event.target.value) / 100 })} /><output>{Math.round(mix.master * 100)}%</output><button className="button button--small" onClick={() => updateMix({ ...mix, muted: !mix.muted })} aria-pressed={mix.muted}>{mix.muted ? "Mudo" : "Silenciar"}</button></label>
          {AUDIO_CHANNELS.map((channel) => <label className="audio-admin__row" key={channel}><span>{CHANNEL_LABELS[channel]}</span><input type="range" min={0} max={100} value={Math.round(mix[channel] * 100)} onChange={(event) => updateMix({ ...mix, [channel]: Number(event.target.value) / 100 })} /><output>{Math.round(mix[channel] * 100)}%</output><button className="button button--small" disabled={!running} onClick={() => engine?.testChannel(channel)}>Testar</button></label>)}
        </div>
      </section>

      <section className="panel audio-lab__section">
        <div className="section-heading"><div><p className="eyebrow">Fala sintetizada, sem sample</p><h2>Phi</h2></div>
          <div className="control-row">
            <button className="button button--primary" disabled={paused} onClick={() => runPhi(PHI_TRANSMISSION.map((message) => message.id))}>Transmissão completa</button>
            <button className="button" onClick={() => setPhiRun(null)}>Interromper</button>
            <label className="audio-lab__check"><input type="checkbox" checked={reduced} onChange={(event) => setReduced(event.target.checked)} /> Movimento reduzido</label>
            <select className="audio-lab__select" value={mix.phiMode} onChange={(event) => updateMix({ ...mix, phiMode: event.target.value as AudioMix["phiMode"] })} aria-label="Modo da fala de Phi"><option value="normal">Bipes sincronizados</option><option value="reduced">Reduzida</option><option value="off">Desligada</option></select>
          </div>
        </div>
        <div className="audio-lab__phi">
          <div className="contact-signal"><div className="phi-seal" aria-hidden="true"><span>φ</span></div><PhiTransmission engine={engine} messages={phiMessages} runKey={phiRun?.key ?? null} active={phiRun !== null && !paused} reduced={reduced} /></div>
          <table className="audio-lab__table">
            <thead><tr><th>Mensagem</th><th>Contorno</th><th>Bipes</th><th>Duração</th><th></th></tr></thead>
            <tbody>
              {PHI_TRANSMISSION.map((message) => {
                const plan = planPhiSpeech(message.text, message.id);
                return <tr key={message.id}><td>{message.text}</td><td>{plan.contour === "rise" ? "Sobe" : plan.contour === "fall" ? "Desce" : "Arco"}</td><td>{plan.beeps.length}</td><td>{(plan.totalMs / 1000).toFixed(1)} s</td><td><button className="button button--small" disabled={paused} onClick={() => runPhi([message.id])}>Falar</button></td></tr>;
              })}
            </tbody>
          </table>
        </div>
      </section>

      <section className="panel audio-lab__section">
        <div className="section-heading"><div><p className="eyebrow">Pausa Pedagógica</p><h2>Aviso único e silêncio</h2></div>
          <div className="control-row">
            <button className="button button--warning" disabled={!running || snapshot?.paused} onClick={() => engine?.pause({ chime: true })}>Simular pausa</button>
            <button className="button" disabled={!snapshot?.paused} onClick={() => engine?.resume()}>Retomar com fade-in</button>
          </div>
        </div>
        <p className="muted">Ligue um laço, comece a fala de Phi e pause: tudo para na hora, inclusive a revelação do texto, toca o aviso e o silêncio fica total. Ao retomar, os laços voltam em 1,6 s; a mensagem interrompida não continua, e uma nova fala precisa ser iniciada de propósito.</p>
      </section>

      <section className="panel audio-lab__section">
        <div className="section-heading"><div><p className="eyebrow">{LOOP_IDS.length} laços</p><h2>Ambiências</h2></div></div>
        <table className="audio-lab__table">
          <thead><tr><th>Laço</th><th>Canal</th><th>Origem</th><th></th></tr></thead>
          <tbody>
            {LOOP_IDS.map((id) => {
              const on = Boolean(loops[id]);
              return <tr key={id}><td>{CUES[id].label}</td><td>{CHANNEL_LABELS[CUES[id].channel]}</td><td>{sourceText(CUES[id])}</td><td><button className={`button button--small ${on ? "is-selected" : ""}`} aria-pressed={on} disabled={!running} onClick={() => setLoops((current) => { const next = { ...current }; if (on) delete next[id]; else next[id] = 1; return next; })}>{on ? "Desligar" : "Ligar"}</button></td></tr>;
            })}
          </tbody>
        </table>
      </section>

      <section className="panel audio-lab__section">
        <div className="section-heading"><div><p className="eyebrow">{ONESHOT_IDS.length} sons únicos</p><h2>Eventos</h2></div></div>
        <table className="audio-lab__table">
          <thead><tr><th>Som</th><th>Legenda</th><th>Canal</th><th>Origem</th><th></th></tr></thead>
          <tbody>
            {ONESHOT_IDS.map((id: OneshotId) => <tr key={id}><td>{CUES[id].label}</td><td>{CUES[id].caption}</td><td>{CHANNEL_LABELS[CUES[id].channel]}</td><td>{sourceText(CUES[id])}</td><td><button className="button button--small" disabled={!running} onClick={() => engine?.play(id)}>Tocar</button></td></tr>)}
          </tbody>
        </table>
      </section>
    </main>
  );
}
