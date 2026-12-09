import { useEffect, useMemo, useRef, useState, type FormEvent, type ReactNode } from "react";
import { PHASE_LABELS, SECTORS } from "../../app/config";
import { useSession } from "../../app/SessionContext";
import { currentSectorMission, evaluateAnswer, questionByMissionId, type Question } from "../../app/questions";
import { activeNarrativeEvent, eventCompleted, eventResponder, narrativeEventQuestion, responsibleSectorLabel } from "../../app/narrativeEvents";
import { OPENING_SCENES, openingScene, openingScenePhone } from "../../app/opening";
import { PHI_TRANSMISSION } from "../../audio/phiSpeech";
import { Clock } from "../../components/Clock";
import { choiceMathLabel, MathText } from "../../components/MathText";
import { MissionCountdown } from "../../components/MissionCountdown";
import { useTeamAudio } from "../../audio/useTeamAudio";
import { completedDiagnostics, hasCompletedRound, MAX_REGISTERED_PARTICIPANTS_PER_SECTOR, openingElapsedMs, missionRound, remainingSectorCapacity, sectorProgress, SECTOR_IDS, type AuditEvent, type ResourceKey, type SectorId, type SessionState, type TeamActor } from "../../domain";
import { crewSummary, missionAttempts, RESOURCE_LABELS, responseEffect, sectorCrew, signed, type CrewMember, type ResponseEffect } from "./terminal/crew";
import { CrtPortrait, Lamp, TerminalKeys, TerminalShell, useHighContrast, useOnline, type TerminalKey } from "./terminal/TerminalShell";
import { EnergyPhiTerminal, PhiIntegrationNotice, PhiModuleInstruments, PhiWaitBlock } from "./terminal/EnergyPhiTerminal";
import { phiIntegrationEvent, phiTechStep } from "./terminal/phiTech";
import { isCompleteIntegerDraft, NumericAnswerInput } from "./terminal/NumericAnswerInput";
import "./terminal/terminal.css";

const missionPhases = ["DIAGNOSTIC", "CONTACT_ARMED", "STABILIZATION", "INTEGRATION"];

/** Nome legível dos tópicos do banco, só para exibição. */
const TOPIC_LABELS: Record<string, string> = {
  sequence_ambiguity: "Ambiguidade de sequência", classification: "Classificação de sequência", classification_other: "Classificação · outros padrões",
  pa_next: "PA · próximo termo", pg_next: "PG · próximo termo", pa_missing: "PA · termo ausente", pg_missing: "PG · termo ausente",
  pa_negative: "PA decrescente", pg_fraction: "PG de razão fracionária", verbal_rule: "Regra descrita em palavras",
  compare_growth: "Comparação de crescimento", recurrence: "Recorrência", error_analysis: "Análise de erro",
  pa_ratio: "PA · razão", pg_ratio: "PG · razão", pa_nth: "PA · termo geral", pg_nth: "PG · termo geral",
  pa_formula: "PA · fórmula", pg_formula: "PG · fórmula", pa_threshold: "PA · limite", pg_threshold: "PG · limite",
  branch_classification: "Classificação", branch_ratio: "Razão", branch_formula: "Fórmula", branch_nth: "Termo geral",
  shared_viability: "Viabilidade conjunta", final_classification: "Classificação final", final_next: "Próximo termo",
  formula_match: "Correspondência de fórmulas", ethical_interpretation: "Interpretação ética", exit_ticket: "Ficha de saída",
};

type PageId = "missao" | "setor" | "equipe" | "sinal";
const PANEL_ID = "terminal-pagina";

export function TeamPage({ sectorId }: { sectorId: SectorId }) {
  const { state, dispatch, deviceId } = useSession();
  const [message, setMessage] = useState("");
  const [highContrast, toggleContrast] = useHighContrast();

  if (!SECTOR_IDS.includes(sectorId)) return <main className="mobile-shell"><section className="panel"><h1>Setor inválido</h1><p>Solicite ao administrador um novo QR Code.</p></section></main>;

  const sector = state.sectors[sectorId];
  const ownsTerminal = sector.leaderDeviceId === deviceId;
  const actor: TeamActor = { kind: "team", sectorId, deviceId };

  const registerTeam = (names: string[]) => {
    try {
      const clean = names.map((name) => name.trim()).filter(Boolean);
      if (clean.length === 0) throw new Error("Informe pelo menos o nome do líder.");
      const leaderId = crypto.randomUUID();
      dispatch({ type: "REGISTER_LEADER", actor, participantId: leaderId, name: clean[0], nowMs: Date.now() });
      clean.slice(1).forEach((name) => dispatch({ type: "ADD_PARTICIPANT", actor, participantId: crypto.randomUUID(), name, nowMs: Date.now() }));
      setMessage("Equipe confirmada. Crachá de liderança emitido.");
    } catch (error) {
      setMessage(error instanceof Error ? error.message : "Não foi possível cadastrar a equipe.");
    }
  };

  const bootFoot = <BootFoot highContrast={highContrast} onToggleContrast={toggleContrast} sessionId={state.id} />;

  if (!sector.leaderParticipantId && state.phase === "SETUP") {
    return <TerminalShell sectorId={sectorId} state={state} highContrast={highContrast} foot={bootFoot}><WaitBlock kicker="Aula introdutória em andamento" title="Credenciamento ainda não aberto" glyph="wait">Acompanhe na tela principal a introdução sobre sequências, PA e PG. Os códigos dos setores serão liberados depois da aula.</WaitBlock></TerminalShell>;
  }
  if (!sector.leaderParticipantId) {
    return <TerminalShell sectorId={sectorId} state={state} highContrast={highContrast} foot={bootFoot}><RegistrationScreen sectorId={sectorId} state={state} onSubmit={registerTeam} message={message} /></TerminalShell>;
  }
  if (sector.leaderDeviceId === null) {
    const pendingLeader = state.participants[sector.leaderParticipantId];
    return <TerminalShell sectorId={sectorId} state={state} highContrast={highContrast} foot={bootFoot}><TransferClaimScreen sectorId={sectorId} participantName={pendingLeader?.name || "novo Líder"} onClaim={() => {
      try {
        dispatch({ type: "CLAIM_LEADER_DEVICE", actor, participantId: sector.leaderParticipantId!, nowMs: Date.now() });
        setMessage("Novo aparelho vinculado ao setor.");
      } catch (error) { setMessage(error instanceof Error ? error.message : "Não foi possível assumir o terminal."); }
    }} message={message} /></TerminalShell>;
  }
  if (!ownsTerminal) return <TerminalShell sectorId={sectorId} state={state} highContrast={highContrast} foot={bootFoot}><OccupiedScreen leaderName={state.participants[sector.leaderParticipantId]?.name} /></TerminalShell>;

  return <TeamTerminal sectorId={sectorId} actor={actor} message={message} setMessage={setMessage} highContrast={highContrast} onToggleContrast={toggleContrast} />;
}

