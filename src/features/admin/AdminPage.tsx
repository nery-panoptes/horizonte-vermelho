import { useMemo, useState } from "react";
import { PHASE_DURATIONS_MS, PHASE_LABELS, SECTORS } from "../../app/config";
import { currentSectorMission } from "../../app/questions";
import { useSession } from "../../app/SessionContext";
import { Clock } from "../../components/Clock";
import { MissionBrand } from "../../components/MissionBrand";
import { ResourceBar } from "../../components/ResourceBar";
import { SectorCard } from "../../components/SectorCard";
import { activeParticipantCount, missionRound, SECTOR_IDS, type AdminActor, type GameCommand, type Phase, type SectorId } from "../../domain";
import { TeamManagement } from "./TeamManagement";
import { ResourceControls } from "./ResourceControls";
import { AudioAdminPanel } from "../../components/audio/AudioAdminPanel";
import { OpeningControls } from "./OpeningControls";
import { availableTimeControls, isSessionLocked, phaseAdvanceLabel, phaseAdvanceMessage } from "./adminControls";
import { activeNarrativeEvent, responsibleSectorLabel } from "../../app/narrativeEvents";
import { controlCommandFromGameCommand, requiresConfirmation } from "../../remote/controlProtocol";

interface PendingConfirmation {
  title: string;
  body: string;
  confirmLabel: string;
  action: () => void;
}

const nextPhase: Partial<Record<Phase, Phase>> = {
  SETUP: "WARMUP",
  WARMUP: "OPENING",
  PHI_CONTACT: "VOTING",
  PHI_WELCOMED: "STABILIZATION",
  PHI_DENIED: "STABILIZATION",
  STABILIZATION: "INTEGRATION",
  INTEGRATION: "APPRECIATION",
  // Compatibilidade com sessões antigas que já estavam nesta fase quando o
  // roteiro passou a concentrar toda a explicação matemática no início.
  FORMALIZATION: "APPRECIATION",
  APPRECIATION: "RESULTS",
  RESULTS: "FINISHED",
};

