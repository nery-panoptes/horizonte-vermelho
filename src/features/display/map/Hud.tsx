import type { ReactNode } from "react";
import { PHASE_LABELS, SECTORS } from "../../../app/config";
import { activeNarrativeEvent, eventCompleted, narrativeQueue, type NarrativeEvent } from "../../../app/narrativeEvents";
import { OPENING_VISUAL } from "../../../app/opening";
import { Clock } from "../../../components/Clock";
import { MissionBrand } from "../../../components/MissionBrand";
import { completedDiagnostics, SECTOR_IDS, type ResourceKey, type SectorId, type SessionState } from "../../../domain";
import { RESOURCE_LABELS, sectorCrew, signed } from "../../team/terminal/crew";
import { STATIONS, type ZoneId } from "./layout";
import { recentLog, type MapEffect } from "./mapEvents";
import { CRITICAL_FLOOR, PHI_ART_URL, phiStage, stormStage, type ZoneView } from "./mapState";
import { openingLogLines, openingStormLine } from "./Opening";

const RESOURCE_ORDER: ResourceKey[] = ["oxygen", "energy", "biohabitat", "hull", "contamination", "shield"];
const RESOURCE_ICON: Record<ResourceKey, string> = { oxygen: "O₂", energy: "⚡", biohabitat: "◉", hull: "⬢", contamination: "☣", shield: "⛉" };

/** Mesmos limiares do relatório (piso 25 em O₂, energia, biohabitat e casco) e do alarme (contaminação ≥ 75). */
export function resourceCritical(key: ResourceKey, value: number): boolean {
  if (key === "shield") return false;
  return key === "contamination" ? value >= 100 - CRITICAL_FLOOR : value <= CRITICAL_FLOOR;
}

function Gauge({ resource, value }: { resource: ResourceKey; value: number }) {
  const critical = resourceCritical(resource, value);
  return (
    <div className={`hud-gauge hud-gauge--${resource}${critical ? " is-critical" : ""}`} role="meter" aria-valuemin={0} aria-valuemax={100} aria-valuenow={value} aria-label={`${RESOURCE_LABELS[resource]} ${value}%${critical ? ", crítico" : ""}`}>
      <span className="hud-gauge__icon" aria-hidden="true">{RESOURCE_ICON[resource]}</span>
      <span className="hud-gauge__name">{RESOURCE_LABELS[resource]}</span>
      <strong className="hud-gauge__value">{value}%</strong>
      <span className="hud-gauge__track" aria-hidden="true"><span className="hud-gauge__fill" style={{ width: `${Math.max(0, Math.min(100, value))}%` }} /></span>
      {critical && <span className="hud-gauge__flag">⚠ crítico</span>}
    </div>
  );
}

function stormLine(state: SessionState): string {
  const stage = stormStage(state.phase);
  const shield = state.resources.shield;
  if (stage === "prevista") return "Tempestade prevista · escudo Helios pronto";
  if (stage === "desfecho") return "Tempestade em dissipação";
  if (stage === "frente") return shield > 0 ? `Frente da tempestade · escudo ${shield}%` : "Frente da tempestade · escudo indisponível";
  return shield > 0 ? `Após a onda precursora · escudo ${shield}%` : "Após a onda precursora · escudo indisponível";
}

const RESULT_TEXT: Record<string, string> = { correct: "REPARO CONCLUÍDO", wrong: "REPARO NÃO VALIDADO", repeat: "FALHA RECORRENTE", timeout: "TEMPO ESGOTADO" };

interface StorySpotlightCopy {
  kicker: string;
  title: string;
  directive: string;
}

/**
 * Chamadas públicas da TV. O enunciado matemático continua somente no terminal do setor;
 * a tela principal informa, em linguagem operacional, o que está acontecendo na base.
 */