/* ────────────────────────────── telas de ativação ────────────────────────────── */

function BootFoot({ highContrast, onToggleContrast, sessionId }: { highContrast: boolean; onToggleContrast: () => void; sessionId: string }) {
  const online = useOnline();
  return <>
    <Lamp on={online} label="Rede" state={online ? "ATIVA" : "SEM REDE"} />
    <span className="term__serial">Sessão {sessionId}</span>
    <ContrastSwitch high={highContrast} onToggle={onToggleContrast} />
  </>;
}

function ContrastSwitch({ high, onToggle }: { high: boolean; onToggle: () => void }) {
  return <button type="button" className="term__switch" aria-pressed={high} aria-label="Alto contraste" onClick={onToggle}><span className="term__switch-lever" aria-hidden="true" /><span>Contraste<strong>{high ? "ALTO" : "PADRÃO"}</strong></span></button>;
}

function ScreenHead({ kicker, title, id }: { kicker: string; title: string; id: string }) {
  return <header className="scr-head"><span className="scr-kicker">{kicker}</span><h2 id={id}>{title}</h2></header>;
}

function RegistrationScreen({ sectorId, state, onSubmit, message }: { sectorId: SectorId; state: SessionState; onSubmit: (names: string[]) => void; message: string }) {
  const [count, setCount] = useState(4);
  const [names, setNames] = useState(["", "", "", ""]);
  const updateCount = (next: number) => {
    const safe = Math.max(1, Math.min(MAX_REGISTERED_PARTICIPANTS_PER_SECTOR, Number.isFinite(next) ? next : 1));
    setCount(safe);
    setNames((current) => Array.from({ length: safe }, (_, index) => current[index] || ""));
  };
  return (
    <section className="scr-page" aria-labelledby="ativacao-titulo">
      <div className="scr-status"><span>ATIVAÇÃO DO TERMINAL</span><span>{SECTORS[sectorId].shortName.toUpperCase()}</span></div>
      <ScreenHead kicker="Protocolo de liderança" title="Cadastre sua equipe" id="ativacao-titulo" />
      <p className="scr-text">A primeira pessoa será o <strong>Líder do Setor</strong>, portará o terminal e será a porta-voz junto ao administrador.</p>
      <div className="scr-field scr-field--count">
        <label htmlFor="quantidade">Quantidade de participantes</label>
        <div className="stepper">
          <button type="button" className="scr-btn" onClick={() => updateCount(count - 1)} disabled={count <= 1} aria-label="Diminuir quantidade">−</button>
          <input id="quantidade" type="number" min={1} max={MAX_REGISTERED_PARTICIPANTS_PER_SECTOR} value={count} onChange={(event) => updateCount(Number(event.target.value))} />
          <button type="button" className="scr-btn" onClick={() => updateCount(count + 1)} disabled={count >= MAX_REGISTERED_PARTICIPANTS_PER_SECTOR} aria-label="Aumentar quantidade">+</button>
        </div>
      </div>
      <p className="scr-note">Até {MAX_REGISTERED_PARTICIPANTS_PER_SECTOR} pessoas por setor, incluindo o Líder. Cinco aparecem no mapa; todas recebem missão.</p>
      <form onSubmit={(event) => { event.preventDefault(); onSubmit(names); }}>
        <ol className="name-slots">
          {names.map((name, index) => <li key={index}><label className="scr-field"><span>{index === 0 ? "Nome do líder" : `Tripulante ${index + 1}`}</span><input required value={name} onChange={(event) => setNames((current) => current.map((item, itemIndex) => itemIndex === index ? event.target.value : item))} autoComplete="off" /></label></li>)}
        </ol>
        <button className="scr-btn scr-btn--primary scr-btn--block" type="submit">Confirmar equipe e assumir liderança</button>
      </form>
      {message && <p className="scr-message" role="alert">{message}</p>}
      <p className="scr-note">Sessão {state.id} · Um terminal ativo por setor</p>
    </section>
  );
}

function OccupiedScreen({ leaderName }: { leaderName?: string }) {
  return <section className="scr-page" aria-labelledby="ocupado-titulo"><div className="scr-status"><span>TERMINAL PROTEGIDO</span><span>BLOQUEIO</span></div><ScreenHead kicker="Terminal protegido" title="Setor já reivindicado" id="ocupado-titulo" /><p className="scr-text">{leaderName ? `${leaderName} está registrado(a) como líder.` : "Outro aparelho já assumiu este setor."}</p><p className="scr-text">Se houve troca de celular ou bateria, peça ao administrador para transferir a liderança.</p></section>;
}

function TransferClaimScreen({ sectorId, participantName, onClaim, message }: { sectorId: SectorId; participantName: string; onClaim: () => void; message: string }) {
  return <section className="scr-page" aria-labelledby="transferencia-titulo"><div className="scr-status"><span>RECONEXÃO</span><span>AGUARDANDO VÍNCULO</span></div><ScreenHead kicker="Transferência autorizada" title="Novo terminal aguardando vínculo" id="transferencia-titulo" /><p className="scr-text">O administrador designou <strong>{participantName}</strong> como Líder de {SECTORS[sectorId].name}.</p><button className="scr-btn scr-btn--primary scr-btn--block" onClick={onClaim}>Ativar este aparelho</button>{message && <p className="scr-message" role="status">{message}</p>}</section>;
}

/* ────────────────────────────── terminal operacional ────────────────────────────── */

