import type { EngineSnapshot } from "../../audio/types";
import { MissionBrand } from "../MissionBrand";

/** Portão da TV: o áudio só começa com um gesto explícito. O jogo funciona sem ele. */
export function AudioGate({ onUnlock, onSkip }: { onUnlock: () => void; onSkip: () => void }) {
  const boot = [
    ["01", "Barramento da base", "Pronto"],
    ["02", "Matriz de legendas", "Pronto"],
    ["03", "Banco de sinais", "Pronto"],
    ["04", "Saída principal", "Aguardando gesto"],
    ["05", "Tela de operação", "Aguardando gesto"],
    ["06", "Enlace dos terminais", "Pronto"],
  ];
  return (
    <div className="audio-gate" role="dialog" aria-modal="true" aria-labelledby="audio-gate-title">
      <div className="audio-gate__console">
        <header className="audio-gate__header">
          <MissionBrand variant="emblem" className="audio-gate__brand" />
          <div><p className="eyebrow">Base Horizonte · rotina de partida</p><h2 id="audio-gate-title">Sistema audiovisual da Estação</h2></div>
          <span className="audio-gate__plate">HV–AV/04</span>
        </header>
        <div className="audio-gate__body">
          <ol className="audio-gate__boot" aria-label="Verificação dos subsistemas">
            {boot.map(([number, label, status]) => <li key={number} data-wait={status.startsWith("Aguardando")}><span>{number}</span><strong>{label}</strong><em>{status}</em></li>)}
          </ol>
          <section className="audio-gate__operation">
            <p className="audio-gate__notice"><strong>Ação local necessária.</strong> O navegador exige um clique no Mac para liberar som e tela cheia. Depois disso, o Controle funcionará pelo celular.</p>
            <button className="button button--primary button--block audio-gate__unlock" onClick={onUnlock} autoFocus>
              Ativar áudio e entrar em tela cheia
            </button>
            <button className="button button--quiet button--block" onClick={onSkip}>Continuar somente com legendas</button>
          </section>
        </div>
        <footer className="audio-gate__footer"><span>Saída: TV da sala</span><span>Terminais dos Líderes: Mudos</span><span>Legendas: Ativas</span></footer>
      </div>
    </div>
  );
}

const STATUS_TEXT: Record<string, string> = {
  locked: "Áudio bloqueado",
  loading: "Carregando sons…",
  suspended: "Áudio suspenso pelo navegador",
  unsupported: "Navegador sem suporte a áudio",
};

/** Indicador discreto quando o áudio não está tocando. Clicar tenta liberar de novo. */
export function AudioStatusChip({ snapshot, silentByChoice, onUnlock }: { snapshot: EngineSnapshot | null; silentByChoice: boolean; onUnlock: () => void }) {
  const status = snapshot?.status ?? "locked";
  if (status === "running" && !snapshot?.halted) return null;
  const text = snapshot?.halted ? "Sons parados pelo administrador" : silentByChoice && status === "locked" ? "Sem áudio (escolha da TV)" : STATUS_TEXT[status];
  const actionable = !snapshot?.halted && (status === "locked" || status === "suspended");
  return (
    <div className={`audio-chip audio-chip--${snapshot?.halted ? "halted" : status}`} role="status">
      <span aria-hidden="true">{status === "unsupported" ? "⊘" : "♪"}</span>
      <span>{text}</span>
      {actionable && <button className="button button--small" onClick={onUnlock}>Ativar áudio</button>}
    </div>
  );
}
