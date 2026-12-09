import { SECTORS } from "../../../app/config";
import { SECTOR_IDS, type AuditEvent, type Phase, type ResourceKey, type SectorId, type SessionState } from "../../../domain";
import { RESOURCE_LABELS, sectorCrew, signed } from "../../team/terminal/crew";

/**
 * Efeitos de um instante no mapa (respostas, contato, decisão). A onda precursora pertence à
 * abertura (fase OPENING) e segue o relógio da sessão em `Opening.tsx`; ela nunca é efeito de evento.
 * Mesmo princípio do diretor sonoro: cada evento de auditoria tem uma chave estável,
 * o que já existia quando a tela abriu nunca anima, e a lista de vistos sobrevive à recarga.
 */

export function mapEventKey(state: SessionState, event: AuditEvent): string {
  return `${state.id}:${event.id}:${event.atMs}`;
}

export type AnswerResult = "correct" | "wrong" | "repeat" | "timeout";

export type MapEffect =
  | {
      key: string;
      kind: "answer";
      atMs: number;
      sectorId: SectorId;
      result: AnswerResult;
      participantName: string;
      /** Posto do astronauta visível que executa a ação (o próprio, ou ação coletiva se estiver fora de quadro). */
      actorSlot: number;
      offFrame: boolean;
      resource: ResourceKey | null;
      resourceValue: number | null;
      integrityDelta: number;
      timeDeltaMs: number;
    }
  | { key: string; kind: "contact"; atMs: number }
  | { key: string; kind: "transmission"; atMs: number }
  | { key: string; kind: "vote"; atMs: number; sectorId: SectorId }
  | { key: string; kind: "branch"; atMs: number; branch: "acolhido" | "recusado" }
  | { key: string; kind: "radar"; atMs: number; restored: boolean }
  | { key: string; kind: "diagnostic"; atMs: number; sectorId: SectorId };

/** Duração visual de cada efeito, em ms. Usada também pelos testes. */
export const EFFECT_MS: Record<MapEffect["kind"], number> = {
  answer: 5200,
  contact: 4000,
  transmission: 3000,
  vote: 3500,
  branch: 7000,
  radar: 3000,
  diagnostic: 4000,
};

function sectorOf(event: AuditEvent): SectorId | null {
  const value = event.payload.sectorId;
  if (typeof value === "string" && (SECTOR_IDS as readonly string[]).includes(value)) return value as SectorId;
  return event.actor.kind === "team" ? event.actor.sectorId : null;
}

/** Tradução de um evento de resposta para a cena: quem respondeu e qual astronauta age. */
export function answerEffect(state: SessionState, event: AuditEvent, key: string): MapEffect | null {
  const sectorId = sectorOf(event);
  const attemptId = event.payload.attemptId;
  if (!sectorId || typeof attemptId !== "string") return null;
  const record = state.responses[attemptId];
  const correct = event.payload.correct === true;
  const timeout = attemptId.startsWith("timeout-");
  const attemptNumber = record?.attemptNumber ?? 1;
  const result: AnswerResult = correct ? "correct" : timeout ? "timeout" : attemptNumber <= 1 ? "wrong" : "repeat";
  const crew = sectorCrew(state, sectorId);
  const visible = crew.filter((member) => member.visible);
  const ordered = [...visible.filter((member) => member.isLeader), ...visible.filter((member) => !member.isLeader)];
  const responder = record ? crew.find((member) => member.participant.id === record.participantId) : undefined;
  const ownSlot = responder ? ordered.findIndex((member) => member.participant.id === responder.participant.id) : -1;
  const offFrame = Boolean(responder && ownSlot < 0);
  const actorSlot = ownSlot >= 0 ? ownSlot : ordered.length > 0 ? ((responder?.order ?? 1) - 1) % ordered.length : 0;
  const resource = (event.payload.affectedResource as ResourceKey | undefined) ?? null;
  const resourceValue = typeof event.payload.resourceValue === "number" ? event.payload.resourceValue : null;
  return {
    key, kind: "answer", atMs: event.atMs, sectorId, result,
    participantName: responder?.participant.name ?? state.participants[record?.participantId ?? ""]?.name ?? "Tripulante",
    actorSlot, offFrame, resource, resourceValue,
    integrityDelta: typeof event.payload.integrityDelta === "number" ? event.payload.integrityDelta : 0,
    timeDeltaMs: typeof event.payload.timeDeltaMs === "number" ? event.payload.timeDeltaMs : 0,
  };
}