function TeamTerminal({ sectorId, actor, message, setMessage, highContrast, onToggleContrast }: { sectorId: SectorId; actor: TeamActor; message: string; setMessage: (value: string) => void; highContrast: boolean; onToggleContrast: () => void }) {
  const { state, dispatch } = useSession();
  const sector = state.sectors[sectorId];
  const participants = sector.participantIds.map((id) => state.participants[id]).filter((participant) => participant?.active);
  const crew = sectorCrew(state, sectorId);
  const leaderMember = crew.find((member) => member.isLeader);
  const leader = state.participants[sector.leaderParticipantId!];
  const [selectedParticipant, setSelectedParticipant] = useState(participants[0]?.id || "");
  const [newMember, setNewMember] = useState("");
  const [answer, setAnswer] = useState("");
  const [page, setPage] = useState<PageId>("missao");
  const online = useOnline();
  const wasOnline = useRef(online);
  // A rodada de missões (não a fase) define a missão, o rascunho e a conclusão:
  // armar o contato durante o diagnóstico não reinicia o que a equipe já fez.
  const round = missionRound(state.phase);
  const roundKey = round ?? state.phase;
  const paused = state.clock.status === "paused";

  const storyEvent = activeNarrativeEvent(state);
  const regularMission = currentSectorMission(state, sectorId);
  const eventForThisSector = storyEvent?.sectorId === sectorId ? storyEvent : null;
  const assignedParticipant = eventForThisSector ? eventResponder(state, eventForThisSector) : regularMission?.participantId ?? null;
  const question = eventForThisSector ? narrativeEventQuestion(state, eventForThisSector) : regularMission?.question ?? null;
  // Apresentação do módulo de Phi (D06): só escolhe a aparência a partir da missão ativa do domínio.
  const phiStep = phiTechStep(eventForThisSector?.id);
  const phiWaitStep = storyEvent && !eventForThisSector ? phiTechStep(storyEvent.id) : null;
  const phiTranslationComplete = eventCompleted(state, "EVENT:COMMS-TRANSLATE");
  const contactEventUntimed = eventForThisSector?.id === "EVENT:COMMS-RADAR" || eventForThisSector?.id === "EVENT:COMMS-TRANSLATE";

  useEffect(() => { setAnswer(""); }, [roundKey, selectedParticipant, question?.id]);
  useEffect(() => {
    if (assignedParticipant && assignedParticipant !== selectedParticipant) setSelectedParticipant(assignedParticipant);
    else if (!assignedParticipant && !participants.some((participant) => participant.id === selectedParticipant)) setSelectedParticipant(participants[0]?.id || "");
  }, [assignedParticipant, participants, selectedParticipant]);

  // A ação principal da etapa volta para a frente sempre que a fase muda.
  const lastPhase = useRef(state.phase);
  useEffect(() => {
    if (lastPhase.current !== state.phase) { lastPhase.current = state.phase; setPage("missao"); }
  }, [state.phase]);

  useEffect(() => {
    if (online && !wasOnline.current) setMessage("Conexão restabelecida. O terminal está sincronizado.");
    if (!online && wasOnline.current) setMessage("Sem rede. O terminal continua operando com os dados já carregados.");
    wasOnline.current = online;
  }, [online, setMessage]);

  // Confirma a ação sem deixar o aviso ocupando o visor indefinidamente.
  useEffect(() => {
    if (!message) return;
    const timeout = window.setTimeout(() => setMessage(""), 4500);
    return () => window.clearTimeout(timeout);
  }, [message, setMessage]);

  const vote = state.votes[sectorId];
  const draftKey = question ? `hv:draft:${state.id}:${sectorId}:${roundKey}:${selectedParticipant}:${question.id}` : "";
  // Conclusão e número da tentativa vêm do estado sincronizado, não da memória da tela:
  // recarregar ou trocar o tripulante selecionado não apaga nem duplica nada.
  const progress = sectorProgress(state, sectorId);
  const completed = eventForThisSector
    ? Object.values(state.responses).some((response) => response.missionId === eventForThisSector.id && response.correct)
    : Boolean(progress && progress.resolved >= progress.total);
  const attempts = question ? missionAttempts(state, selectedParticipant, question.id, eventForThisSector ? () => true : (phase) => missionRound(phase) === round) : [];
  const attempt = attempts.length + 1;
  const teamAudio = useTeamAudio(paused, state.phase === "FINISHED");
  const remainingCapacity = remainingSectorCapacity(state, sectorId);
  const summary = crewSummary(state, sectorId);
  const diagnosticsReady = state.phase === "DIAGNOSTIC" && completedDiagnostics(state) === SECTOR_IDS.length;

  useEffect(() => {
    setAnswer(draftKey ? localStorage.getItem(draftKey) || "" : "");
  }, [draftKey]);

  useEffect(() => {
    if (draftKey && !completed) localStorage.setItem(draftKey, answer);
  }, [answer, draftKey, completed]);

  const submitMission = (event: FormEvent) => {
    event.preventDefault();
    if (!question || completed || (question.responseType === "number" ? !isCompleteIntegerDraft(answer) : !answer.trim())) return;
    const correct = evaluateAnswer(question, answer);
    try {
      dispatch({ type: "SUBMIT_RESPONSE", actor, attemptId: crypto.randomUUID(), missionId: question.id, participantId: selectedParticipant, answer, correct, attemptNumber: attempt, nowMs: Date.now() });
      if (correct) {
        teamAudio.play("answer_correct");
        if (draftKey) localStorage.removeItem(draftKey);
      } else {
        teamAudio.play("answer_wrong");
        teamAudio.play("hint", 550);
      }
    } catch (error) {
      setMessage(error instanceof Error ? error.message : "Resposta não enviada.");
    }
  };

  const expireMission = () => {
    if (!question || completed) return;
    try {
      dispatch({ type: "SUBMIT_RESPONSE", actor, attemptId: `timeout-${roundKey}-${question.id}-${selectedParticipant}`, missionId: question.id, participantId: selectedParticipant, answer: null, correct: false, attemptNumber: 3, nowMs: Date.now() });
    } catch (error) { setMessage(error instanceof Error ? error.message : "Não foi possível registrar o encerramento da missão."); }
  };

  const castVote = (decision: "WELCOME" | "DENY") => {
    try {
      dispatch({ type: "CAST_VOTE", actor, decision, nowMs: Date.now() });
      teamAudio.play("vote_click");
      setMessage(decision === "WELCOME" ? "Voto registrado: autorizar acoplamento." : "Voto registrado: negar acoplamento.");
    } catch (error) { setMessage(error instanceof Error ? error.message : "Voto não enviado."); }
  };

  const addMember = (event: FormEvent) => {
    event.preventDefault();
    if (!newMember.trim()) return;
    try { dispatch({ type: "ADD_PARTICIPANT", actor, participantId: crypto.randomUUID(), name: newMember, nowMs: Date.now() }); setNewMember(""); }
    catch (error) { setMessage(error instanceof Error ? error.message : "Cadastro não realizado."); }
  };

  const firstKey = state.phase === "VOTING" ? "Voto" : state.phase === "HIPATIA" ? "Hipátia" : "Missão";
  const keys: TerminalKey[] = [
    { id: "missao", label: firstKey, badge: state.phase === "VOTING" && !vote ? "!" : undefined, badgeLabel: "voto pendente" },
    { id: "setor", label: "Setor" },
    { id: "equipe", label: "Equipe", badge: `${summary.total}`, badgeLabel: `${summary.total} ${summary.total === 1 ? "integrante" : "integrantes"}` },
    { id: "sinal", label: "Sinal" },
  ];
  const soundState = !teamAudio.enabled ? { label: "MUDO", spoken: "desligado" }
    : teamAudio.status === "running" ? { label: "LIGADO", spoken: "ligado" }
      : teamAudio.status === "unsupported" ? { label: "INDISPONÍVEL", spoken: "indisponível neste aparelho" }
        : { label: "TOQUE P/ LIBERAR", spoken: "ligado, toque para liberar" };
  const linkState = !online ? "SEM REDE" : sector.connected ? "ATIVO" : "RECONECTANDO";
  const selectedMember = crew.find((member) => member.participant.id === selectedParticipant);
  // Concluída: mostra o acerto que concluiu a rodada (mesmo se a missão sorteada mudou depois).
  const roundCorrect = completed && round ? Object.values(state.responses).find((response) => response.participantId === selectedParticipant && response.correct && response.phase !== undefined && missionRound(response.phase) === round) : undefined;
  const lastCorrect = Object.values(state.responses).filter((response) => response.sectorId === sectorId && response.correct).sort((a, b) => b.submittedAtMs - a.submittedAtMs)[0];
  // Um evento narrativo pode avançar imediatamente para outra missão do mesmo setor.
  // Nesse caso, nunca reutilize o último acerto como feedback da nova questão: a explicação
  // da missão seguinte revelaria seu gabarito antes de qualquer tentativa.
  const feedbackAttempt = eventForThisSector
    ? attempts.at(-1)
    : completed
      ? attempts.find((item) => item.correct) ?? roundCorrect
      : attempts.at(-1) ?? lastCorrect;
  const feedbackQuestion = feedbackAttempt ? questionByMissionId(feedbackAttempt.missionId) ?? question : question;

  let pageContent: ReactNode;
  if (page === "setor") pageContent = <SectorPage state={state} sectorId={sectorId} leaderMember={leaderMember} leaderName={leader?.name ?? ""} linkState={linkState} summary={summary} progress={progress} />;
  else if (page === "equipe") pageContent = <CrewPage state={state} crew={crew} round={round} remainingCapacity={remainingCapacity} newMember={newMember} setNewMember={setNewMember} onAdd={addMember} />;
  else if (page === "sinal") pageContent = <SignalPage state={state} sectorId={sectorId} online={online} linkState={linkState} />;
  else pageContent = (
    <>
      <PhiIntegrationNotice state={state} sectorId={sectorId} />
      {state.phase === "SETUP" && <WaitBlock kicker="Aula introdutória em andamento" title="Acompanhe a explicação principal" glyph="wait">Este momento apresenta sequências, PA e PG com exemplos concretos. A oficina, suas regras e o credenciamento serão explicados depois da aula.</WaitBlock>}
      {state.phase === "WARMUP" && <WaitBlock kicker="Credenciamento concluído" title="Aguardando instruções da Estação" glyph="wait">Sua equipe foi incorporada à tripulação da Missão Horizonte Vermelho. Mantenha este terminal aberto e acompanhe a tela principal; o prólogo começará simultaneamente para todos.</WaitBlock>}
      {state.phase === "OPENING" && <OpeningWait state={state} />}
      {diagnosticsReady && <WaitBlock kicker="Primeira rodada concluída" title="Todos os setores confirmados" glyph="signal">A Base Horizonte está consolidando os diagnósticos. Mantenha o terminal aberto: uma nova varredura começará em 10 segundos.</WaitBlock>}
      {state.phase === "VOTING" && (
        <section className="scr-block scr-block--vote" aria-labelledby="voto-titulo">
          <ScreenHead kicker={`Decisão exclusiva do setor · rodada ${state.voteRound}`} title="Autorizar a entrada de Phi?" id="voto-titulo" />
          <p className="scr-text">Discuta os dados recebidos com sua equipe. O Líder registra o voto coletivo.</p>
          <div className="vote-keys" role="group" aria-label="Voto do setor">
            <button type="button" className="vkey vkey--yes" aria-pressed={vote === "WELCOME"} onClick={() => castVote("WELCOME")}><span className="vkey__mark" aria-hidden="true">{vote === "WELCOME" ? "◉" : "○"}</span><span>Autorizar acoplamento</span></button>
            <button type="button" className="vkey vkey--no" aria-pressed={vote === "DENY"} onClick={() => castVote("DENY")}><span className="vkey__mark" aria-hidden="true">{vote === "DENY" ? "◉" : "○"}</span><span>Negar entrada</span></button>
          </div>
          {vote
            ? <p className="scr-message" role="status"><strong>Voto salvo: {vote === "WELCOME" ? "autorizar acoplamento" : "negar entrada"}.</strong> Ele pode ser alterado até o administrador encerrar a votação.</p>
            : <p className="scr-note">Nenhum voto registrado por este setor.</p>}
        </section>
      )}
      {state.phase === "HIPATIA" && <WaitBlock kicker="Empate 2 × 2" title="Protocolo Hipátia ativado" glyph="hipatia">Aguardem a missão coletiva que revelará novos dados antes da segunda votação.</WaitBlock>}
      {state.phase === "PHI_CONTACT" && phiTranslationComplete && sectorId === "communications" && <PhiReadAloudBlock leaderName={leader?.name ?? "Líder"} />}
      {state.phase === "PHI_CONTACT" && phiTranslationComplete && sectorId !== "communications" && <WaitBlock kicker="Mensagem de Phi decodificada" title="Acompanhe a leitura do setor roxo" glyph="signal">O Líder de Comunicação e Navegação fará a leitura pública. Depois disso, o administrador abrirá a votação simultaneamente para todos os setores.</WaitBlock>}
      {phiWaitStep && <PhiWaitBlock step={phiWaitStep} />}
      {storyEvent && !eventForThisSector && !phiWaitStep && <WaitBlock kicker={state.phase === "PHI_CONTACT" ? "Transmissão externa · evento setorial" : "Evento setorial em andamento"} title={`${responsibleSectorLabel(storyEvent)} está em ação`} glyph="signal">{storyEvent.title}. Acompanhe a equipe responsável e a tela principal; a base depende da conclusão desta tarefa.</WaitBlock>}
      {storyEvent && eventForThisSector && question && phiStep && (
        <EnergyPhiTerminal
          state={state} step={phiStep} question={question} member={selectedMember} participants={crew} selectedParticipant={selectedParticipant}
          completed={completed} attempt={attempt} attempts={attempts} answer={answer} setAnswer={setAnswer}
          onSubmit={submitMission} onExpire={expireMission} timerKey={`${state.id}:${eventForThisSector.id}:${selectedParticipant}`} paused={paused}
        />
      )}
      {storyEvent && eventForThisSector && question && !phiStep && (
        <MissionBlock
          state={state} question={question} participants={crew} selectedMember={selectedMember} selectedParticipant={selectedParticipant}
          round={round} completed={completed} attempt={attempt} answer={answer} setAnswer={setAnswer}
          onSubmit={submitMission} onExpire={expireMission}
          timerKey={`${state.id}:${eventForThisSector.id}:${selectedParticipant}`} paused={paused} progress={progress}
          storyTitle={eventForThisSector.title}
          untimed={contactEventUntimed}
          feedback={feedbackAttempt ? { effect: responseEffect(state, feedbackAttempt.attemptId), timedOut: feedbackAttempt.answer === null, integrity: sector.integrity } : null}
          feedbackQuestion={feedbackQuestion ?? undefined}
        />
      )}
      {!diagnosticsReady && !storyEvent && missionPhases.includes(state.phase) && question && (
        <MissionBlock
          state={state}
          question={question}
          participants={crew}
          selectedMember={selectedMember}
          selectedParticipant={selectedParticipant}
          round={round}
          completed={completed}
          attempt={attempt}
          answer={answer}
          setAnswer={setAnswer}
          onSubmit={submitMission}
          onExpire={expireMission}
          timerKey={`${state.id}:${sectorId}:${state.phase}:${selectedParticipant}:${question.id}`}
          paused={paused}
          progress={progress}
          feedback={feedbackAttempt ? { effect: responseEffect(state, feedbackAttempt.attemptId), timedOut: feedbackAttempt.answer === null, integrity: sector.integrity } : null}
          feedbackQuestion={feedbackQuestion ?? undefined}
        />
      )}
      {!storyEvent && !["SETUP", "WARMUP", "OPENING", "PHI_CONTACT", "VOTING", "HIPATIA", ...missionPhases].includes(state.phase) && <WaitBlock kicker="Terminal sincronizado" title={PHASE_LABELS[state.phase]} glyph={state.phase === "FINISHED" ? "end" : "wait"}>{state.phase === "FINISHED" ? "A oficina terminou. O relatório final está na tela principal." : "Acompanhe as orientações na tela principal e aguarde a próxima missão."}</WaitBlock>}
    </>
  );

  return (
    <TerminalShell
      sectorId={sectorId}
      state={state}
      highContrast={highContrast}
      paused={paused}
      overlay={paused ? <TerminalPause state={state} /> : null}
      skin={phiStep ? "phi-module" : undefined}
      instruments={phiStep ? <PhiModuleInstruments step={phiStep} energy={state.resources.energy} bonusLocked={!phiIntegrationEvent(state)} /> : undefined}
      keys={<TerminalKeys keys={keys} current={page} onSelect={(id) => setPage(id as PageId)} panelId={PANEL_ID} />}
      foot={<>
        <Lamp on={online && sector.connected} label="Elo" state={linkState} />
        <button type="button" className={`term__switch ${teamAudio.enabled ? "is-on" : ""}`} aria-pressed={teamAudio.enabled && teamAudio.status === "running"} aria-label={`Som do terminal: ${soundState.spoken}`} onClick={teamAudio.toggle}>
          <span className="term__switch-lever" aria-hidden="true" />
          <span>Som<strong>{soundState.label}</strong></span>
        </button>
        <ContrastSwitch high={highContrast} onToggle={onToggleContrast} />
      </>}
    >
      <div className="id-strip">
        <CrtPortrait member={leaderMember} variant="mini" />
        <div className="id-strip__who">
          <span className="id-strip__name">{leader?.name}</span>
          <span className="id-strip__meta"><span className="lead-mark">◆ Líder</span> <span className="nowrap">{leaderMember?.identity?.code.toUpperCase() ?? "—"}</span> · <span className="nowrap" aria-label={`equipe com ${summary.total} de ${summary.max} pessoas`}>{summary.total}/{summary.max}</span></span>
        </div>
        <Clock state={state} compact />
      </div>
      <div className="phase-line"><span>Fase</span><strong>{PHASE_LABELS[state.phase]}</strong></div>
      <div className="crt__page" id={PANEL_ID} role="tabpanel" aria-labelledby={`tecla-${page}`} tabIndex={0}>
        {pageContent}
      </div>
      {message && <div className="scr-toast" role="status"><span>{message}</span><button type="button" onClick={() => setMessage("")} aria-label="Fechar mensagem">×</button></div>}
    </TerminalShell>
  );
}