const EVENT_SPOTLIGHT: Record<NarrativeEvent["id"], StorySpotlightCopy> = {
  "EVENT:COMMS-RADAR": { kicker: "ALERTA DE RADAR", title: "NAVE NÃO IDENTIFICADA DETECTADA", directive: "Comunicação e Navegação está calculando a trajetória do objeto." },
  "EVENT:COMMS-TRANSLATE": { kicker: "TRANSMISSÃO EXTERNA", title: "MENSAGEM DESCONHECIDA RECEBIDA", directive: "Comunicação e Navegação está decodificando o sinal de Phi." },
  "EVENT:BIO-SCAN": { kicker: "ALERTA BIOLÓGICO", title: "CONTAMINAÇÃO EXTRATERRESTRE DETECTADA", directive: "Biohabitat está mapeando a expansão dos microrganismos." },
  "EVENT:LIFE-QUARANTINE": { kicker: "PROTOCOLO DE QUARENTENA", title: "SUPORTE À VIDA ESTÁ SELANDO A DOCA", directive: "A pressão precisa ser estabilizada antes que a contaminação alcance a base." },
  "EVENT:BIO-NEUTRALIZE": { kicker: "DESCONTAMINAÇÃO EM ANDAMENTO", title: "BIOHABITAT ESTÁ NEUTRALIZANDO O AMBIENTE", directive: "O setor está calculando a progressão do agente neutralizante." },
  "EVENT:ENERGY-PHI": { kicker: "TECNOLOGIA EXTRATERRESTRE", title: "ENERGIA ESTÁ DECODIFICANDO O MÓDULO DE PHI", directive: "Os pulsos precisam ser compreendidos antes da conexão ao Escudo Helios." },
  "EVENT:ENERGY-SHIELD": { kicker: "ACOPLAMENTO AO ESCUDO", title: "ENERGIA ESTÁ CONECTANDO O MÓDULO AO HELIOS", directive: "A carga alienígena está sendo convertida para os emissores da base." },
  "EVENT:LIFE-FILTER": { kicker: "FILTRAGEM DE EMERGÊNCIA", title: "SUPORTE À VIDA ESTÁ LIMPANDO OS DUTOS", directive: "Os filtros precisam impedir que partículas alcancem as áreas habitáveis." },
  "EVENT:BIO-IMPACT": { kicker: "IMPACTO NA DOCA", title: "BIOHABITAT ESTÁ ANALISANDO RESÍDUOS EXTERNOS", directive: "O material desconhecido precisa ser isolado dos cultivos." },
  "EVENT:LIFE-BREACH": { kicker: "RUPTURA NO CASCO", title: "SUPORTE À VIDA ESTÁ CONTENDO A PERDA DE ATMOSFERA", directive: "A sequência correta de pressão precisa vedar a ruptura." },
  "EVENT:ENERGY-REROUTE": { kicker: "REDE ELÉTRICA DANIFICADA", title: "ENERGIA ESTÁ REDIRECIONANDO A REDE", directive: "Os circuitos sobreviventes precisam alimentar os setores essenciais." },
  "EVENT:BIO-DECON": { kicker: "RISCO AOS CULTIVOS", title: "BIOHABITAT ESTÁ DESCONTAMINANDO A DOCA", directive: "O agente de limpeza precisa cobrir as superfícies atingidas." },
  "EVENT:LIFE-OXYGEN": { kicker: "RESERVA ATMOSFÉRICA BAIXA", title: "SUPORTE À VIDA ESTÁ RECUPERANDO O OXIGÊNIO", directive: "A reposição precisa alcançar níveis seguros antes da tempestade." },
  "EVENT:ENERGY-SHIELD-DENY": { kicker: "RECARGA EMERGENCIAL", title: "ENERGIA ESTÁ REATIVANDO O ESCUDO HELIOS", directive: "Os emissores precisam atingir carga operacional sem o módulo de Phi." },
};

function StorySpotlight({ announcementKey, copy, sectorId }: { announcementKey: string; copy: StorySpotlightCopy; sectorId?: SectorId }) {
  return (
    <section className={`story-spotlight story-spotlight--${sectorId ?? "system"}`} role="alert" aria-live="assertive" aria-atomic="true" data-announcement={announcementKey}>
      <div className="story-spotlight__scan" aria-hidden="true" />
      <div className="story-spotlight__frame">
        <p className="story-spotlight__kicker"><span aria-hidden="true">⚠</span> {copy.kicker}</p>
        <h2>{copy.title}</h2>
        <p className="story-spotlight__directive">{copy.directive}</p>
        <p className="story-spotlight__sector">{sectorId ? `SETOR RESPONSÁVEL · ${SECTORS[sectorId].name}` : "ATENÇÃO DE TODA A TRIPULAÇÃO"}</p>
      </div>
    </section>
  );
}

