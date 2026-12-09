import { SECTORS } from "../app/config";
import { buildMissionReport, SECTOR_IDS, type SessionState } from "../domain";
import { formatDuration } from "./Clock";

function sectorName(sectorId: keyof typeof SECTORS | null): string {
  return sectorId ? SECTORS[sectorId].name : "Sem dados suficientes";
}

export function ResultsPanel({ state }: { state: SessionState }) {
  const report = buildMissionReport(state);
  return (
    <section className="results-panel panel">
      <div className="results-hero">
        <p className="eyebrow">Relatório automático da missão</p>
        <h2>{report.finalState === "STABLE" ? "A Base Horizonte continua operacional" : "Sinal perdido com a Base Horizonte Vermelho"}</h2>
        <p>{report.decision === "WELCOME" ? "Phi foi acolhido sob quarentena." : report.decision === "DENY" ? "A entrada de Phi foi negada." : "A decisão sobre Phi não foi registrada."}</p>
      </div>
      <div className="result-awards">
        <article><span>🔥</span><p className="eyebrow">Mais perto de matar todo mundo</p><strong>{sectorName(report.closestToDisaster)}</strong></article>
        <article><span>◎</span><p className="eyebrow">Precisão matemática</p><strong>{sectorName(report.highestAccuracy)}</strong></article>
        <article><span>⚙</span><p className="eyebrow">Maior integridade final</p><strong>{sectorName(report.mostActive)}</strong></article>
      </div>
      <div className="result-summary">
        <div><strong>{report.totalCorrect}</strong><span>Missões concluídas</span></div>
        <div><strong>{report.totalWrong}</strong><span>Tentativas incorretas</span></div>
        <div><strong>{formatDuration(report.totalTimeLostMs)}</strong><span>Tempo sacrificado</span></div>
        <div><strong>{report.pauseCount}</strong><span>Pausas pedagógicas</span></div>
      </div>
      <div className="result-table" role="table" aria-label="Desempenho dos setores">
        {SECTOR_IDS.map((sectorId) => {
          const sector = report.sectors[sectorId];
          return <div role="row" key={sectorId}><span role="cell">{SECTORS[sectorId].name}</span><span role="cell">{sector.completedMissions}/{sector.assignedMissions} Missões concluídas</span><span role="cell">{sector.answers} Tentativas · {sector.accuracy}% de precisão</span><span role="cell">{sector.integrity}% de integridade</span></div>;
        })}
      </div>
    </section>
  );
}