/* ────────────────────────────── páginas ────────────────────────────── */

/**
 * Celular durante a abertura: espera calma com texto curto equivalente à cena da TV.
 * Segue o mesmo relógio da sessão; nenhum som é tocado.
 */
function OpeningWait({ state }: { state: SessionState }) {
  const [now, setNow] = useState(() => Date.now());
  const running = state.clock.status === "running";
  const directed = state.openingTimelineMs !== null && state.openingTimelineMs !== undefined;
  useEffect(() => {
    setNow(Date.now());
    // No prólogo dirigido o relógio oficial fica parado, mas cada troca de cena possui uma
    // transição interpolada de até seis segundos. Sem este pulso, o celular renderizava apenas o
    // primeiro quadro da transição e só atualizava no comando seguinte, enquanto a TV avançava.
    if (!running && !directed) return;
    const interval = window.setInterval(() => setNow(Date.now()), directed ? 250 : 500);
    return () => window.clearInterval(interval);
  }, [directed, running, state.clock.startedAtMs, state.openingTimelineMs]);
  const scene = openingScene(openingElapsedMs(state, now) ?? 0);
  const participantCount = Object.values(state.participants).filter((participant) => participant.active).length;
  return (
    <section className="scr-block scr-block--wait scr-block--opening" aria-labelledby="abertura-titulo" data-opening-scene={scene.id}>
      <div className="wait-glyph" aria-hidden="true"><svg viewBox="0 0 120 40" preserveAspectRatio="none"><path d="M0 20 H120" /></svg></div>
      <ScreenHead kicker={`Abertura na tela principal · cena ${scene.number} de ${OPENING_SCENES.length}${running ? "" : " · pausada"}`} title={scene.title} id="abertura-titulo" />
      <p className="scr-text" aria-live="polite">{openingScenePhone(scene, participantCount)}</p>
      <p className="scr-note">Aguardando instruções da Estação. As missões aparecem aqui quando o prólogo terminar.</p>
    </section>
  );
}