/**
 * Feed de respostas: uma linha de terminal acoplada ao diário (canto inferior direito), fora do mapa.
 * Só o essencial, nesta ordem: setor · tripulante · resultado · efeito.
 */
function AnswerToast({ effect }: { effect: Extract<MapEffect, { kind: "answer" }> }) {
  const tone = effect.result === "correct" ? "ok" : effect.result === "wrong" ? "warn" : "crit";
  const resource = effect.resource && effect.resourceValue !== null ? `${RESOURCE_LABELS[effect.resource]} ${effect.resourceValue}%` : null;
  const hasEffect = effect.timeDeltaMs !== 0 || effect.integrityDelta !== 0 || resource;
  return (
    <div className={`hud-toast hud-toast--${tone}`} role="status">
      <span className="hud-toast__sector" style={{ borderColor: `var(--sector-${effect.sectorId})` }}>{SECTORS[effect.sectorId].symbol} {SECTORS[effect.sectorId].name}</span>
      <strong className="hud-toast__crew">{effect.participantName}{effect.offFrame && <small className="hud-toast__note"> · Fora de quadro</small>}</strong>
      <span className="hud-toast__result">{RESULT_TEXT[effect.result]}</span>
      {hasEffect && (
        <span className="hud-toast__effect">
          {effect.timeDeltaMs !== 0 && <span className="hud-toast__loss">{signed(Math.round(effect.timeDeltaMs / 1000))} s</span>}
          {effect.integrityDelta !== 0 && <span className={effect.integrityDelta < 0 ? "hud-toast__loss" : "hud-toast__gain"}>Integridade {signed(effect.integrityDelta)}</span>}
          {resource && <span>{resource}</span>}
        </span>
      )}
    </div>
  );
}

