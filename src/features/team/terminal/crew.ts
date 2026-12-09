import { MAX_REGISTERED_PARTICIPANTS_PER_SECTOR, MAX_VISIBLE_CREW_PER_SECTOR, type Participant, type ResourceKey, type SectorId, type SessionState } from "../../../domain";
import { CREW_BANK, type CrewBankSector, type CrewIdentity } from "./crewBank";

/** Prefixo dos códigos do banco de astronautas para cada setor do domínio. */
export const SECTOR_BANK: Record<SectorId, CrewBankSector> = {
  life_support: "vida",
  energy: "energia",
  biohabitat: "bio",
  communications: "com",
};

/**
 * Identidades institucionais fixas da liderança aprovadas para estes setores.
 * A identidade acompanha o posto de Líder, inclusive após uma transferência.
 */
export const FIXED_LEADER_IDENTITY: Partial<Record<SectorId, string>> = {
  energy: "energia-03",
  communications: "com-03",
};

export interface CrewMember {
  participant: Participant;
  /** Posição no cadastro do setor, a partir de 1 (ordem de entrada). */
  order: number;
  isLeader: boolean;
  /** Aparece no mapa. A liderança sempre aparece; do 6º cadastrado em diante, só fora de quadro. */
  visible: boolean;
  /** Identidade visual do banco aprovado; `null` para quem está fora de quadro. */
  identity: CrewIdentity | null;
  portraitUrl: string | null;
  portraitAlt: string;
}

function fnv1a(value: string): number {
  let hash = 0x811c9dc5;
  for (let index = 0; index < value.length; index += 1) {
    hash ^= value.charCodeAt(index);
    hash = Math.imul(hash, 0x01000193) >>> 0;
  }
  return hash;
}

export function portraitUrl(code: string, leader: boolean): string {
  const base = (import.meta.env?.BASE_URL as string | undefined) ?? "/";
  return `${base}crew/${code}/${leader ? "retrato_lider" : "retrato"}.svg`;
}

/**
 * Tripulação ativa do setor com a identidade visual de cada pessoa.
 *
 * Escolha determinística: depende só da sessão, do setor e do identificador do participante,
 * que ficam no estado sincronizado. Recarregar a página ou trocar de aba devolve as mesmas
 * identidades. A liderança é atendida primeiro; os demais seguem a ordem de cadastro e, em caso
 * de colisão, ocupam a próxima identidade livre do setor.
 */
export function sectorCrew(state: SessionState, sectorId: SectorId): CrewMember[] {
  const sector = state.sectors[sectorId];
  const active = sector.participantIds
    .map((id) => state.participants[id])
    .filter((participant): participant is Participant => Boolean(participant?.active));
  const leaderId = sector.leaderParticipantId;
  const leaderFirst = [
    ...active.filter((participant) => participant.id === leaderId),
    ...active.filter((participant) => participant.id !== leaderId),
  ];
  const visibleIds = new Set(leaderFirst.slice(0, MAX_VISIBLE_CREW_PER_SECTOR).map((participant) => participant.id));

  const pool = CREW_BANK.filter((identity) => identity.bank === SECTOR_BANK[sectorId]);
  const fixedLeader = pool.find((identity) => identity.code === FIXED_LEADER_IDENTITY[sectorId]);
  /*
   * Reserva identidades para as cinco primeiras pessoas que já entraram no setor, inclusive
   * removidas. Assim, remover alguém ou transferir a liderança não faz os rostos dos demais
   * mudarem por causa de uma nova ordem de resolução de colisões.
   */
  const historical = Object.values(state.participants)
    .filter((participant) => participant.sectorId === sectorId)
    .sort((a, b) => a.joinedAtMs - b.joinedAtMs || a.id.localeCompare(b.id));
  const reserved = new Map<string, CrewIdentity>();
  const reservedIndexes = new Set<number>();
  for (const participant of historical.slice(0, MAX_VISIBLE_CREW_PER_SECTOR)) {
    if (pool.length === 0) break;
    let index = fnv1a(`${state.id}:${sectorId}:${participant.id}`) % pool.length;
    while (reservedIndexes.has(index)) index = (index + 1) % pool.length;
    reservedIndexes.add(index);
    reserved.set(participant.id, pool[index]);
  }

  const taken = new Set<number>();
  const assigned = new Map<string, CrewIdentity>();
  for (const participant of leaderFirst) {
    if (!visibleIds.has(participant.id)) continue;
    if (participant.id === leaderId && fixedLeader) {
      const index = pool.findIndex((candidate) => candidate.code === fixedLeader.code);
      taken.add(index);
      assigned.set(participant.id, fixedLeader);
      continue;
    }
    const identity = reserved.get(participant.id);
    if (!identity) continue;
    const index = pool.findIndex((candidate) => candidate.code === identity.code);
    if (index < 0 || taken.has(index)) continue;
    taken.add(index);
    assigned.set(participant.id, identity);
  }
  for (const participant of leaderFirst) {
    if (!visibleIds.has(participant.id) || assigned.has(participant.id) || pool.length === 0) continue;
    let index = fnv1a(`${state.id}:${sectorId}:${participant.id}`) % pool.length;
    while (taken.has(index)) index = (index + 1) % pool.length;
    taken.add(index);
    assigned.set(participant.id, pool[index]);
  }

  return active.map((participant, position) => {
    const identity = assigned.get(participant.id) ?? null;
    const isLeader = participant.id === leaderId;
    return {
      participant,
      order: position + 1,
      isLeader,
      visible: visibleIds.has(participant.id),
      identity,
      portraitUrl: identity ? portraitUrl(identity.code, isLeader) : null,
      portraitAlt: identity ? (isLeader ? identity.altLeader : identity.alt) : "",
    };
  });
}