function WaitBlock({ kicker, title, glyph, children }: { kicker: string; title: string; glyph: "wait" | "signal" | "hipatia" | "end"; children: ReactNode }) {
  return (
    <section className={`scr-block scr-block--wait scr-block--${glyph}`} aria-labelledby="espera-titulo">
      <div className="wait-glyph" aria-hidden="true">
        {glyph === "hipatia" ? <span className="wait-glyph__phi">φ</span> : glyph === "end" ? <span className="wait-glyph__end">■</span> : <svg viewBox="0 0 120 40" preserveAspectRatio="none"><path d={glyph === "signal" ? "M0 20 L14 20 L18 6 L24 34 L30 12 L36 28 L42 20 L120 20" : "M0 20 H120"} /></svg>}
      </div>
      <ScreenHead kicker={kicker} title={title} id="espera-titulo" />
      <p className="scr-text">{children}</p>
    </section>
  );
}

/** A tradução permanece no terminal roxo até o administrador abrir a votação. */
function PhiReadAloudBlock({ leaderName }: { leaderName: string }) {
  return (
    <section className="scr-block scr-block--phi-reading" aria-labelledby="phi-leitura-titulo">
      <ScreenHead kicker="Tradução concluída · canal público" title="Leia a mensagem de Phi em voz alta" id="phi-leitura-titulo" />
      <p className="scr-message" role="status"><strong>{leaderName}</strong>, confirme que toda a sala está ouvindo e leia o comunicado abaixo. Não vote ainda: a Estação abrirá a decisão depois da leitura.</p>
      <blockquote className="phi-reading">
        {PHI_TRANSMISSION.slice(1).map((message) => <p key={message.id}>{message.text}</p>)}
      </blockquote>
      <p className="scr-note"><strong>Próxima ação:</strong> Ao terminar, avise o administrador para iniciar a votação dos quatro setores.</p>
    </section>
  );
}

