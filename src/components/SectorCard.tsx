import { sectorProgress, type SectorId, type SessionState } from "../domain";
import { SECTORS } from "../app/config";

/** Texto do progresso; fora das rodadas de missão não mostra um 0% enganoso. */
export function progressText(state: SessionState, sectorId: SectorId): string {
  const progress = sectorProgress(state, sectorId);
  if (!progress) return "Sem missão nominal nesta fase";
  return `Progresso ${progress.percent}% (${progress.resolved} de ${progress.total}${progress.skipped ? `; ${progress.skipped} substituída${progress.skipped === 1 ? "" : "s"}` : ""})`;
}

export function SectorCard({ state, sectorId, selected = false, onClick }: { state: SessionState; sectorId: SectorId; selected?: boolean; onClick?: () => void }) {
  const sector = state.sectors[sectorId];
  const leader = sector.leaderParticipantId ? state.participants[sector.leaderParticipantId] : null;
  const content = (
    <>
      <div className="sector-card__header">
        <span className={`sector-symbol sector-${sectorId}`} aria-hidden="true">{SECTORS[sectorId].symbol}</span>
        <div><span className="eyebrow">Setor</span><h3>{SECTORS[sectorId].name}</h3></div>
        <span className={`connection ${sector.connected ? "connection--online" : ""}`}>{sector.connected ? "Conectado" : "Aguardando"}</span>
      </div>
      <div className="sector-card__integrity">
        <span>Integridade</span><strong>{sector.integrity}%</strong>
        <div><span style={{ width: `${sector.integrity}%` }} /></div>
      </div>
      <p>{leader ? `Líder: ${leader.name}` : "Líder ainda não identificado"}</p>
      <p className="muted">{sector.participantIds.length} tripulante(s) · {progressText(state, sectorId)}</p>
    </>
  );
  return onClick ? <button className={`sector-card ${selected ? "sector-card--selected" : ""}`} onClick={onClick}>{content}</button> : <article className={`sector-card ${selected ? "sector-card--selected" : ""}`}>{content}</article>;
}