export function effectForEvent(state: SessionState, event: AuditEvent, key: string): MapEffect | null {
  const payload = event.payload;
  switch (event.type) {
    case "PHASE_ENTERED": {
      const phase = payload.phase as Phase;
      if (phase === "PHI_CONTACT") return { key, kind: "transmission", atMs: event.atMs };
      if (phase === "PHI_WELCOMED") return { key, kind: "branch", atMs: event.atMs, branch: "acolhido" };
      if (phase === "PHI_DENIED") return { key, kind: "branch", atMs: event.atMs, branch: "recusado" };
      return null;
    }
    case "RESPONSE_SUBMITTED":
      return answerEffect(state, event, key);
    case "CONTACT_ARMED":
      return { key, kind: "contact", atMs: event.atMs };
    case "VOTE_CAST": {
      const sectorId = sectorOf(event);
      return sectorId ? { key, kind: "vote", atMs: event.atMs, sectorId } : null;
    }
    case "RADAR_CHANGED":
      return { key, kind: "radar", atMs: event.atMs, restored: payload.restored === true };
    case "DIAGNOSTIC_COMPLETED": {
      const sectorId = sectorOf(event);
      return sectorId ? { key, kind: "diagnostic", atMs: event.atMs, sectorId } : null;
    }
    default:
      return null;
  }
}

export interface KeyValueStore {
  getItem(key: string): string | null;
  setItem(key: string, value: string): void;
}

const MAX_REMEMBERED = 400;

export class MapEventTracker {
  private readonly seen = new Set<string>();
  private readonly storageKey: string;

  constructor(initial: SessionState, private readonly storage: KeyValueStore | null, private readonly windowMs = 20_000) {
    this.storageKey = `hv:map:seen:${initial.id}`;
    if (storage) {
      try {
        const stored = JSON.parse(storage.getItem(this.storageKey) || "[]");
        if (Array.isArray(stored)) stored.forEach((key) => typeof key === "string" && this.seen.add(key));
      } catch {
        // Lista corrompida: a linha de base basta.
      }
    }
    // Linha de base: o que já aconteceu quando a tela abriu nunca anima.
    initial.events.forEach((event) => this.seen.add(mapEventKey(initial, event)));
    this.persist();
  }

  private persist(): void {
    if (!this.storage) return;
    try {
      this.storage.setItem(this.storageKey, JSON.stringify([...this.seen].slice(-MAX_REMEMBERED)));
    } catch {
      // Sem armazenamento: a deduplicação vale enquanto a tela estiver aberta.
    }
  }

  /** Efeitos novos desde a última chamada. Cada evento sai uma única vez. */
  track(state: SessionState, nowMs: number): MapEffect[] {
    const effects: MapEffect[] = [];
    let changed = false;
    for (const event of state.events) {
      const key = mapEventKey(state, event);
      if (this.seen.has(key)) continue;
      this.seen.add(key);
      changed = true;
      if (event.atMs < nowMs - this.windowMs) continue;
      const effect = effectForEvent(state, event, key);
      if (effect) effects.push(effect);
    }
    if (changed) this.persist();
    return effects;
  }
}

/* ---------------------------------------------------------------- diário da base */

const PHASE_LINES: Partial<Record<Phase, string>> = {
  SETUP: "Estação em preparação",
  WARMUP: "Orientações e credenciamento",
  OPENING: "Abertura: rotina da Base Horizonte",
  DIAGNOSTIC: "Missão 1 iniciada · relógio da missão em contagem",
  CONTACT_ARMED: "Radar: objeto não identificado se aproxima",
  PHI_CONTACT: "Transmissão externa recebida",
  VOTING: "Votação dos setores aberta",
  HIPATIA: "Empate · Protocolo Hipátia",
  PHI_WELCOMED: "Épsilon-21 acoplada · quarentena ativada",
  PHI_DENIED: "Entrada negada · impacto externo no casco",
  STABILIZATION: "Frente da tempestade chegou",
  INTEGRATION: "Integração dos setores",
  FORMALIZATION: "Formalização",
  APPRECIATION: "Apreciação",
  RESULTS: "Relatório final",
  FINISHED: "Missão encerrada",
};

export interface LogLine {
  key: string;
  atMs: number;
  text: string;
  tone: "info" | "ok" | "warn" | "crit";
  sectorId: SectorId | null;
}