interface FeedbackData { effect: ResponseEffect | null; timedOut: boolean; integrity: number }

function MissionBlock({ state, question, participants, selectedMember, selectedParticipant, round, completed, attempt, answer, setAnswer, onSubmit, onExpire, timerKey, paused, progress, feedback, feedbackQuestion, storyTitle, untimed = false }: {
  state: SessionState;
  question: Question;
  participants: CrewMember[];
  selectedMember: CrewMember | undefined;
  selectedParticipant: string;
  round: ReturnType<typeof missionRound>;
  completed: boolean;
  attempt: number;
  answer: string;
  setAnswer: (value: string) => void;
  onSubmit: (event: FormEvent) => void;
  onExpire: () => void;
  timerKey: string;
  paused: boolean;
  progress: ReturnType<typeof sectorProgress>;
  feedback: FeedbackData | null;
  feedbackQuestion?: Question;
  storyTitle?: string;
  untimed?: boolean;
}) {
  const name = selectedMember?.participant.name ?? "";
  const status = completed ? "concluida" : attempt > 1 ? "revisao" : "pendente";
  const statusText = completed ? "Concluída" : attempt > 1 ? `Em revisão · Tentativa ${attempt}` : "Pendente";
  const answerReady = question.responseType === "number" ? isCompleteIntegerDraft(answer) : Boolean(answer.trim());
  return (
    <section className="scr-block scr-block--mission" aria-labelledby="missao-titulo">
      <header className="scr-head scr-head--split">
        <div><span className="scr-kicker">{storyTitle ? "Evento narrativo · responsabilidade exclusiva" : "Ordem de missão nominal"}</span><h2 id="missao-titulo">{storyTitle ?? TOPIC_LABELS[question.topic] ?? question.topic.replaceAll("_", " ")}</h2></div>
        <span className="scr-tag">{question.id} · nível {question.difficulty}</span>
      </header>

      <div className="responder" aria-live="polite">
        <CrtPortrait member={selectedMember} variant="mini" />
        <div className="responder__body">
          <span className="scr-label">Responde agora</span>
          <strong className="responder__name">{name}</strong>
          <span className="responder__meta">Tripulante {selectedMember?.order ?? "—"}{selectedMember?.isLeader ? " · Líder" : ""}{selectedMember && !selectedMember.visible ? " · Fora de quadro no mapa" : ""}</span>
        </div>
        <p className="responder__rule">A equipe discute; a resposta é de <strong>{name}</strong>.</p>
      </div>

      <div className="mission-meta">
        {untimed
          ? <p className="mission-countdown mission-countdown--untimed" role="status"><span>Contato prioritário</span><strong>Sem cronômetro</strong><small>Resolva com calma e leia em equipe.</small></p>
          : <MissionCountdown timerKey={timerKey} durationSeconds={question.timeSeconds} paused={paused} finished={completed} onExpire={onExpire} />}
        <p className={`mission-status mission-status--${status}`}><span>Situação</span><strong>{statusText}</strong></p>
      </div>

      <p className="mission-prompt"><MathText text={question.prompt} /></p>
      {question.formulaSpoken && <p className="sr-only">{question.formulaSpoken}</p>}
      <form onSubmit={onSubmit}>
        {question.responseType === "choice" && question.options
          ? <fieldset className="choice-keys"><legend className="sr-only">Alternativas</legend>{question.options.map((option, index) => <label className={answer === option ? "ckey is-selected" : "ckey"} key={option}><input type="radio" name="answer" value={option} checked={answer === option} onChange={(event) => setAnswer(event.target.value)} disabled={completed} /><span className="ckey__letter" aria-hidden="true">{String.fromCharCode(65 + index)}</span><MathText text={choiceMathLabel(option, index)} /></label>)}</fieldset>
          : <label className="scr-field"><span>Resposta de {name}</span>{question.responseType === "number"
            ? <NumericAnswerInput value={answer} onChange={setAnswer} ariaLabel={`Resposta numérica de ${name}`} disabled={completed} />
            : <input inputMode="text" value={answer} onChange={(event) => setAnswer(event.target.value)} placeholder="Digite a resposta" disabled={completed} />}</label>}
        <button className="scr-btn scr-btn--primary scr-btn--block" disabled={!answerReady || completed} type="submit">{completed ? "Missão concluída" : attempt === 1 ? "Enviar resposta" : `Tentar novamente · Tentativa ${attempt}`}</button>
      </form>
      {feedback && <MissionFeedback question={feedbackQuestion ?? question} completed={completed || feedback.effect?.correct === true} feedback={feedback} />}

      <div className="mission-switch">
        <label className="scr-field"><span>Escala nominal desta equipe</span>
          <select value={selectedParticipant} disabled aria-label="Tripulante escalado automaticamente">
            {participants.map((member) => <option key={member.participant.id} value={member.participant.id}>{member.order}. {member.participant.name}{member.participant.id === selectedParticipant ? " · responde agora" : " · pendente"}</option>)}
          </select>
        </label>
        <p className="scr-note"><strong>Escala automática:</strong> O sistema chama os tripulantes em rodízio. A equipe inteira pode discutir, mas somente a pessoa indicada registra esta resposta.</p>
        {!storyTitle && progress && <p className="scr-note">Carga igual para todos os setores: <strong>{progress.resolved} de {progress.total} questões encerradas</strong> nesta rodada{progress.skipped > 0 ? ` · ${progress.skipped} substituída${progress.skipped === 1 ? "" : "s"} pelo administrador` : ""}, independentemente do tamanho da equipe.</p>}
      </div>
    </section>
  );
}