export function AdminPage() {
  const { state, dispatch, reset, isLocalPrototype, connectionError } = useSession();
  const admin: AdminActor = { kind: "admin", uid: state.adminUid };
  const [message, setMessage] = useState("");
  const [pauseReason, setPauseReason] = useState("Dúvida dos participantes");
  const [skipReason, setSkipReason] = useState("Dificuldade pedagógica ou falha técnica");
  const [contingencySector, setContingencySector] = useState<SectorId>("life_support");
  const [confirmation, setConfirmation] = useState<PendingConfirmation | null>(null);

  const execute = (command: GameCommand, success?: string) => {
    try {
      dispatch(command);
      // Na mesa remota, a própria mudança de estado confirma a ação. Não cobrimos a tela
      // do celular com uma faixa para cada comando enviado à Estação.
      setMessage(isLocalPrototype ? (success || "Ação registrada.") : "");
    } catch (error) {
      setMessage(error instanceof Error ? error.message : "Não foi possível executar a ação.");
    }
  };

  const confirmationCopy = (command: GameCommand): Omit<PendingConfirmation, "action"> => {
    switch (command.type) {
      case "REMOVE_PARTICIPANT": return { title: "Remover tripulante?", body: "O acesso será encerrado, mas o histórico da pessoa permanecerá no relatório da sessão.", confirmLabel: "Confirmar remoção" };
      case "RESET_SECTOR": return { title: "Reiniciar setor?", body: `O setor ${SECTORS[command.sectorId].name} será liberado para um novo credenciamento. Esta ação ficará registrada.`, confirmLabel: "Reiniciar setor" };
      case "SKIP_MISSION": return { title: "Substituir esta questão?", body: `A questão atual de ${SECTORS[command.sectorId].name} será encerrada sem acerto, erro ou penalidade. A próxima questão será liberada e o motivo ficará registrado.`, confirmLabel: "Substituir questão" };
      case "TRANSFER_LEADER": return { title: "Transferir liderança?", body: "O novo Líder assumirá imediatamente o terminal ativo e passará a representar o setor.", confirmLabel: "Transferir liderança" };
      case "PREPARE_DEVICE_TRANSFER": return { title: "Trocar aparelho do Líder?", body: "O terminal atual será liberado e o novo Líder precisará assumir pelo QR Code do setor.", confirmLabel: "Liberar novo aparelho" };
      case "SKIP_OPENING": return { title: "Pular abertura?", body: "A Missão 1 começará imediatamente. A onda narrativa não será repetida e o pulo ficará no registro de auditoria.", confirmLabel: "Pular abertura" };
      case "RESTART_OPENING": return { title: "Reiniciar abertura?", body: "A sequência audiovisual voltará à primeira cena e o reinício ficará no registro de auditoria.", confirmLabel: "Reiniciar abertura" };
      case "COMPLETE_OPENING": return { title: "Iniciar a Missão 1?", body: "O prólogo será encerrado e o cronômetro do diagnóstico começará imediatamente.", confirmLabel: "Iniciar Missão 1" };
      case "ENTER_PHASE": return { title: "Encerrar a oficina?", body: "A sessão será marcada como finalizada e os resultados ficarão preservados.", confirmLabel: "Finalizar oficina" };
      default: return { title: "Confirmar comando?", body: "Esta ação altera dados ou responsabilidades da sessão e ficará registrada na auditoria.", confirmLabel: "Confirmar comando" };
    }
  };

  const run = (command: GameCommand, success?: string) => {
    const remote = controlCommandFromGameCommand(command);
    if (remote && requiresConfirmation(remote)) {
      setConfirmation({ ...confirmationCopy(command), action: () => execute(command, success) });
      return;
    }
    execute(command, success);
  };

  const requestReset = () => setConfirmation({
    title: "Reiniciar toda a sessão?",
    body: `Todos os credenciamentos e o andamento da sessão ${isLocalPrototype ? "local" : "sincronizada"} serão apagados. Use apenas antes de um novo ensaio ou oficina.`,
    confirmLabel: "Reiniciar sessão",
    action: () => reset(),
  });

  // A avaliação automática do contato é responsabilidade da Estação (SessionContext → dutiesFor);
  // a mesa só exibe o resultado e decide quando revelar.

  const advance = () => {
    const phase = nextPhase[state.phase];
    if (!phase) return;
    if (phase === "OPENING") {
      run({ type: "START_DIRECTED_OPENING", actor: admin, nowMs: Date.now() }, "Prólogo dirigido iniciado na TV e nos terminais.");
      return;
    }
    run({ type: "ENTER_PHASE", actor: admin, phase, durationMs: PHASE_DURATIONS_MS[phase], nowMs: Date.now() }, phaseAdvanceMessage(phase));
  };

  const timeControls = availableTimeControls(state);
  const locked = isSessionLocked(state);
  const storyEvent = activeNarrativeEvent(state);
  const crewCount = activeParticipantCount(state);
  const regularRound = missionRound(state.phase);
  const currentMissions = useMemo(() => Object.fromEntries(SECTOR_IDS.map((sectorId) => [sectorId, currentSectorMission(state, sectorId)])), [state]);
  const contingencyMission = currentMissions[contingencySector];

  const completed = useMemo(() => SECTOR_IDS.filter((sectorId) => state.sectors[sectorId].diagnosticComplete).length, [state.sectors]);

  return (
    <main className="admin-screen">
      <header className="admin-header">
        <MissionBrand variant="emblem" className="admin-header__brand" />
        <div><p className="eyebrow">Controle da oficina · sessão {state.id}</p><h1>{PHASE_LABELS[state.phase]}</h1></div>
        <Clock state={state} compact />
        <a className="button button--quiet" href={`/display/${state.id}`} target="_blank" rel="noreferrer">Abrir TV</a>
      </header>

      {connectionError && <div className="admin-message" role="alert">Falha de sincronização: {connectionError}<button aria-label="Fechar aviso" onClick={() => window.location.reload()}>↻</button></div>}

      {message && <div className="admin-message" role="status">{message}<button aria-label="Fechar aviso" onClick={() => setMessage("")}>×</button></div>}

      <section className="admin-controls panel">
        <div>
          <p className="eyebrow">Controle temporal</p>
          {locked && <p className="session-ended" role="status"><strong>Missão encerrada.</strong> O relógio está parado e o relatório final está preservado. Pausa e acréscimo de tempo não estão mais disponíveis.</p>}
          <div className="control-row">
            {timeControls.pause && <button className="button button--danger" onClick={() => run({ type: "PAUSE_GLOBAL", actor: admin, reason: pauseReason, nowMs: Date.now() }, "Pausa pedagógica ativada em todas as telas.")}>Pausar tudo</button>}
            {timeControls.resume && <button className="button button--primary" onClick={() => run({ type: "RESUME_GLOBAL", actor: admin, nowMs: Date.now() }, "Cronômetros retomados.")}>Retomar</button>}
            {timeControls.resumeWithExtra && <button className="button" onClick={() => run({ type: "RESUME_GLOBAL", actor: admin, addTimeMs: 60_000, nowMs: Date.now() }, "Retomada com um minuto adicional.")}>Retomar +1 min</button>}
            {timeControls.addMinute && <button className="button" onClick={() => run({ type: "ADJUST_TIME", actor: admin, deltaMs: 60_000, reason: "Ajuste pedagógico", nowMs: Date.now() }, "Um minuto acrescentado.")}>Adicionar 1 min</button>}
          </div>
          {!locked && <label className="field field--inline"><span>Motivo da pausa</span><input value={pauseReason} onChange={(event) => setPauseReason(event.target.value)} /></label>}
        </div>
        <div>
          <p className="eyebrow">Progressão narrativa</p>
          <div className="control-row">
            {nextPhase[state.phase] && <button className="button button--primary" disabled={Boolean(storyEvent) || (nextPhase[state.phase] === "OPENING" && crewCount === 0)} onClick={advance}>{phaseAdvanceLabel(nextPhase[state.phase]!)}</button>}
            {state.phase === "WARMUP" && crewCount === 0 && <p className="muted"><strong>Prólogo bloqueado:</strong> Credencie ao menos um astronauta para que a tripulação apareça no mapa.</p>}
            {storyEvent && <p className="muted"><strong>Progressão bloqueada:</strong> {responsibleSectorLabel(storyEvent)} precisa concluir “{storyEvent.title}”.</p>}
            {state.phase === "PHI_CONTACT" && !storyEvent && <p className="session-ended" role="status"><strong>Tradução liberada.</strong> Peça ao Líder de Comunicação e Navegação para ler a mensagem de Phi em voz alta. Quando a leitura terminar, inicie a votação dos setores.</p>}
            {state.phase === "OPENING" && <p className="muted">Prólogo dirigido: cada acontecimento permanece na TV até você avançar pelo controle logo abaixo.</p>}
            {(state.phase === "DIAGNOSTIC" || state.phase === "CONTACT_ARMED") && <button className="button button--warning" disabled={state.phase === "CONTACT_ARMED" && Boolean(storyEvent)} onClick={() => state.phase === "DIAGNOSTIC"
              ? run({ type: "ARM_CONTACT", actor: admin, nowMs: Date.now() }, "Contato forçado no radar; Comunicação deve adquirir o sinal.")
              : run({ type: "TRIGGER_CONTACT", actor: admin, nowMs: Date.now() }, "Transmissão da Épsilon-21 iniciada; relógios permanecem congelados.")}>{state.phase === "DIAGNOSTIC" ? "Forçar detecção no radar" : "Abrir transmissão de Phi"}</button>}
            {state.phase === "VOTING" && <button className="button button--warning" onClick={() => run({ type: "RESOLVE_VOTE", actor: admin, nowMs: Date.now() }, "Votação encerrada e resultado aplicado.")}>Encerrar votação</button>}
            {state.phase === "HIPATIA" && <><button className="button button--primary" onClick={() => run({ type: "COMPLETE_HIPATIA", actor: admin, solved: true, nowMs: Date.now() }, "Hipátia concluído; segunda votação liberada.")}>Hipátia concluído</button><button className="button button--danger" onClick={() => run({ type: "COMPLETE_HIPATIA", actor: admin, solved: false, nowMs: Date.now() }, "Protocolo não concluído; entrada negada.")}>Tempo esgotado</button></>}
          </div>
        </div>
      </section>

      {state.phase === "OPENING" && <OpeningControls state={state} admin={admin} run={run} confirm={() => true} />}

      <section className="admin-layout">
        <div className="admin-main">
          <details className="panel admin-disclosure">
            <summary className="admin-disclosure__summary">
              <span><span className="eyebrow">Equipes e liderança</span><strong>Setores da base</strong></span>
              <span>{Object.values(state.participants).filter((participant) => participant.active).length} ativos</span>
            </summary>
            <div className="admin-disclosure__body">
              <div className="admin-sector-grid">{SECTOR_IDS.map((sectorId) => <SectorCard key={sectorId} state={state} sectorId={sectorId} />)}</div>
              <TeamManagement state={state} run={run} locked={locked} />
            </div>
          </details>


          {state.phase === "SETUP" && (
            <section className="panel training-guide">
              <div className="section-heading"><div><p className="eyebrow">Primeira etapa · 18 minutos</p><h2>Aula introdutória de sequências, PA e PG</h2></div><strong>Antes do credenciamento</strong></div>
              <ol>
                <li><strong>0–3 min:</strong> Apresente a sequência de Fibonacci como exemplo histórico de regra que não é PA nem PG.</li>
                <li><strong>3–7 min:</strong> Defina sequência como lista ordenada e peça uma regra para <code>2, 5, 8, 11</code>.</li>
                <li><strong>7–12 min:</strong> Explique PA por diferenças constantes e construa <code>aₙ = a₁ + (n − 1)r</code>.</li>
                <li><strong>12–16 min:</strong> Explique PG por quocientes constantes e construa <code>aₙ = a₁ · q⁽ⁿ⁻¹⁾</code>.</li>
                <li><strong>16–18 min:</strong> Aplique o diagnóstico da TV. Gabarito: A = PA, r=4, próximo 23; B = PG, q=3, próximo 135; C = outra, diferenças 2, 3 e 4.</li>
              </ol>
              <p className="muted">Toda a explicação e formalização matemática acontece nesta etapa. Só avance quando a turma conseguir explicar, com palavras próprias, a diferença entre “somar sempre a mesma quantidade” e “multiplicar sempre pelo mesmo fator”. Depois da missão, o roteiro segue diretamente para apreciação e resultados, sem uma segunda aula.</p>
            </section>
          )}

          {state.phase === "WARMUP" && (
            <section className="panel training-guide">
              <div className="section-heading"><div><p className="eyebrow">Segunda etapa · sem cronômetro</p><h2>Apresentação, regras e credenciamento</h2></div><strong>Missão ainda não iniciada</strong></div>
              <ol>
                <li>Apresente a oficina como uma simulação cooperativa de emergência na Base Horizonte, em Marte.</li>
                <li>Explique que os quatro setores têm responsabilidades diferentes e dependem uns dos outros.</li>
                <li>Combine as regras: discutir em equipe, registrar somente uma resposta por terminal e respeitar o tempo de cada setor.</li>
                <li>Defina o Líder como responsável pelo celular, porta-voz do setor e interlocutor do administrador.</li>
                <li>Divida as equipes, peça que cada Líder leia o QR Code e confira nomes, quantidade de participantes e setor.</li>
              </ol>
              <p className="muted">Só inicie a abertura quando os quatro terminais estiverem conectados, os Líderes identificados e todos souberem que dúvidas coletivas devem ser encaminhadas pelo porta-voz.</p>
            </section>
          )}

          {regularRound && (
            <section className="panel question-contingency">
              <div className="section-heading"><div><p className="eyebrow">Contingência pedagógica e técnica</p><h2>Substituir uma questão travada</h2></div><strong>Sem penalidade</strong></div>
              <p className="muted">Escolha o setor que está travado. A substituição libera a próxima questão sem erro, penalidade ou alteração dos recursos.</p>
              {storyEvent && <p className="session-ended" role="status"><strong>Contingência temporariamente bloqueada.</strong> Conclua primeiro o evento narrativo “{storyEvent.title}”; eventos narrativos não podem ser pulados por este controle.</p>}
              <label className="field"><span>Setor com problema</span><select value={contingencySector} onChange={(event) => setContingencySector(event.target.value as SectorId)}>{SECTOR_IDS.map((sectorId) => <option key={sectorId} value={sectorId}>{SECTORS[sectorId].name}</option>)}</select></label>
              <article className="question-contingency__card question-contingency__card--active">
                <div><span className="eyebrow">{SECTORS[contingencySector].name}</span><strong>{contingencyMission ? `Questão ${contingencyMission.slot + 1} de ${contingencyMission.total}` : "Rodada encerrada"}</strong></div>
                <p>{contingencyMission?.question.prompt ?? "Nenhuma questão regular pendente neste setor."}</p>
              </article>
              <label className="field"><span>Motivo que ficará na auditoria</span><input maxLength={200} value={skipReason} onChange={(event) => setSkipReason(event.target.value)} /></label>
              <button className="button button--warning button--block" disabled={Boolean(storyEvent) || !contingencyMission || !skipReason.trim()} onClick={() => contingencyMission && run({ type: "SKIP_MISSION", actor: admin, sectorId: contingencySector, missionId: contingencyMission.question.id, reason: skipReason, nowMs: Date.now() }, `Questão de ${SECTORS[contingencySector].name} substituída sem penalidade.`)}>Substituir questão de {SECTORS[contingencySector].shortName}</button>
            </section>
          )}

          {(state.phase === "DIAGNOSTIC" || state.phase === "CONTACT_ARMED") && (
            <section className="panel">
              <div className="section-heading"><div><p className="eyebrow">Critério do evento surpresa</p><h2>Diagnóstico e radar</h2></div><strong>{completed}/4 diagnósticos</strong></div>
              <div className="check-grid">
                {SECTOR_IDS.map((sectorId) => <button className={state.sectors[sectorId].diagnosticComplete ? "check-card check-card--done" : "check-card"} disabled={state.sectors[sectorId].diagnosticComplete} key={sectorId} onClick={() => run({ type: "MARK_DIAGNOSTIC_COMPLETE", actor: admin, sectorId, nowMs: Date.now() })}><span>{state.sectors[sectorId].diagnosticComplete ? "✓" : "○"}</span>{SECTORS[sectorId].shortName}</button>)}
                <button className={state.sectors.communications.radarRestored ? "check-card check-card--done" : "check-card"} onClick={() => run({ type: "SET_RADAR_RESTORED", actor: admin, restored: !state.sectors.communications.radarRestored, nowMs: Date.now() })}><span>{state.sectors.communications.radarRestored ? "✓" : "○"}</span>Radar restaurado</button>
              </div>
              <p className="muted">Gatilho automático: quando os quatro setores encerram suas tarefas iniciais, a TV confirma a conclusão coletiva, congela o relógio e inicia a detecção de Phi após 10 segundos. Use as marcações acima ou “Forçar detecção no radar” apenas como contingência técnica.</p>
            </section>
          )}
        </div>

        <aside className="admin-sidebar">
          <section className="panel resource-stack"><p className="eyebrow">Recursos</p><ResourceBar label="Oxigênio" value={state.resources.oxygen} /><ResourceBar label="Energia" value={state.resources.energy} /><ResourceBar label="Biohabitat" value={state.resources.biohabitat} /><ResourceBar label="Integridade" value={state.resources.hull} /><ResourceBar label="Contaminação" value={state.resources.contamination} inverse /><ResourceBar label="Escudo" value={state.resources.shield} /></section>
          <details className="panel admin-disclosure admin-disclosure--tool">
            <summary className="admin-disclosure__summary"><span><span className="eyebrow">Ferramenta avançada</span><strong>Ajustar recursos</strong></span></summary>
            <div className="admin-disclosure__body admin-disclosure__body--flush"><ResourceControls state={state} run={run} locked={locked} /></div>
          </details>
          <details className="panel admin-disclosure admin-disclosure--tool">
            <summary className="admin-disclosure__summary"><span><span className="eyebrow">Ferramenta avançada</span><strong>Som da TV</strong></span></summary>
            <div className="admin-disclosure__body admin-disclosure__body--flush"><AudioAdminPanel sessionId={state.id} locked={locked} /></div>
          </details>
          <details className="panel admin-disclosure admin-disclosure--tool">
            <summary className="admin-disclosure__summary"><span><span className="eyebrow">Registro técnico</span><strong>Auditoria</strong></span><span>{Math.min(10, state.events.length)} recentes</span></summary>
            <div className="admin-disclosure__body admin-disclosure__body--flush"><section className="event-feed event-feed--admin">{state.events.slice(-10).reverse().map((event) => <div key={event.id}><span>{new Date(event.atMs).toLocaleTimeString("pt-BR", { hour: "2-digit", minute: "2-digit", second: "2-digit" })}</span><strong>{event.type.replaceAll("_", " ")}</strong></div>)}</section></div>
          </details>
          <details className="panel admin-disclosure admin-disclosure--danger">
            <summary className="admin-disclosure__summary"><span><span className="eyebrow">Uso excepcional</span><strong>Reiniciar toda a sessão</strong></span></summary>
            <div className="admin-disclosure__body"><p className="muted">Apaga credenciamentos e andamento da {isLocalPrototype ? "sessão local" : "sessão sincronizada"}. Use somente antes de começar um novo ensaio.</p><button className="button button--danger button--block" onClick={requestReset}>Reiniciar sessão</button></div>
          </details>
        </aside>
      </section>
      {confirmation && (
        <div className="admin-confirmation" role="presentation" onMouseDown={(event) => { if (event.target === event.currentTarget) setConfirmation(null); }}>
          <section className="admin-confirmation__console" role="alertdialog" aria-modal="true" aria-labelledby="confirmacao-titulo" aria-describedby="confirmacao-texto">
            <p className="eyebrow">Trava de segurança · comando administrativo</p>
            <h2 id="confirmacao-titulo">{confirmation.title}</h2>
            <p id="confirmacao-texto">{confirmation.body}</p>
            <div className="admin-confirmation__actions">
              <button className="button" autoFocus onClick={() => setConfirmation(null)}>Cancelar</button>
              <button className="button button--danger" onClick={() => { const action = confirmation.action; setConfirmation(null); action(); }}>{confirmation.confirmLabel}</button>
            </div>
          </section>
        </div>
      )}
    </main>
  );
}
