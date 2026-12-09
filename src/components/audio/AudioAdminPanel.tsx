import { useEffect, useRef, useState } from "react";
import { commandId, createBroadcastTransport, STATUS_STALE_MS, type AdminAudioCommand, type AudioTransport, type DisplayAudioStatus } from "../../audio/audioLink";
import { browserStorage, loadMix } from "../../audio/preferences";
import { AUDIO_CHANNELS, CHANNEL_LABELS, type AudioChannel, type AudioMix, type PhiMode } from "../../audio/types";
import { useOptionalSession } from "../../app/SessionContext";
import type { ControlCommandType } from "../../remote/controlProtocol";

type CommandBody = AdminAudioCommand extends infer C ? C extends AdminAudioCommand ? Omit<C, "id" | "kind"> : never : never;

export function describeTvAudio(status: DisplayAudioStatus | null, stale: boolean): { text: string; tone: "ok" | "warn" | "off" } {
  if (!status || stale) return { text: "TV sem resposta. Abra a TV neste navegador.", tone: "off" };
  if (status.finished) return { text: "Missão encerrada: TV em silêncio.", tone: "off" };
  if (status.halted) return { text: "Sons parados pelo administrador.", tone: "warn" };
  if (status.paused) return { text: "Pausa pedagógica: TV em silêncio.", tone: "warn" };
  switch (status.status) {
    case "running": return { text: status.missingAssets ? `Áudio ativo na TV (${status.missingAssets} arquivo(s) não carregado(s)).` : "Áudio ativo na TV.", tone: status.missingAssets ? "warn" : "ok" };
    case "loading": return { text: "TV carregando os sons…", tone: "warn" };
    case "suspended": return { text: "Áudio suspenso na TV. Toque em “Ativar áudio” na TV.", tone: "warn" };
    case "unsupported": return { text: "O navegador da TV não tem suporte a áudio. Só legendas.", tone: "off" };
    default: return { text: status.silentByChoice ? "A TV seguiu sem áudio. Só legendas." : "Áudio bloqueado: Falta o clique em ATIVAR ÁUDIO na TV.", tone: "warn" };
  }
}

/** Estado do áudio da TV, só leitura (usado também pelos controles da abertura). */
export function useTvAudioStatus(sessionId: string): { text: string; tone: "ok" | "warn" | "off" } {
  const session = useOptionalSession();
  const isLocalPrototype = session?.isLocalPrototype ?? true;
  const stationAudioStatus = session?.stationAudioStatus ?? null;
  const submitStationControl = session?.submitStationControl;
  const [localStatus, setLocalStatus] = useState<DisplayAudioStatus | null>(null);
  const [now, setNow] = useState(() => Date.now());
  useEffect(() => {
    if (!isLocalPrototype) {
      void submitStationControl?.("AUDIO_REQUEST_STATUS").catch(() => undefined);
      const clock = setInterval(() => setNow(Date.now()), 1_000);
      return () => clearInterval(clock);
    }
    const transport = createBroadcastTransport(sessionId);
    const unsubscribe = transport.subscribe((message) => { if (message.kind === "status") setLocalStatus(message); });
    transport.send({ kind: "command", id: commandId("status"), type: "request-status" });
    const clock = setInterval(() => setNow(Date.now()), 1_000);
    return () => {
      clearInterval(clock);
      unsubscribe();
      transport.close();
    };
  }, [isLocalPrototype, sessionId, submitStationControl]);
  const status = isLocalPrototype ? localStatus : stationAudioStatus;
  return describeTvAudio(status, !status || now - status.sentAtMs > STATUS_STALE_MS);
}