export function NarrativeEventOverlay({ state }: { state: SessionState }) {
  const event = activeNarrativeEvent(state);
  const queue = narrativeQueue(state);
  const completed = queue.filter((item) => eventCompleted(state, item.id)).length;
  const welcomed = state.phase === "PHI_WELCOMED";
  const technologyHandoff = event?.id === "EVENT:ENERGY-PHI";
  const technologyCoupling = event?.id === "EVENT:ENERGY-SHIELD";
  const technologyIntegrated = Object.values(state.responses).some((response) => response.missionId === "EVENT:ENERGY-SHIELD" && response.correct);
  const contactEvent = event?.id === "EVENT:COMMS-RADAR" || event?.id === "EVENT:COMMS-TRANSLATE";
  const translationComplete = state.phase === "PHI_CONTACT" && eventCompleted(state, "EVENT:COMMS-TRANSLATE");
  const diagnosticsReady = state.phase === "DIAGNOSTIC" && completedDiagnostics(state) === SECTOR_IDS.length;
  const announcement: { key: string; copy: StorySpotlightCopy; sectorId?: SectorId } | null = diagnosticsReady
    ? { key: "diagnostics-ready", copy: { kicker: "DIAGNÓSTICOS CONCLUÍDOS", title: "TODOS OS SETORES CONFIRMARAM A PRIMEIRA RODADA", directive: "O relógio foi congelado. Uma nova varredura começará em 10 segundos." } satisfies StorySpotlightCopy }
    : translationComplete
      ? { key: "phi-read-aloud", sectorId: "communications" as const, copy: { kicker: "MENSAGEM DECODIFICADA", title: "SETOR ROXO, LEIA O COMUNICADO DE PHI", directive: "A votação permanece fechada até a leitura pública da mensagem." } satisfies StorySpotlightCopy }
      : event
        ? { key: event.id, sectorId: event.sectorId, copy: EVENT_SPOTLIGHT[event.id] }
        : state.phase === "VOTING"
          ? { key: "voting-open", copy: { kicker: "DECISÃO COLETIVA", title: "VOTAÇÃO DOS SETORES ABERTA", directive: "Cada Líder deve registrar uma única decisão coletiva do seu setor." } satisfies StorySpotlightCopy }
          : state.phase === "HIPATIA"
            ? { key: "hipatia-open", copy: { kicker: "EMPATE DETECTADO", title: "PROTOCOLO HIPÁTIA ATIVADO", directive: "A base precisa resolver a missão coletiva antes de votar novamente." } satisfies StorySpotlightCopy }
            : null;
  const spotlight = announcement
    ? <StorySpotlight key={announcement.key} announcementKey={announcement.key} copy={announcement.copy} sectorId={announcement.sectorId} />
    : null;
  if (diagnosticsReady) {
    return (
      <>
        {spotlight}
        <aside className="story-alert story-alert--all-clear" aria-live="assertive">
          <div className="story-alert__beacon" aria-hidden="true"><span /><span /><span /></div>
          <div className="story-alert__copy">
            <div className="story-alert__head">
              <p className="story-alert__kicker">PRIMEIRA RODADA CONCLUÍDA · TEMPO CONGELADO</p>
              <h2>Todos os setores concluíram suas tarefas iniciais</h2>
            </div>
            <p className="story-alert__directive">A Base Horizonte está consolidando os quatro diagnósticos. Nova varredura em 10 segundos.</p>
          </div>
          <div className="story-alert__progress"><span>10 s</span><small>Até a varredura</small></div>
        </aside>
      </>
    );
  }
  if (!event && !welcomed && !translationComplete) return spotlight;
  return (
    <>
      {spotlight}
      <aside className={`story-alert story-alert--${welcomed ? "bio" : event?.sectorId ?? "system"}${contactEvent || translationComplete ? " story-alert--contact" : ""}`} aria-live="assertive">
        <div className="story-alert__beacon" aria-hidden="true"><span /><span /><span /></div>
        <div className="story-alert__copy">
          <div className="story-alert__head">
            <p className="story-alert__kicker">{translationComplete ? "MENSAGEM DECODIFICADA · LEITURA PÚBLICA" : contactEvent ? "CONTATO PRIORITÁRIO · TEMPO CONGELADO" : welcomed ? "PROTOCOLO DE SEGURANÇA BIOLÓGICA" : technologyHandoff ? "CONTAMINAÇÃO CONTROLADA · TRANSFERÊNCIA AUTORIZADA" : "EVENTO NARRATIVO · RESPONSABILIDADE SETORIAL"}</p>
            <h2>{translationComplete ? "Líder do setor roxo, leia a mensagem de Phi em voz alta" : event?.title ?? "Contaminação extraterrestre detectada"}</h2>
          </div>
          {welcomed && <p className="story-alert__phi"><strong>PHI:</strong> “Eu não sabia que minha biologia reagiria assim. Sinto muito. Minha tecnologia permanecerá lacrada até que a contenção seja concluída.”</p>}
          {technologyHandoff && <p className="story-alert__phi"><strong>PHI:</strong> “A contenção está estável. Entrego meu módulo ao Setor de Energia. Compreendam seus pulsos e adaptem-no ao Escudo Helios.”</p>}
          {technologyCoupling && <p className="story-alert__phi"><strong>MÓDULO DECODIFICADO:</strong> Falta converter os pulsos alienígenas em carga segura para o Escudo Helios.</p>}
          {technologyIntegrated && event?.id === "EVENT:LIFE-FILTER" && <p className="story-alert__phi"><strong>TECNOLOGIA DE PHI INTEGRADA:</strong> +120 s de operação · +25 de Escudo Helios.</p>}
          {contactEvent && <p className="story-alert__directive">{event.briefing}</p>}
          {translationComplete && <p className="story-alert__directive">A votação permanece fechada até o término da leitura. Todos os setores devem acompanhar a tela principal.</p>}
          {event && <p><strong>SETOR RESPONSÁVEL:</strong> {SECTORS[event.sectorId].name} · Os demais setores aguardam e acompanham.</p>}
        </div>
        <div className="story-alert__progress"><span>{translationComplete ? "VOZ" : completed}</span><small>{translationComplete ? "Do Líder" : "Eventos resolvidos"}</small></div>
      </aside>
    </>
  );
}

