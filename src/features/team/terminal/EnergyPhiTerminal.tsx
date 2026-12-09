import { useEffect, useState, type FormEvent } from "react";
import type { Question } from "../../../app/questions";
import { choiceMathLabel, MathText } from "../../../components/MathText";
import { MissionCountdown } from "../../../components/MissionCountdown";
import type { ResponseRecord, SectorId, SessionState } from "../../../domain";
import { responseEffect, signed, type CrewMember } from "./crew";
import { isCompleteIntegerDraft, NumericAnswerInput } from "./NumericAnswerInput";
import { PHI_TERMINAL_CONFIRM_MS, phiIntegrationEvent, sceneElapsedMs } from "./phiTech";
import { CrtPortrait } from "./TerminalShell";

/*
 * Terminal do Setor de Energia durante as duas missões do módulo de Phi (adendo D06).
 * Só apresentação: a resposta, a validação, o participante escalado e o envio continuam sendo os
 * de `TeamPage` (mesmos `onSubmit`, `onExpire`, `answer`). Nenhuma regra de bônus é decidida aqui:
 * a etapa vem da missão narrativa ativa do domínio e o bônus só aparece depois que o domínio
 * registra `PHI_TECHNOLOGY_INTEGRATED`.
 */

const STEPS = [
  { step: 1 as const, code: "1/2", label: "DECODIFICAR PULSOS" },
  { step: 2 as const, code: "2/2", label: "ACOPLAR AO HELIOS" },
];

/** Instrumentos do módulo na cabeça do aparelho: carga real da base, seletor de etapa e trava do bônus. */
export function PhiModuleInstruments({ step, energy, bonusLocked }: { step: 1 | 2; energy: number; bonusLocked: boolean }) {
  const value = Math.max(0, Math.min(100, Math.round(energy)));
  const angle = -120 + (value / 100) * 240;
  return (
    <div className="inst inst--phi">
      <div className="inst__meter" role="meter" aria-label="Energia da base" aria-valuemin={0} aria-valuemax={100} aria-valuenow={value} aria-valuetext={`${value}%`}>
        <svg className="inst__svg inst__svg--dial" viewBox="-36 -36 72 72" aria-hidden="true" focusable="false">
          <circle r="34" className="svg-bezel" />
          <circle r="28.5" className="phi-dial__face" />
          <path d="M-24.6 14.2 A28.5 28.5 0 0 1 -26.8 -9.7" className="svg-zone" />
          {Array.from({ length: 11 }, (_, index) => -120 + index * 24).map((tick, index) => <line key={tick} x1="0" y1="-27" x2="0" y2={index % 5 === 0 ? -20 : -24} className="phi-dial__tick" transform={`rotate(${tick})`} />)}
          <text y="14" className="phi-dial__label">⚡</text>
          <line x1="0" y1="5" x2="0" y2="-24" className="svg-needle" transform={`rotate(${angle})`} />
          <circle r="3.6" className="svg-hub" />
        </svg>
        <span className="inst__readout"><span className="inst__label">Energia</span><strong>{value}%</strong></span>
      </div>
      <div className="phi-steps" role="group" aria-label={`Módulo de Phi: etapa ${step} de 2`}>
        {STEPS.map((item) => (
          <span key={item.step} className={`phi-step${item.step === step ? " is-on" : ""}${item.step < step ? " is-done" : ""}`}>
            <i aria-hidden="true" />{item.code}
          </span>
        ))}
      </div>
      <div className={`phi-lock${bonusLocked ? "" : " is-open"}`} aria-label={bonusLocked ? "Bônus bloqueado" : "Bônus liberado"} role="img">
        <svg viewBox="0 0 24 28" aria-hidden="true" focusable="false"><path d={bonusLocked ? "M6 12V8a6 6 0 0 1 12 0v4" : "M6 12V8a6 6 0 0 1 11.6-2.2"} /><rect x="3" y="12" width="18" height="13" rx="2" /></svg>
        <span>BÔNUS</span>
      </div>
    </div>
  );
}

function StepTrack({ step }: { step: 1 | 2 }) {
  return (
    <ol className="phi-track" aria-label="Etapas do módulo de Phi">
      {STEPS.map((item) => {
        const state = item.step < step ? "concluida" : item.step === step ? "ativa" : "bloqueada";
        return (
          <li key={item.step} className={`phi-track__item phi-track__item--${state}`} aria-current={state === "ativa" ? "step" : undefined}>
            <span className="phi-track__code">{item.code}</span>
            <span className="phi-track__label">{item.label}</span>
            <span className="phi-track__state">{state === "concluida" ? "✓ CONCLUÍDA" : state === "ativa" ? "▶ EM CURSO" : "○ AGUARDA 1/2"}</span>
          </li>
        );
      })}
    </ol>
  );
}