function MissionFeedback({ question, completed, feedback }: { question: Question; completed: boolean; feedback: FeedbackData }) {
  const effect = feedback.effect;
  if (!effect) return null;
  const correct = completed || effect.correct;
  const text = correct
    ? question.explanation
    : feedback.timedOut
      ? "Tempo esgotado. O setor recebeu uma penalidade, mas a equipe ainda pode recalcular com apoio do mediador."
      : question.hints[Math.min(effect.attemptNumber - 1, question.hints.length - 1)] || "Revise o padrão e tente novamente.";
  const title = completed ? "Missão concluída" : correct ? "Resposta validada" : feedback.timedOut ? "Tempo esgotado" : "Recalcule com a equipe";
  const resourceDelta = effect.resource === "contamination" ? -effect.integrityDelta : effect.integrityDelta;
  return (
    <div className={`feedback feedback--${correct ? "ok" : "bad"}`} role="status">
      <p className="feedback__title"><span className="feedback__glyph" aria-hidden="true">{correct ? "✓" : feedback.timedOut ? "⏱" : "✗"}</span>{title}</p>
      <div className="feedback__effect">
        <span className="scr-label">{effect.integrityDelta >= 0 ? "Benefício aplicado" : "Penalidade aplicada"}</span>
        <ul>
          <li><span aria-hidden="true">{effect.integrityDelta >= 0 ? "▲" : "▼"}</span> Integridade do setor {signed(effect.integrityDelta)} · agora {feedback.integrity}%</li>
          {effect.resource && <li><span aria-hidden="true">{resourceDelta >= 0 ? "▲" : "▼"}</span> {RESOURCE_LABELS[effect.resource]} {signed(resourceDelta)}{effect.resourceValue !== null ? ` · ficou em ${effect.resourceValue}%` : ""}</li>}
          {effect.timeDeltaMs !== 0 && <li><span aria-hidden="true">▼</span> Tempo da etapa {signed(Math.round(effect.timeDeltaMs / 1000))} s</li>}
        </ul>
      </div>
      <p className="feedback__text"><MathText text={text} /></p>
    </div>
  );
}

function SectorPage({ state, sectorId, leaderMember, leaderName, linkState, summary, progress }: { state: SessionState; sectorId: SectorId; leaderMember: CrewMember | undefined; leaderName: string; linkState: string; summary: ReturnType<typeof crewSummary>; progress: ReturnType<typeof sectorProgress> }) {
  const sector = state.sectors[sectorId];
  const code = leaderMember?.identity?.code.toUpperCase() ?? "—";
  const joined = leaderMember ? new Date(leaderMember.participant.joinedAtMs).toLocaleTimeString("pt-BR", { hour: "2-digit", minute: "2-digit" }) : "--:--";
  const resources: ResourceKey[] = ["oxygen", "energy", "biohabitat", "hull", "contamination", "shield"];
  return (
    <>
      <section className="scr-block scr-block--dossier" aria-labelledby="prontuario-titulo">
        <ScreenHead kicker="Prontuário espacial" title="Perfil da liderança" id="prontuario-titulo" />
        <div className="dossier">
          <div className="dossier__photo">
            <CrtPortrait member={leaderMember} variant="dossie" code={`ID ${code}`} telemetry={[`REG ${joined}`, `INTEG ${sector.integrity}%`, `ELO ${linkState}`]} />
            <span className="lead-stamp">◆ Liderança</span>
          </div>
          <dl className="dossier__data">
            <div><dt>Nome</dt><dd className="dossier__name">{leaderName}</dd></div>
            <div><dt>Função</dt><dd>Líder do setor · porta-voz autorizado</dd></div>
            <div><dt>Setor</dt><dd>{SECTORS[sectorId].name}</dd></div>
            <div><dt>Identidade</dt><dd>{code}{leaderMember?.identity ? ` · ${leaderMember.identity.role}` : ""}</dd></div>
            <div><dt>Equipe</dt><dd>{summary.total} de {summary.max} pessoas{summary.offFrame > 0 ? ` · ${summary.visible} no mapa, ${summary.offFrame} fora de quadro` : ""}</dd></div>
            <div><dt>Conexão</dt><dd>{linkState === "ATIVO" ? "Terminal vinculado e sincronizado" : linkState === "SEM REDE" ? "Sem rede · dados locais preservados" : "Reconectando ao setor"}</dd></div>
            <div><dt>Situação</dt><dd>Integridade {sector.integrity}%{progress ? ` · ${progress.resolved} de ${progress.total} questões encerradas${progress.skipped ? ` (${progress.skipped} substituída${progress.skipped === 1 ? "" : "s"})` : ""}` : ""}</dd></div>
          </dl>
        </div>
      </section>
      <section className="scr-block" aria-labelledby="base-titulo">
        <ScreenHead kicker="Telemetria" title="Estado da base" id="base-titulo" />
        <ul className="gauges">
          {resources.map((key) => {
            const value = Math.round(state.resources[key]);
            return <li key={key}><span className="gauges__label">{RESOURCE_LABELS[key]}{key === "contamination" ? " (quanto menor, melhor)" : ""}</span><span className="gauges__track" role="meter" aria-label={RESOURCE_LABELS[key]} aria-valuemin={0} aria-valuemax={100} aria-valuenow={value} aria-valuetext={`${value}%`}><i style={{ width: `${value}%` }} /></span><strong>{value}%</strong></li>;
          })}
        </ul>
      </section>
    </>
  );
}