export function MapHud({ state, effects, economy, listOpen, onToggleEconomy, onToggleList, focused, openingMs = null, participantCount = 0 }: {
  state: SessionState;
  /** Instante da abertura (fase OPENING); fora dela, `null`. */
  openingMs?: number | null;
  participantCount?: number;
  effects: MapEffect[];
  economy: boolean;
  listOpen: boolean;
  onToggleEconomy: () => void;
  onToggleList: () => void;
  focused: boolean;
}) {
  // Na abertura, o diário narra as cenas na ordem causal (e o leitor de tela as recebe nessa ordem).
  const log = openingMs !== null ? openingLogLines(openingMs, 4, participantCount) : recentLog(state, 4).map((line) => ({ key: line.key, label: new Date(line.atMs).toLocaleTimeString("pt-BR", { hour: "2-digit", minute: "2-digit" }), text: line.text, tone: line.tone }));
  const stormClass = openingMs !== null ? (openingMs < OPENING_VISUAL.impact ? "prevista" : "emergencia") : stormStage(state.phase);
  const answer = [...effects].reverse().find((effect): effect is Extract<MapEffect, { kind: "answer" }> => effect.kind === "answer");
  const diagnosticsReady = state.phase === "DIAGNOSTIC" && completedDiagnostics(state) === SECTOR_IDS.length;
  return (
    <>
      <header className="hud-top">
        <MissionBrand variant="emblem" className="hud-brand" />
        <div className="hud-phase">
          <p className="hud-eyebrow">{state.phase === "WARMUP" ? "Credenciamento da tripulação" : "Base Horizonte · Marte"}</p>
          <h1>{PHASE_LABELS[state.phase]}</h1>
        </div>
        <div className="hud-clock">{diagnosticsReady || ["CONTACT_ARMED", "PHI_CONTACT"].includes(state.phase)
          ? <div className="hud-contact-hold" role="status"><span>{diagnosticsReady ? "Setores confirmados" : "Contato prioritário"}</span><strong>{diagnosticsReady ? "Nova varredura em 10 s" : "Tempo congelado"}</strong></div>
          : <Clock state={state} />}</div>
        <div className="hud-status">
          <p className={`hud-storm hud-storm--${stormClass}`}><span aria-hidden="true">≋</span> {openingMs !== null ? openingStormLine(openingMs) : stormLine(state)}</p>
          <div className="hud-buttons">
            <button type="button" className="hud-button" onClick={onToggleList} aria-pressed={listOpen}><kbd>L</kbd> Lista de áreas</button>
            <button type="button" className="hud-button" onClick={onToggleEconomy} aria-pressed={economy}><kbd>E</kbd> Modo econômico{economy ? " · ligado" : ""}</button>
          </div>
        </div>
      </header>
      <footer className={`hud-bottom${focused ? " hud-bottom--focused" : ""}`}>
        <section className="hud-gauges" aria-label="Recursos globais">
          {RESOURCE_ORDER.map((resource) => <Gauge key={resource} resource={resource} value={state.resources[resource]} />)}
        </section>
        <div className="hud-feed">
          {answer && <AnswerToast key={answer.key} effect={answer} />}
          <section className="hud-log" aria-label="Diário da base" aria-live="polite">
            {log.length === 0 ? <p className="hud-log__empty">Aguardando o início da missão.</p> : log.map((line) => (
              <p key={line.key} className={`hud-log__line hud-log__line--${line.tone}`}>
                <time>{line.label}</time>
                <span>{line.text}</span>
              </p>
            ))}
          </section>
        </div>
        <p className="hud-hint">Rodinha: zoom · Arrastar: mover · <kbd>Tab</kbd>/<kbd>←</kbd><kbd>→</kbd> Escolher área · <kbd>Esc</kbd> Visão geral</p>
      </footer>
    </>
  );
}