/** Osciloscópio do módulo: pulsos iguais e regulares, sem nenhuma sequência que sugira a resposta. */
function PulseScope({ decoded }: { decoded: boolean }) {
  return (
    <div className={`phi-scope${decoded ? " phi-scope--decoded" : ""}`} aria-hidden="true">
      <svg viewBox="0 0 240 36" preserveAspectRatio="none">
        <path className="phi-scope__grid" d="M0 18H240M60 0V36M120 0V36M180 0V36" />
        <path className="phi-scope__trace" d="M0 26 H14 V10 H22 V26 H54 V10 H62 V26 H94 V10 H102 V26 H134 V10 H142 V26 H174 V10 H182 V26 H214 V10 H222 V26 H240" />
      </svg>
      <span>{decoded ? "PADRÃO DECODIFICADO · AGUARDANDO CONVERSÃO" : "SINAL DO MÓDULO · AGUARDANDO DECODIFICAÇÃO"}</span>
    </div>
  );
}

export function EnergyPhiTerminal({ state, step, question, member, participants, selectedParticipant, completed, attempt, attempts, answer, setAnswer, onSubmit, onExpire, timerKey, paused }: {
  state: SessionState;
  step: 1 | 2;
  question: Question;
  member: CrewMember | undefined;
  participants: CrewMember[];
  selectedParticipant: string;
  completed: boolean;
  attempt: number;
  /** Tentativas desta pessoa nesta missão (só da missão atual: nunca a explicação de outra). */
  attempts: ResponseRecord[];
  answer: string;
  setAnswer: (value: string) => void;
  onSubmit: (event: FormEvent) => void;
  onExpire: () => void;
  timerKey: string;
  paused: boolean;
}) {
  const name = member?.participant.name ?? "";
  const last = attempts.at(-1);
  const effect = last ? responseEffect(state, last.attemptId) : null;
  const wrong = effect && !effect.correct;
  const answerReady = question.responseType === "number" ? isCompleteIntegerDraft(answer) : Boolean(answer.trim());
  const timedOut = last?.answer === null;
  const hint = wrong && !timedOut ? question.hints[Math.min(effect.attemptNumber - 1, question.hints.length - 1)] || "Revise o padrão e tente novamente." : null;
  return (
    <section className="phi-term" aria-labelledby="phi-term-titulo" data-phi-step={step}>
      <h2 className="phi-term__bar" id="phi-term-titulo">SETOR DE ENERGIA · MÓDULO PHI</h2>
      <StepTrack step={step} />
      {step === 2 && <p className="phi-term__notice" role="status"><strong>PADRÃO DECODIFICADO · BÔNUS AINDA BLOQUEADO</strong><span>O bônus só é liberado quando o módulo for acoplado ao Escudo Helios.</span></p>}
      <PulseScope decoded={step === 2} />

      <div className="phi-term__who" aria-live="polite">
        <CrtPortrait member={member} variant="mini" />
        <div>
          <span className="phi-term__label">Responde agora</span>
          <strong className="phi-term__name">{name}</strong>
          <span className="phi-term__meta">Tripulante {member?.order ?? "—"}{member?.isLeader ? " · líder" : ""} · a equipe discute, {name.split(/\s+/)[0] || "a pessoa escalada"} registra</span>
        </div>
      </div>

      <div className="phi-term__meta-row">
        <MissionCountdown timerKey={timerKey} durationSeconds={question.timeSeconds} paused={paused} finished={completed} onExpire={onExpire} />
        <p className="phi-term__status"><span>Tentativa</span><strong>{completed ? "✓ Concluída" : attempt === 1 ? "1ª" : `${attempt}ª · Revisão`}</strong></p>
      </div>

      <p className="phi-term__prompt"><MathText text={question.prompt} /></p>
      {question.formulaSpoken && <p className="sr-only">{question.formulaSpoken}</p>}
      <form onSubmit={onSubmit} className="phi-term__form">
        {question.responseType === "choice" && question.options
          ? (
            <fieldset className="phi-options">
              <legend className="sr-only">Alternativas</legend>
              {question.options.map((option, index) => (
                <label key={option} className={answer === option ? "phi-option is-selected" : "phi-option"}>
                  <input type="radio" name="answer" value={option} checked={answer === option} onChange={(event) => setAnswer(event.target.value)} disabled={completed} />
                  <span className="phi-option__mark" aria-hidden="true">{answer === option ? "▶" : " "}</span>
                  <span className="phi-option__letter" aria-hidden="true">{String.fromCharCode(65 + index)}</span>
                  <MathText text={choiceMathLabel(option, index)} />
                </label>
              ))}
            </fieldset>
          )
          : (
            <label className="phi-field"><span>Resposta de {name}</span>{question.responseType === "number"
              ? <NumericAnswerInput value={answer} onChange={setAnswer} ariaLabel={`Resposta numérica de ${name}`} placeholder="_" disabled={completed} />
              : <input inputMode="text" value={answer} onChange={(event) => setAnswer(event.target.value)} placeholder="_" disabled={completed} autoComplete="off" />}
            </label>
          )}
        <button className="phi-key" disabled={!answerReady || completed} type="submit">
          <span className="phi-key__lamp" aria-hidden="true" />
          <span>{completed ? "Etapa concluída" : step === 1 ? (attempt === 1 ? "Enviar decodificação" : `Reenviar · Tentativa ${attempt}`) : (attempt === 1 ? "Enviar acoplamento" : `Reenviar · Tentativa ${attempt}`)}</span>
        </button>
      </form>

      {wrong && (
        <div className="phi-term__fault" role="status">
          <p className="phi-term__fault-title">{timedOut ? "⏱ TEMPO ESGOTADO" : "✗ LEITURA NÃO VALIDADA · RECALCULE COM A EQUIPE"}</p>
          <ul>
            <li>Integridade do setor {signed(effect.integrityDelta)}</li>
            {effect.timeDeltaMs !== 0 && <li>Tempo da etapa {signed(Math.round(effect.timeDeltaMs / 1000))} s</li>}
          </ul>
          {hint && <p><MathText text={hint} /></p>}
          {timedOut && <p>O setor recebeu uma penalidade, mas a equipe ainda pode recalcular com apoio do mediador.</p>}
        </div>
      )}

      <p className="phi-term__roster"><strong>Escala automática:</strong> {participants.map((item) => `${item.order}. ${item.participant.name}${item.participant.id === selectedParticipant ? " ◀" : ""}`).join(" · ")}</p>
    </section>
  );
}