/** Mesa de som da TV no painel do administrador. */
export function AudioAdminPanel({ sessionId, locked }: { sessionId: string; locked: boolean }) {
  const session = useOptionalSession();
  const isLocalPrototype = session?.isLocalPrototype ?? true;
  const stationAudioStatus = session?.stationAudioStatus ?? null;
  const submitStationControl = session?.submitStationControl;
  const [mix, setMix] = useState<AudioMix>(() => loadMix(browserStorage(), "display"));
  const [localStatus, setLocalStatus] = useState<DisplayAudioStatus | null>(null);
  const [now, setNow] = useState(() => Date.now());
  const transportRef = useRef<AudioTransport | null>(null);
  const editingRef = useRef(0);

  useEffect(() => {
    if (!isLocalPrototype) {
      void submitStationControl?.("AUDIO_REQUEST_STATUS").catch(() => undefined);
      const clock = setInterval(() => setNow(Date.now()), 1_000);
      return () => clearInterval(clock);
    }
    const transport = createBroadcastTransport(sessionId);
    transportRef.current = transport;
    const unsubscribe = transport.subscribe((message) => {
      if (message.kind !== "status") return;
      setLocalStatus(message);
      // A TV é a dona da mixagem; enquanto alguém arrasta um controle, a tela local manda.
      if (Date.now() - editingRef.current > 1_500) setMix(message.mix);
    });
    transport.send({ kind: "command", id: commandId("status"), type: "request-status" });
    const clock = setInterval(() => setNow(Date.now()), 1_000);
    return () => {
      clearInterval(clock);
      unsubscribe();
      transport.close();
      transportRef.current = null;
    };
  }, [isLocalPrototype, sessionId, submitStationControl]);

  useEffect(() => {
    if (isLocalPrototype || !stationAudioStatus) return;
    if (Date.now() - editingRef.current > 1_500) setMix(stationAudioStatus.mix);
  }, [isLocalPrototype, stationAudioStatus]);

  const send = (body: CommandBody) => {
    if (isLocalPrototype) {
      transportRef.current?.send({ kind: "command", id: commandId("audio"), ...body } as AdminAudioCommand);
      return;
    }
    const mapping: Record<CommandBody["type"], ControlCommandType> = {
      "set-mix": "AUDIO_SET_MIX",
      test: "AUDIO_TEST",
      "stop-all": "AUDIO_STOP_ALL",
      release: "AUDIO_RELEASE",
      "request-status": "AUDIO_REQUEST_STATUS",
    };
    const payload = body.type === "set-mix" ? { mix: body.mix } : body.type === "test" ? { channel: body.channel } : {};
    void submitStationControl?.(mapping[body.type], payload).catch(() => undefined);
  };
  const update = (next: AudioMix) => {
    editingRef.current = Date.now();
    setMix(next);
    send({ type: "set-mix", mix: next });
  };

  const status = isLocalPrototype ? localStatus : stationAudioStatus;
  const stale = !status || now - status.sentAtMs > STATUS_STALE_MS;
  const info = describeTvAudio(status, stale);
  const disabled = locked;

  return (
    <section className="panel audio-admin" aria-labelledby="audio-admin-title">
      <div className="section-heading"><div><p className="eyebrow">Som da TV</p><h2 id="audio-admin-title">Mesa de áudio</h2></div></div>
      <p className={`audio-admin__status audio-admin__status--${info.tone}`} role="status">{info.text}</p>
      {locked && <p className="muted">Com a missão encerrada, a mesa só mostra o estado. Nada mais toca.</p>}

      <label className="audio-admin__row">
        <span>Mestre</span>
        <input type="range" min={0} max={100} step={1} value={Math.round(mix.master * 100)} disabled={disabled} onChange={(event) => update({ ...mix, master: Number(event.target.value) / 100 })} aria-valuetext={`${Math.round(mix.master * 100)}%`} />
        <output>{Math.round(mix.master * 100)}%</output>
        <button className={`button button--small ${mix.muted ? "is-selected" : ""}`} disabled={disabled} onClick={() => update({ ...mix, muted: !mix.muted })} aria-pressed={mix.muted}>{mix.muted ? "Mudo" : "Silenciar"}</button>
      </label>

      {AUDIO_CHANNELS.map((channel: AudioChannel) => (
        <label className="audio-admin__row" key={channel}>
          <span>{CHANNEL_LABELS[channel]}</span>
          <input type="range" min={0} max={100} step={1} value={Math.round(mix[channel] * 100)} disabled={disabled} onChange={(event) => update({ ...mix, [channel]: Number(event.target.value) / 100 })} aria-valuetext={`${Math.round(mix[channel] * 100)}%`} />
          <output>{Math.round(mix[channel] * 100)}%</output>
          <button className="button button--small" disabled={disabled} onClick={() => send({ type: "test", channel })}>Testar</button>
        </label>
      ))}

      <label className="field field--inline audio-admin__phi">
        <span>Fala de Phi</span>
        <select value={mix.phiMode} disabled={disabled} onChange={(event) => update({ ...mix, phiMode: event.target.value as PhiMode })}>
          <option value="normal">Bipes sincronizados</option>
          <option value="reduced">Reduzida: um motivo curto</option>
          <option value="off">Desligada: só texto</option>
        </select>
      </label>

      <div className="control-row">
        <button className="button button--danger" disabled={disabled} onClick={() => send({ type: "stop-all" })}>PARAR TODOS OS SONS</button>
        {status?.halted && <button className="button" disabled={disabled} onClick={() => send({ type: "release" })}>Retomar sons</button>}
      </div>
    </section>
  );
}
