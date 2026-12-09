import { useEffect, useState } from "react";
import { pairingUrl } from "../../remote/pairing";
import { useSession } from "../../app/SessionContext";
import { QrCode } from "../../components/QrCode";
import { MissionBrand } from "../../components/MissionBrand";
import { DisplayPage } from "../display/DisplayPage";

export function StationRecoveryActions({ confirming, busy, onRequest, onCancel, onConfirm }: {
  confirming: boolean;
  busy: boolean;
  onRequest: () => void;
  onCancel: () => void;
  onConfirm: () => void;
}) {
  return (
    <section className="station-recovery" aria-labelledby="station-recovery-title">
      <p className="eyebrow">Recuperação administrativa</p>
      <h3 id="station-recovery-title">Perdeu o acesso no celular?</h3>
      {!confirming ? (
        <>
          <p>Use esta opção se o navegador foi fechado, o modo Privado apagou o vínculo ou o aparelho do administrador mudou.</p>
          <button className="button button--primary" disabled={busy} onClick={onRequest}>Recuperar acesso do Controle</button>
        </>
      ) : (
        <div className="station-recovery__confirm" role="alert">
          <p><strong>A sessão será preservada.</strong> Somente o celular administrativo anterior será desconectado. Em seguida, um QR novo aparecerá neste Mac.</p>
          <div className="control-row">
            <button className="button" disabled={busy} onClick={onCancel}>Cancelar</button>
            <button className="button button--danger" disabled={busy} onClick={onConfirm}>{busy ? "Gerando novo QR…" : "Desconectar antigo e gerar QR"}</button>
          </div>
        </div>
      )}
    </section>
  );
}

