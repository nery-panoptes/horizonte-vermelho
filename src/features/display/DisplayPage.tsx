import { lazy, Suspense, useState } from "react";
import { SECTORS } from "../../app/config";
import { useSession } from "../../app/SessionContext";
import { QrCode } from "../../components/QrCode";
import { ResultsPanel } from "../../components/ResultsPanel";
import { SECTOR_IDS, type SectorId } from "../../domain";
import { PHI_TRANSMISSION } from "../../audio/phiSpeech";
import { prefersReducedMotion, useDisplayAudio } from "../../audio/useDisplayAudio";
import { AudioGate, AudioStatusChip } from "../../components/audio/AudioGate";
import { CaptionStrip } from "../../components/audio/CaptionStrip";
import { PhiTransmission } from "../../components/audio/PhiTransmission";
import { FinaleOverlay } from "./FinaleOverlay";

// O mapa vivo fica num pedaço separado do pacote: terminais e painel não carregam a arte da base.
const LivingMap = lazy(() => import("./map/LivingMap"));

export function DisplayPage() {
  const { state, role, isLocalPrototype, publishStationAudioStatus } = useSession();
  const [selected, setSelected] = useState<SectorId | null>(null);
  const showContact = ["PHI_CONTACT", "VOTING", "HIPATIA"].includes(state.phase);
  const audio = useDisplayAudio(state, selected, !isLocalPrototype && role === "station", publishStationAudioStatus);
  const [reducedMotion] = useState(() => prefersReducedMotion());

  const transmission = showContact ? (
    <PhiTransmission engine={audio.engine} messages={PHI_TRANSMISSION} runKey={state.phase === "PHI_CONTACT" ? audio.phiRunKey : null} active={state.phase === "PHI_CONTACT" && state.clock.status !== "paused"} reduced={reducedMotion} compact={state.phase !== "PHI_CONTACT"} startDelayMs={1200} openCue={false} onFinished={() => audio.pushCaption(`${audio.phiRunKey}:fechamento`, "[Transmissão encerrada]")} />
  ) : null;

  const qrDock = state.phase === "WARMUP" ? (
    <section className="qr-dock panel">
      <div className="section-heading"><div><p className="eyebrow">Apresentação, regras e formação dos setores</p><h2>O Líder de cada setor deve escanear seu código</h2></div><p>O primeiro cadastro confirmado recebe o crachá, controla o terminal e torna-se porta-voz da equipe.</p></div>
      <div className="credential-rules" aria-label="Regras essenciais da oficina">
        <span>01 · Discutam antes de responder</span>
        <span>02 · Um celular por setor</span>
        <span>03 · O Líder fala com o administrador</span>
        <span>04 · Setores diferentes dependem uns dos outros</span>
      </div>
      <div className="qr-grid">
        {SECTOR_IDS.map((sectorId) => {
          const url = `${window.location.origin}/team/${state.id}/${sectorId}`;
          return <article key={sectorId} className={`qr-card sector-border-${sectorId}`}><QrCode value={url} label={SECTORS[sectorId].name} /><strong>{SECTORS[sectorId].name}</strong><small>{url}</small></article>;
        })}
      </div>
    </section>
  ) : undefined;

  const audioLayer = (
    <>
      <CaptionStrip captions={audio.captions} />
      {!audio.gateOpen && <AudioStatusChip snapshot={audio.snapshot} silentByChoice={audio.silentByChoice} onUnlock={audio.unlock} />}
      {audio.gateOpen && <AudioGate onUnlock={audio.unlock} onSkip={audio.continueSilently} />}
    </>
  );

  return (
    <main className="display-screen display-screen--map">
      <Suspense fallback={<p className="map-loading" role="status">Carregando o mapa da Base Horizonte…</p>}>
        <LivingMap state={state} onSectorFocus={setSelected} transmission={transmission} setupPanel={qrDock} />
      </Suspense>
      {state.phase === "RESULTS" && <FinaleOverlay state={state} />}
      {state.phase === "FINISHED" && <div className="display-results"><ResultsPanel state={state} /></div>}
      {audioLayer}
    </main>
  );
}