export function crewSummary(state: SessionState, sectorId: SectorId) {
  const crew = sectorCrew(state, sectorId);
  const visible = crew.filter((member) => member.visible).length;
  return { total: crew.length, max: MAX_REGISTERED_PARTICIPANTS_PER_SECTOR, visible, offFrame: crew.length - visible };
}

export const RESOURCE_LABELS: Record<ResourceKey, string> = {
  oxygen: "Oxigênio",
  energy: "Energia",
  biohabitat: "Biohabitat",
  hull: "Integridade do casco",
  contamination: "Contaminação",
  shield: "Escudo",
};

/**
 * Recurso da base que as respostas deste setor movem. Espelha `applyResponseResourceEffect`
 * do domínio (o teste `teamTerminal.test.tsx` confere o espelho comando a comando).
 */
export function sectorResource(state: SessionState, sectorId: SectorId): ResourceKey {
  if (sectorId === "life_support") return "oxygen";
  if (sectorId === "energy") return "energy";
  if (sectorId === "biohabitat") return state.branch === "phi_welcomed" ? "contamination" : "biohabitat";
  return state.branch === "phi_welcomed" ? "shield" : "hull";
}

export interface ResponseEffect {
  correct: boolean;
  attemptNumber: number;
  integrityDelta: number;
  timeDeltaMs: number;
  resource: ResourceKey | null;
  resourceValue: number | null;
}

/** Efeito já aplicado pelo domínio a uma resposta, lido do registro e do evento de auditoria. */
export function responseEffect(state: SessionState, attemptId: string): ResponseEffect | null {
  const record = state.responses[attemptId];
  if (!record) return null;
  const event = state.events.find((item) => item.type === "RESPONSE_SUBMITTED" && item.payload.attemptId === attemptId);
  const resource = (event?.payload.affectedResource as ResourceKey | undefined) ?? null;
  const resourceValue = typeof event?.payload.resourceValue === "number" ? event.payload.resourceValue : null;
  return { correct: record.correct, attemptNumber: record.attemptNumber, integrityDelta: record.integrityDelta, timeDeltaMs: record.timeDeltaMs, resource, resourceValue };
}

/** Respostas deste participante nesta missão, da mais antiga para a mais recente. */
export function missionAttempts(state: SessionState, participantId: string, missionId: string, inRound: (phase: SessionState["phase"]) => boolean) {
  return Object.values(state.responses)
    .filter((response) => response.participantId === participantId && response.missionId === missionId && response.phase !== undefined && inRound(response.phase))
    .sort((a, b) => a.submittedAtMs - b.submittedAtMs);
}

export function signed(value: number): string {
  return value > 0 ? `+${value}` : value < 0 ? `−${Math.abs(value)}` : "0";
}