/* ------------------------------------------------------------------ foco por sala */

export function FocusPanel({ state, view, onClose, onStep }: { state: SessionState; view: ZoneView; onClose: () => void; onStep: (delta: number) => void }) {
  const sector = (SECTOR_IDS as readonly string[]).includes(view.id) ? (view.id as SectorId) : null;
  const crew = sector ? sectorCrew(state, sector) : [];
  const log = sector ? recentLog(state, 4, sector) : recentLog(state, 3);
  const resource = view.resource;
  return (
    <aside className={`focus-panel${sector ? ` focus-panel--${sector}` : ""}`} aria-label={`Foco: ${view.name}`}>
      <div className="focus-panel__head">
        <p className="hud-eyebrow">{sector ? SECTORS[sector].role : "Área de apoio"}</p>
        <h2>{view.name}</h2>
        <p className={`focus-status focus-status--${view.status}`}><span aria-hidden="true">{view.symbol}</span> {view.statusLabel}</p>
      </div>
      <dl className="focus-facts">
        <div><dt>Situação</dt><dd>{view.detail}</dd></div>
        <div><dt>Missão atual</dt><dd>{view.task}</dd></div>
        {resource && <div><dt>Recurso</dt><dd><Gauge resource={resource} value={state.resources[resource]} /></dd></div>}
      </dl>
      {sector && (
        <section className="focus-crew" aria-label="Equipe">
          <h3>Equipe · {crew.length} de 7</h3>
          {crew.length === 0 && <p className="muted">Nenhum tripulante cadastrado neste setor.</p>}
          <ol>
            {crew.map((member, index) => (
              <li key={member.participant.id} className={member.visible ? "" : "is-offframe"}>
                {member.portraitUrl ? <img src={member.portraitUrl} alt="" width={64} height={64} /> : <span className="focus-crew__ph" aria-hidden="true">+</span>}
                <span className="focus-crew__name">{member.participant.name}</span>
                <span className="focus-crew__role">{member.isLeader ? "★ Líder · " : ""}{member.visible ? STATIONS[sector][index]?.task ?? "No posto" : "Fora de quadro · Ação coletiva"}</span>
              </li>
            ))}
          </ol>
        </section>
      )}
      {!sector && <p className="focus-team">{view.team}</p>}
      {view.id === "enfermaria" && phiStage(state) === "acolhido" && <PhiFrame src={PHI_ART_URL} crop="acolhido" width={360} alt="Phi na quarentena, após a entrada autorizada" />}
      {view.id === "doca" && phiStage(state) === "recusado" && <PhiFrame src={PHI_ART_URL} crop="negado" width={360} alt="Phi com a transmissão se degradando, após a entrada negada" />}
      <section className="focus-log" aria-label="Eventos recentes">
        <h3>Eventos recentes</h3>
        {log.length === 0 ? <p className="muted">Sem eventos nesta área.</p> : log.map((line) => <p key={line.key} className={`hud-log__line hud-log__line--${line.tone}`}>{line.text}</p>)}
      </section>
      <div className="focus-actions">
        <button type="button" className="hud-button" onClick={() => onStep(-1)}><kbd>←</kbd> Anterior</button>
        <button type="button" className="hud-button hud-button--primary" onClick={onClose}><kbd>Esc</kbd> Visão geral</button>
        <button type="button" className="hud-button" onClick={() => onStep(1)}>Próxima <kbd>→</kbd></button>
      </div>
    </aside>
  );
}

export function ZoneTooltip({ view, at }: { view: ZoneView; at: [number, number] }) {
  return (
    <div className="zone-tooltip" style={{ left: at[0], top: at[1] }} role="tooltip">
      <strong>{view.name}</strong>
      <span className={`focus-status focus-status--${view.status}`}>{view.symbol} {view.statusLabel}</span>
      <span>{view.team}</span>
      <span>{view.task}</span>
      <em>Enter ou clique para aproximar</em>
    </div>
  );
}