/** Demais setores: espera curta e específica enquanto Energia trabalha com o módulo. */
export function PhiWaitBlock({ step }: { step: 1 | 2 }) {
  return (
    <section className="scr-block scr-block--wait phi-wait" aria-labelledby="phi-espera-titulo">
      <div className="phi-wait__scope" aria-hidden="true">
        <svg viewBox="0 0 120 40" preserveAspectRatio="none"><path d="M0 30 H14 V10 H20 V30 H44 V10 H50 V30 H74 V10 H80 V30 H104 V10 H110 V30 H120" /></svg>
      </div>
      <p className="scr-kicker">Evento setorial · etapa {step} de 2 · {step === 1 ? "decodificar pulsos" : "acoplar ao Helios"}</p>
      <h2 id="phi-espera-titulo" className="phi-wait__title">ENERGIA INTEGRANDO TECNOLOGIA DE PHI · ACOMPANHE A TV</h2>
      <p className="scr-note">Só o Setor de Energia responde às duas etapas. Acompanhe a tela principal: A base depende dessa integração.</p>
    </section>
  );
}

/**
 * Confirmação temporária no terminal do setor que integrou o módulo. Derivada do evento do
 * domínio e do seu horário (pausas descontadas): uma recarga dentro da janela volta ao mesmo ponto.
 */
export function PhiIntegrationNotice({ state, sectorId }: { state: SessionState; sectorId: SectorId }) {
  const event = phiIntegrationEvent(state);
  const mine = event && (event.payload.sectorId ?? (event.actor.kind === "team" ? event.actor.sectorId : null)) === sectorId;
  const [, setTick] = useState(0);
  const elapsed = event && mine ? sceneElapsedMs(state, event.atMs, Date.now()) : Infinity;
  const visible = elapsed < PHI_TERMINAL_CONFIRM_MS;
  const running = visible && state.clock.status !== "paused";
  useEffect(() => {
    if (!running) return;
    const timer = window.setInterval(() => setTick((value) => value + 1), 500);
    return () => window.clearInterval(timer);
  }, [running]);
  if (!event || !visible) return null;
  const timeDelta = typeof event.payload.timeDeltaMs === "number" ? Math.round(event.payload.timeDeltaMs / 1000) : null;
  const shieldDelta = typeof event.payload.shieldDelta === "number" ? event.payload.shieldDelta : null;
  return (
    <section className="phi-term phi-done" role="status" aria-labelledby="phi-done-titulo" data-phi-integracao="visivel">
      <h2 className="phi-term__bar" id="phi-done-titulo">SETOR DE ENERGIA · MÓDULO PHI</h2>
      <div className="phi-done__charge" aria-hidden="true"><i style={{ animationDelay: `-${Math.round(elapsed)}ms` }} /></div>
      <p className="phi-done__title">INTEGRAÇÃO CONCLUÍDA</p>
      <div className="phi-done__bonus">
        {timeDelta !== null && <strong>{signed(timeDelta)} s</strong>}
        {shieldDelta !== null && <strong>ESCUDO {signed(shieldDelta)}</strong>}
      </div>
      <p className="phi-done__note">Módulo acoplado ao Escudo Helios. Acompanhe a TV.</p>
    </section>
  );
}