function logLine(state: SessionState, event: AuditEvent): LogLine | null {
  const key = mapEventKey(state, event);
  const payload = event.payload;
  const sectorId = sectorOf(event);
  const sector = sectorId ? SECTORS[sectorId].name : "";
  switch (event.type) {
    case "PHASE_ENTERED": {
      const text = PHASE_LINES[payload.phase as Phase];
      return text ? { key, atMs: event.atMs, text, tone: payload.phase === "PHI_DENIED" ? "crit" : "info", sectorId: null } : null;
    }
    case "RESPONSE_SUBMITTED": {
      const record = state.responses[String(payload.attemptId)];
      const who = record ? state.participants[record.participantId]?.name ?? "Tripulante" : "Tripulante";
      const resource = payload.affectedResource as ResourceKey | undefined;
      const value = typeof payload.resourceValue === "number" ? payload.resourceValue : null;
      const tail = resource && value !== null ? ` · ${RESOURCE_LABELS[resource]} ${value}%` : "";
      if (payload.correct === true) return { key, atMs: event.atMs, text: `${sector} · ${who}: Reparo concluído${tail}`, tone: "ok", sectorId };
      const timeout = String(payload.attemptId).startsWith("timeout-");
      const seconds = typeof payload.timeDeltaMs === "number" ? Math.round(payload.timeDeltaMs / 1000) : 0;
      const label = timeout ? "Tempo esgotado" : (record?.attemptNumber ?? 1) <= 1 ? "Reparo falhou" : "Nova falha · Emergência";
      return { key, atMs: event.atMs, text: `${sector} · ${who}: ${label} · ${signed(seconds)} s${tail}`, tone: timeout || (record?.attemptNumber ?? 1) > 1 ? "crit" : "warn", sectorId };
    }
    case "OPENING_SKIPPED":
      return { key, atMs: event.atMs, text: "Comando pulou a abertura", tone: "info", sectorId: null };
    case "OPENING_RESTARTED":
      return { key, atMs: event.atMs, text: "Comando reiniciou a abertura", tone: "info", sectorId: null };
    case "DIAGNOSTIC_COMPLETED":
      return { key, atMs: event.atMs, text: `${sector}: Diagnóstico concluído`, tone: "ok", sectorId };
    case "DIAGNOSTICS_ALL_COMPLETED":
      return { key, atMs: event.atMs, text: "Todos os setores concluíram as tarefas iniciais · Nova varredura em 10 s", tone: "ok", sectorId: null };
    case "RADAR_CHANGED":
      return { key, atMs: event.atMs, text: payload.restored === true ? "Radar restabelecido" : "Radar fora do ar", tone: payload.restored === true ? "ok" : "warn", sectorId: null };
    case "VOTE_CAST":
      return { key, atMs: event.atMs, text: `${sector}: Voto registrado`, tone: "info", sectorId };
    case "GLOBAL_PAUSED":
      return { key, atMs: event.atMs, text: "Pausa pedagógica", tone: "info", sectorId: null };
    case "GLOBAL_RESUMED":
      return { key, atMs: event.atMs, text: "Missão retomada", tone: "info", sectorId: null };
    case "RESOURCE_ADJUSTED": {
      const resource = payload.resource as ResourceKey;
      return { key, atMs: event.atMs, text: `Comando ajustou ${RESOURCE_LABELS[resource] ?? resource}: ${payload.value}%`, tone: "info", sectorId: null };
    }
    case "PHI_TECHNOLOGY_INTEGRATED":
      return { key, atMs: event.atMs, text: `Energia integrou a tecnologia de Phi · +120 s · Escudo ${payload.shield}%`, tone: "ok", sectorId: "energy" };
    case "LEADER_TRANSFERRED":
      return { key, atMs: event.atMs, text: `${sector}: Liderança transferida`, tone: "info", sectorId };
    default:
      return null;
  }
}

/** Últimas linhas do diário, da mais recente para a mais antiga. Derivado do estado (não anima). */
export function recentLog(state: SessionState, limit = 4, sectorId?: SectorId): LogLine[] {
  const lines: LogLine[] = [];
  for (let index = state.events.length - 1; index >= 0 && lines.length < limit; index -= 1) {
    const line = logLine(state, state.events[index]);
    if (line && (!sectorId || line.sectorId === sectorId)) lines.push(line);
  }
  return lines;
}
