import { SECTORS } from "../../app/config";
import { MissionBrand } from "../../components/MissionBrand";
import { SECTOR_IDS } from "../../domain";

export function LauncherPage() {
  const sessionId = "demo";
  const remote = import.meta.env.VITE_DATA_MODE === "firebase";
  return (
    <main className="launcher">
      <section className="launcher__hero panel">
        <MissionBrand className="launcher__brand" />
        <p className="eyebrow">{remote ? "Operação sincronizada" : "Protótipo funcional local"}</p>
        <h1>Horizonte Vermelho</h1>
        <p className="lede">Protocolo de Sobrevivência — oficina interativa de sequências, progressão aritmética e progressão geométrica.</p>
        <div className="launcher__actions">
          {remote ? <a className="button button--primary" href={`/station/${sessionId}`}>Abrir Estação no Mac</a> : <a className="button button--primary" href={`/admin/${sessionId}`}>Abrir painel administrativo</a>}
          {!remote && <a className="button" href={`/display/${sessionId}`}>Abrir tela da TV</a>}
        </div>
      </section>
      <section className="panel">
        <div className="section-heading"><div><p className="eyebrow">Teste dos terminais</p><h2>Acessos dos setores</h2></div></div>
        <div className="launcher__sectors">
          {SECTOR_IDS.map((sectorId) => (
            <a className="launcher__sector" href={`/team/${sessionId}/${sectorId}`} key={sectorId}>
              <span className={`sector-symbol sector-${sectorId}`}>{SECTORS[sectorId].symbol}</span>
              <strong>{SECTORS[sectorId].name}</strong>
              <span>{SECTORS[sectorId].role}</span>
            </a>
          ))}
        </div>
      </section>
      <p className="prototype-note">{remote ? "Sincronização ativa pelo Firebase. Abra a Estação no Mac; o Controle administrativo será liberado exclusivamente pelo QR de pareamento." : "Sincronização atual: armazenamento local entre abas deste navegador. Para celulares reais, gere o build com VITE_DATA_MODE=firebase."}</p>
    </main>
  );
}