/** Lista textual das áreas (sempre disponível para leitor de tela; visível com L). */
export function RoomList({ views, visible, onPick }: { views: ZoneView[]; visible: boolean; onPick: (zone: ZoneId) => void }) {
  return (
    <section className={visible ? "room-list" : "room-list sr-only"} aria-label="Áreas da Base Horizonte">
      <h2>Áreas da base</h2>
      <ul>
        {views.map((view) => (
          <li key={view.id}>
            <button type="button" onClick={() => onPick(view.id)} tabIndex={visible ? 0 : -1}>
              <strong>{view.name}</strong>: {view.symbol} {view.statusLabel}. {view.detail}. {view.team}. {view.task}.
            </button>
          </li>
        ))}
      </ul>
    </section>
  );
}

export function TvPauseFrame({ state }: { state: SessionState }) {
  if (state.clock.status !== "paused") return null;
  return (
    <div className="tv-pause" role="dialog" aria-modal="false" aria-labelledby="tv-pause-title">
      <div className="tv-pause__card">
        <span className="tv-pause__icon" aria-hidden="true">Ⅱ</span>
        <p className="hud-eyebrow">Todos os relógios congelados</p>
        <h2 id="tv-pause-title">Pausa Pedagógica</h2>
        <p className="tv-pause__lead">Nada foi perdido. A base aguarda a mediação.</p>
        {state.pause?.reason && <p className="tv-pause__reason">{state.pause.reason}</p>}
        <p className="tv-pause__note">Respostas em andamento, recursos e tempo restante estão preservados.</p>
      </div>
    </div>
  );
}

/**
 * Recortes da prancha aprovada de Phi (3840 × 2160). A arte não é alterada: só enquadrada.
 * contato = painel 2 (primeiro contato), abrigo = painel 3 (pedido de abrigo),
 * acolhido = painel 4 (entrada autorizada), negado = painel 5 (entrada negada), corpo = traje de sobrevivência.
 */
export const PHI_CROPS = {
  contato: { x: 850, y: 362, w: 620, h: 656 },
  abrigo: { x: 1590, y: 362, w: 620, h: 656 },
  acolhido: { x: 2329, y: 362, w: 620, h: 656 },
  negado: { x: 3068, y: 362, w: 620, h: 656 },
  corpo: { x: 410, y: 1425, w: 190, h: 610 },
} as const;

export function PhiFrame({ src, crop, width, alt }: { src: string; crop: keyof typeof PHI_CROPS; width: number; alt: string }) {
  const box = PHI_CROPS[crop];
  const k = width / box.w;
  return (
    <div className="phi-frame" style={{ width, height: Math.round(box.h * k) }} role="img" aria-label={alt}>
      <img src={src} alt="" style={{ width: 3840 * k, height: 2160 * k, left: -box.x * k, top: -box.y * k }} />
    </div>
  );
}

/** Painel de transmissão externa (Phi) sobre o alojamento vazio durante o contato. */
export function TransmissionPanel({ state, phiArt, children }: { state: SessionState; phiArt: string; children: ReactNode }) {
  const phi = phiStage(state);
  const translated = eventCompleted(state, "EVENT:COMMS-TRANSLATE");
  // A mensagem completa pertence somente ao primeiro contato. Depois que a
  // votação começa, ela deixa de ocupar o mapa (o estado da decisão já aparece
  // nos painéis próprios da TV e dos setores).
  if (phi !== "aproximacao") return null;
  return (
    <section className="tx-panel" role="status" aria-label="Transmissão externa de Phi">
      <PhiFrame src={phiArt} crop="contato" width={250} alt="Phi na transmissão" />
      <div className="tx-panel__body">
        <p className="hud-eyebrow">Canal externo prioritário · Nave Épsilon-21</p>
        <h2>{translated ? "Mensagem decodificada · leitura pública" : "Sinal de socorro em decodificação"}</h2>
        {children}
        {translated && <p className="tx-panel__read"><strong>Comunicação e Navegação:</strong> Leia esta mensagem em voz alta. A decisão coletiva será aberta pelo administrador após a leitura.</p>}
      </div>
    </section>
  );
}
