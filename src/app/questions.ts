import bankData from "../../dados/banco_questoes_v2.json";
import { missionRound, MISSIONS_PER_SECTOR_PER_ROUND, resolvedSectorMissionIds, type MissionRound, type SectorId, type SessionState } from "../domain";
import { numbersMatch, parseNumericAnswer } from "./numeric.ts";

export interface Question {
  id: string;
  phase: string;
  sector: SectorId | "all";
  branch: "neutral" | "phi_welcomed" | "phi_denied" | "both";
  difficulty: number;
  topic: string;
  responseType: "number" | "choice" | "text" | "mediator";
  prompt: string;
  options: string[] | null;
  answer: { value?: string | number; tolerance?: number; criteria?: string };
  explanation: string;
  hints: string[];
  timeSeconds: number;
  /** Leitura linear da fórmula do enunciado, para leitor de tela. */
  formulaSpoken?: string | null;
}

/** Tempo mínimo realista para leitura, discussão e cálculo no papel. */
export const MIN_MISSION_SECONDS = 120;

export function withPedagogicalTime(question: Question): Question {
  return question.timeSeconds >= MIN_MISSION_SECONDS ? question : { ...question, timeSeconds: MIN_MISSION_SECONDS };
}

// O JSON preserva o banco aprovado e seu MD5; a camada de oficina aplica o tempo pedagógico.
const questions = (bankData.questions as Question[]).map(withPedagogicalTime);

export function questionByMissionId(missionId: string): Question | null {
  const baseId = missionId.split("·", 1)[0];
  return questions.find((question) => question.id === baseId) ?? null;
}

function bankPhase(state: SessionState): string {
  if (state.phase === "WARMUP") return "warmup";
  if (state.phase === "DIAGNOSTIC" || state.phase === "CONTACT_ARMED") return "diagnostic";
  if (state.phase === "HIPATIA") return "hipatia";
  if (state.phase === "STABILIZATION") return state.branch === "phi_welcomed" ? "branch_welcome" : "branch_deny";
  if (state.phase === "INTEGRATION") return "integrated";
  return "diagnostic";
}

function stringHash(value: string): number {
  return [...value].reduce((hash, character) => ((hash * 31) + character.charCodeAt(0)) >>> 0, 0);
}

export function selectQuestion(state: SessionState, sectorId: SectorId, participantId: string): Question | null {
  const participant = state.participants[participantId];
  if (!participant?.active || participant.sectorId !== sectorId) return null;
  const current = currentSectorMission(state, sectorId);
  return current?.participantId === participantId ? current.question : planQuestions(state)[participantId] ?? null;
}

const ROUND_OFFSET: Record<MissionRound, number> = { DIAGNOSTIC: 0, STABILIZATION: 4, INTEGRATION: 8 };
const ROUND_DIFFICULTIES: Record<MissionRound, readonly number[]> = {
  DIAGNOSTIC: [2, 2, 3, 4],
  STABILIZATION: [2, 3, 3, 4],
  INTEGRATION: [2, 3, 3, 4],
};

function matchesBranch(question: Question, state: SessionState): boolean {
  return question.branch === "neutral"
    || question.branch === "both"
    || question.branch === state.branch;
}

export interface CurrentSectorMission {
  question: Question;
  participantId: string;
  slot: number;
  total: number;
}

/**
 * Próxima missão regular do setor. A carga é fixa; os participantes entram em rodízio.
 * Em equipes pequenas alguém pode receber mais de uma missão, e em equipes grandes o
 * deslocamento entre rodadas garante que todos sejam chamados ao longo da oficina.
 */
export function currentSectorMission(state: SessionState, sectorId: SectorId): CurrentSectorMission | null {
  const round = missionRound(state.phase);
  if (!round) return null;
  const participantIds = state.sectors[sectorId].participantIds.filter((id) => state.participants[id]?.active);
  if (participantIds.length === 0) return null;
  const resolvedIds = resolvedSectorMissionIds(state, sectorId, round);
  const slot = resolvedIds.length;
  if (slot >= MISSIONS_PER_SECTOR_PER_ROUND) return null;
  const phase = bankPhase(state);
  const eligible = questions.filter((question) => question.phase === phase
    && (question.sector === "all" || question.sector === sectorId)
    && matchesBranch(question, state)
    && question.responseType !== "mediator");
  if (eligible.length === 0) return null;
  const usedBaseIds = new Set(resolvedIds.map((id) => id.split("·", 1)[0]));
  const unused = eligible.filter((question) => !usedBaseIds.has(question.id));
  const desiredDifficulty = ROUND_DIFFICULTIES[round][slot] ?? 4;
  const atDesiredDifficulty = unused.filter((question) => question.difficulty === desiredDifficulty);
  const pool = atDesiredDifficulty.length > 0 ? atDesiredDifficulty : (unused.length > 0 ? unused : eligible);
  const ordered = [...pool].sort((a, b) => a.id.localeCompare(b.id));
  const base = ordered[stringHash(`${state.id}:${round}:${sectorId}:slot:${slot}`) % ordered.length];
  const participantId = participantIds[(ROUND_OFFSET[round] + slot) % participantIds.length];
  return {
    question: { ...base, id: `${base.id}·${round.slice(0, 3)}-${slot + 1}` },
    participantId,
    slot,
    total: MISSIONS_PER_SECTOR_PER_ROUND,
  };
}

export function planQuestions(state: SessionState): Record<string, Question> {
  const phase = bankPhase(state);
  const reserved = new Set<string>();
  const result: Record<string, Question> = {};
  const participants = Object.values(state.participants)
    .filter((participant) => participant.active)
    .sort((a, b) => {
      const sectorDifference = ["life_support", "energy", "biohabitat", "communications"].indexOf(a.sectorId) - ["life_support", "energy", "biohabitat", "communications"].indexOf(b.sectorId);
      return sectorDifference || a.joinedAtMs - b.joinedAtMs || a.id.localeCompare(b.id);
    });

  participants.forEach((participant) => {
    const eligible = questions.filter((question) =>
      question.phase === phase
      && (question.sector === "all" || question.sector === participant.sectorId)
      && matchesBranch(question, state)
      && question.responseType !== "mediator",
    );
    if (eligible.length === 0) return;
    const unused = eligible.filter((question) => !reserved.has(question.id));
    const pool = unused.length > 0 ? unused : eligible;
    // A chave usa a rodada de missões, não a fase: DIAGNOSTIC e CONTACT_ARMED são a mesma rodada,
    // então armar o contato não troca a missão de quem está respondendo.
    const roundKey = missionRound(state.phase) ?? state.phase;
    const question = pool[stringHash(`${state.id}:${roundKey}:${participant.sectorId}:${participant.id}`) % pool.length];
    result[participant.id] = question;
    reserved.add(question.id);
  });
  return result;
}

export function evaluateAnswer(question: Question, rawAnswer: string): boolean {
  const expected = question.answer.value;
  if (expected === undefined) return false;
  if (typeof expected === "number") {
    const received = parseNumericAnswer(rawAnswer);
    return received !== null && numbersMatch(received, expected, question.answer.tolerance ?? 0);
  }
  return rawAnswer.trim().toLocaleUpperCase("pt-BR") === String(expected).trim().toLocaleUpperCase("pt-BR");
}