function CrewPage({ state, crew, round, remainingCapacity, newMember, setNewMember, onAdd }: { state: SessionState; crew: CrewMember[]; round: ReturnType<typeof missionRound>; remainingCapacity: number; newMember: string; setNewMember: (value: string) => void; onAdd: (event: FormEvent) => void }) {
  return (
    <section className="scr-block" aria-labelledby="equipe-titulo">
      <ScreenHead kicker="Tripulação" title={`${crew.length} de ${MAX_REGISTERED_PARTICIPANTS_PER_SECTOR} integrantes`} id="equipe-titulo" />
      <ol className="roster">
        {crew.map((member) => {
          const done = round ? hasCompletedRound(state, member.participant.id, round) : false;
          return (
            <li key={member.participant.id} className={member.visible ? "" : "is-offframe"}>
              <CrtPortrait member={member} variant="mini" />
              <div className="roster__who">
                <strong>{member.participant.name}</strong>
                <span className="roster__tags">
                  <span>Nº {member.order}</span>
                  {member.isLeader && <span className="lead-mark">◆ Líder</span>}
                  <span>{member.visible ? `No mapa · ${member.identity?.code.toUpperCase()}` : "Fora de quadro · missão ativa"}</span>
                  {round && <span>{done ? "✓ Missão concluída" : "○ Missão pendente"}</span>}
                </span>
              </div>
            </li>
          );
        })}
      </ol>
      {remainingCapacity > 0
        ? <form className="add-crew" onSubmit={onAdd}><label className="scr-field"><span>Novo integrante</span><input value={newMember} onChange={(event) => setNewMember(event.target.value)} placeholder="Nome" autoComplete="off" /></label><button className="scr-btn" type="submit">Adicionar</button></form>
        : <p className="scr-message" role="status">Limite de cadastro do setor atingido.</p>}
    </section>
  );
}

const EVENT_TEXT: Record<string, (event: AuditEvent) => string> = {
  LEADER_REGISTERED: () => "Liderança registrada",
  PARTICIPANT_ADDED: () => "Integrante cadastrado",
  PARTICIPANT_REMOVED: () => "Integrante removido pela mediação",
  LEADER_TRANSFERRED: () => "Liderança transferida",
  DEVICE_TRANSFER_PREPARED: () => "Troca de aparelho autorizada",
  LEADER_DEVICE_CLAIMED: () => "Aparelho vinculado ao setor",
  SECTOR_RESET: () => "Setor reiniciado pela mediação",
  PHASE_ENTERED: (event) => `Fase: ${PHASE_LABELS[event.payload.phase as keyof typeof PHASE_LABELS] ?? event.payload.phase}`,
  GLOBAL_PAUSED: () => "Pausa Pedagógica iniciada",
  GLOBAL_RESUMED: () => "Missão retomada",
  TIME_ADJUSTED: () => "Tempo ajustado pela mediação",
  RESOURCE_ADJUSTED: () => "Recurso ajustado pela mediação",
  RESPONSE_SUBMITTED: (event) => event.payload.correct ? "Resposta validada" : "Resposta a recalcular",
  CONTACT_ARMED: () => "Contato desconhecido armado",
  CONTACT_TRIGGERED: () => "Transmissão externa recebida",
  VOTE_CAST: () => "Voto do setor registrado",
  VOTE_RESOLVED: () => "Votação encerrada",
  HIPATIA_COMPLETED: (event) => event.payload.solved ? "Protocolo Hipátia concluído" : "Protocolo Hipátia encerrado",
  DIAGNOSTIC_COMPLETED: () => "Diagnóstico de setor concluído",
  RADAR_CHANGED: (event) => event.payload.restored ? "Radar restabelecido" : "Radar fora de operação",
};

function concernsSector(event: AuditEvent, sectorId: SectorId): boolean {
  if (event.actor.kind === "team") return event.actor.sectorId === sectorId;
  if (typeof event.payload.sectorId === "string") return event.payload.sectorId === sectorId;
  return true;
}

function SignalPage({ state, sectorId, online, linkState }: { state: SessionState; sectorId: SectorId; online: boolean; linkState: string }) {
  const log = state.events.filter((event) => EVENT_TEXT[event.type] && concernsSector(event, sectorId)).slice(-10).reverse();
  return (
    <>
      <section className="scr-block" aria-labelledby="sinal-titulo">
        <ScreenHead kicker="Enlace" title="Estado da conexão" id="sinal-titulo" />
        <dl className="kv">
          <div><dt>Rede do aparelho</dt><dd>{online ? "Ativa" : "Sem rede · operação local preservada"}</dd></div>
          <div><dt>Elo com o setor</dt><dd>{linkState === "ATIVO" ? "Ativo" : linkState === "SEM REDE" ? "Aguardando rede" : "Reconectando"}</dd></div>
          <div><dt>Sessão</dt><dd>{state.id}</dd></div>
          <div><dt>Voto do setor</dt><dd>{state.votes[sectorId] === "WELCOME" ? "Autorizar acoplamento" : state.votes[sectorId] === "DENY" ? "Negar entrada" : "Não registrado"}</dd></div>
        </dl>
      </section>
      <section className="scr-block" aria-labelledby="registro-titulo">
        <ScreenHead kicker="Registro" title="Últimos sinais" id="registro-titulo" />
        {log.length === 0 ? <p className="scr-note">Nenhum sinal registrado.</p> : (
          <ol className="log">
            {log.map((event) => <li key={event.id}><time dateTime={new Date(event.atMs).toISOString()}>{new Date(event.atMs).toLocaleTimeString("pt-BR", { hour: "2-digit", minute: "2-digit", second: "2-digit" })}</time><span>{EVENT_TEXT[event.type](event)}</span></li>)}
          </ol>
        )}
      </section>
    </>
  );
}

/** Pausa Pedagógica no próprio visor: moldura estável, sem alerta, sem aparência de falha. */
function TerminalPause({ state }: { state: SessionState }) {
  const titleRef = useRef<HTMLHeadingElement>(null);
  useEffect(() => { titleRef.current?.focus(); }, []);
  return (
    <div className="crt-pause" role="dialog" aria-modal="true" aria-labelledby="pausa-titulo" aria-describedby="pausa-texto">
      <div className="crt-pause__frame">
        <span className="crt-pause__icon" aria-hidden="true">Ⅱ</span>
        <span className="scr-kicker">Todos os cronômetros congelados</span>
        <h2 id="pausa-titulo" ref={titleRef} tabIndex={-1}>Pausa Pedagógica</h2>
        <p className="crt-pause__wait">Aguarde a mediação</p>
        <p id="pausa-texto" className="scr-text">{state.pause?.reason || "Aguarde a mediação da equipe responsável."}</p>
        <p className="scr-note">Respostas em andamento foram preservadas. Nada foi perdido.</p>
      </div>
    </div>
  );
}