export function StationPage() {
  const { state, stationPairing, openControlPairing, confirmControlPairing, refuseControlPairing, revokeControl, connectionError, stationEmergency } = useSession();
  const [message, setMessage] = useState("");
  const [emergencyOpen, setEmergencyOpen] = useState(false);
  const [emergencyBusy, setEmergencyBusy] = useState(false);
  const [recoveryConfirm, setRecoveryConfirm] = useState(false);
  const act = async (operation: () => Promise<void>, success: string) => {
    try {
      await operation();
      setMessage(success);
    } catch (error) {
      setMessage(error instanceof Error ? error.message : "Não foi possível concluir a operação.");
    }
  };
  const paired = stationPairing?.kind === "paired";
  const open = stationPairing?.kind === "open";
  const url = open ? pairingUrl(window.location.origin, state.id, stationPairing.code) : "";

  useEffect(() => {
    const key = (event: KeyboardEvent) => {
      if (event.ctrlKey && event.shiftKey && event.key.toLowerCase() === "e") {
        event.preventDefault();
        setEmergencyOpen((value) => !value);
      }
    };
    window.addEventListener("keydown", key);
    return () => window.removeEventListener("keydown", key);
  }, []);

  const emergency = async (action: "pause" | "resume" | "mute" | "release", success: string) => {
    setEmergencyBusy(true);
    await act(() => stationEmergency(action), success);
    setEmergencyBusy(false);
  };

  const recoverControl = async () => {
    setEmergencyBusy(true);
    try {
      await revokeControl();
      await openControlPairing();
      setMessage("Controle anterior desconectado. Leia o novo QR exibido neste Mac.");
      setRecoveryConfirm(false);
      setEmergencyOpen(false);
    } catch (error) {
      setMessage(error instanceof Error ? error.message : "Não foi possível recuperar o Controle.");
    } finally {
      setEmergencyBusy(false);
    }
  };

  return (
    <>
      <DisplayPage />
      {!paired && (
        <aside className="station-pairing" role="dialog" aria-modal="true" aria-labelledby="station-pairing-title">
          <div className="station-pairing__plate">
            <MissionBrand className="pairing__brand" />
            <p className="eyebrow">Estação Horizonte · enlace administrativo</p>
            <h1 id="station-pairing-title">Parear o Controle da oficina</h1>
            <p>Este procedimento acontece somente no Mac. Depois da confirmação, a TV volta a mostrar exclusivamente a Base Horizonte.</p>
            {connectionError && <p className="station-pairing__alert" role="alert">{connectionError}</p>}
            {message && <p className="station-pairing__message" role="status">{message}</p>}

            {(stationPairing?.kind === "closed" || stationPairing?.kind === "expired" || !stationPairing) && (
              <button className="button button--primary" onClick={() => void act(openControlPairing, "Código aberto por dois minutos.")}>Gerar QR do Controle</button>
            )}

            {open && (
              <div className="station-pairing__open">
                <QrCode value={url} label="Controle administrativo" />
                <div>
                  <span className="station-pairing__code" aria-label={`Código ${stationPairing.code}`}>{stationPairing.code}</span>
                  <p>Leia o QR com o celular que será usado pelo administrador.</p>
                  {stationPairing.request ? (
                    <div className="station-pairing__request">
                      <p>Confira os mesmos três dígitos no celular:</p>
                      <strong>{stationPairing.request.digits}</strong>
                      <div className="control-row">
                        <button className="button button--primary" onClick={() => void act(confirmControlPairing, "Controle confirmado.")}>Confirmar aparelho</button>
                        <button className="button button--danger" onClick={() => void act(refuseControlPairing, "Solicitação recusada.")}>Recusar</button>
                      </div>
                    </div>
                  ) : <p className="muted">Aguardando o celular solicitar o pareamento…</p>}
                </div>
              </div>
            )}
          </div>
        </aside>
      )}
      {paired && state.phase === "SETUP" && (
        <div className="station-ready" role="status">
          <span><b>ESTAÇÃO PRONTA</b> · Controle pareado · Sessão {state.id}</span>
          <button className="button button--small" onClick={() => void act(revokeControl, "Controle revogado.")}>Revogar Controle</button>
        </div>
      )}
      {paired && (
        <>
          <button className="station-emergency-toggle" aria-label="Abrir painel da Estação e recuperar o Controle" aria-expanded={emergencyOpen} onClick={() => setEmergencyOpen((value) => !value)}><span aria-hidden="true">◆</span> Controle</button>
          {emergencyOpen && (
            <aside className="station-emergency panel" aria-label="Painel local de emergência">
              <div className="section-heading"><div><p className="eyebrow">Somente no Mac</p><h2>Painel da Estação</h2></div><button className="button button--small" onClick={() => { setEmergencyOpen(false); setRecoveryConfirm(false); }}>Fechar</button></div>
              <p className={connectionError ? "station-emergency__offline" : "station-emergency__online"}>{connectionError ? "Enlace com falha" : "Estação conectada"} · {paired ? "Controle pareado" : "Sem Controle"}</p>
              <StationRecoveryActions
                confirming={recoveryConfirm}
                busy={emergencyBusy}
                onRequest={() => setRecoveryConfirm(true)}
                onCancel={() => setRecoveryConfirm(false)}
                onConfirm={() => void recoverControl()}
              />
              <p className="eyebrow">Comandos locais de emergência</p>
              <div className="station-emergency__actions">
                <button className="button button--danger" disabled={emergencyBusy || state.clock.status === "paused"} onClick={() => void emergency("pause", "Tempo pausado localmente.")}>Pausar tudo</button>
                <button className="button" disabled={emergencyBusy || state.clock.status !== "paused"} onClick={() => void emergency("resume", "Tempo retomado localmente.")}>Retomar tempo</button>
                <button className="button button--danger" disabled={emergencyBusy} onClick={() => void emergency("mute", "Todos os sons foram interrompidos.")}>Silenciar áudio</button>
                <button className="button" disabled={emergencyBusy} onClick={() => void emergency("release", "Áudio liberado novamente.")}>Liberar áudio</button>
              </div>
              {message && <p role="status">{message}</p>}
              <small>Atalho: Ctrl + Shift + E.</small>
            </aside>
          )}
        </>
      )}
    </>
  );
}
