import bankData from "../../dados/banco_questoes_v2.json";
import { SECTORS } from "./config";
import { withPedagogicalTime, type Question } from "./questions";
import type { Phase, SectorId, SessionState } from "../domain";

export interface NarrativeEvent {
  id: `EVENT:${string}`;
  phase: Phase;
  sectorId: SectorId;
  title: string;
  briefing: string;
  success: string;
  bankPhase: "diagnostic" | "branch_welcome" | "branch_deny";
}

const COMMON: NarrativeEvent[] = [
  { id: "EVENT:COMMS-RADAR", phase: "CONTACT_ARMED", sectorId: "communications", title: "Identificação do objeto desconhecido", briefing: "Vocês acabaram de detectar um objeto fora do catálogo da base. Resolva o padrão para fixar sua trajetória e liberar a identificação da nave.", success: "Objeto identificado: nave Épsilon-21. O sinal está estável e pode receber uma transmissão.", bankPhase: "diagnostic" },
  { id: "EVENT:COMMS-TRANSLATE", phase: "PHI_CONTACT", sectorId: "communications", title: "Decodificação da mensagem de Phi", briefing: "A nave Épsilon-21 transmitiu uma mensagem fragmentada. Resolva o padrão para reconstruir o comunicado e liberar sua leitura pública.", success: "Tradução concluída. Líder de Comunicação e Navegação: leia a mensagem de Phi em voz alta para toda a base.", bankPhase: "diagnostic" },
];

const WELCOME: NarrativeEvent[] = [
  { id: "EVENT:BIO-SCAN", phase: "PHI_WELCOMED", sectorId: "biohabitat", title: "Alerta de contaminação extraterrestre", briefing: "Microrganismos da Épsilon-21 atravessaram a vedação. Determine o padrão de expansão antes que alcancem os dutos.", success: "Expansão mapeada. O protocolo de contenção foi ativado.", bankPhase: "branch_welcome" },
  { id: "EVENT:LIFE-QUARANTINE", phase: "STABILIZATION", sectorId: "life_support", title: "Selagem da quarentena", briefing: "Calcule a progressão da pressão para isolar a doca sem retirar o oxigênio de Phi.", success: "Pressão estabilizada. A quarentena está selada com segurança.", bankPhase: "branch_welcome" },
  { id: "EVENT:BIO-NEUTRALIZE", phase: "STABILIZATION", sectorId: "biohabitat", title: "Neutralização biológica", briefing: "Projete o crescimento do neutralizante para ultrapassar a colônia contaminante.", success: "Contaminação em queda. Phi permanece não hostil e isolado.", bankPhase: "branch_welcome" },
  { id: "EVENT:ENERGY-PHI", phase: "STABILIZATION", sectorId: "energy", title: "Recepção da tecnologia de Phi", briefing: "Com a contaminação controlada, Phi liberou um módulo alienígena que entrega energia em pulsos. Identifique a sequência para adaptar sua interface sem sobrecarga.", success: "Pulsos decodificados. O módulo está seguro para ser acoplado ao Escudo Helios.", bankPhase: "branch_welcome" },
  { id: "EVENT:ENERGY-SHIELD", phase: "STABILIZATION", sectorId: "energy", title: "Acoplamento ao Escudo Helios", briefing: "Ajuste a progressão de carga do módulo de Phi para reforçar o escudo sem queimar os emissores.", success: "Integração concluída. A tecnologia de Phi concedeu +120 s e +25 de Escudo Helios.", bankPhase: "branch_welcome" },
  { id: "EVENT:LIFE-FILTER", phase: "STABILIZATION", sectorId: "life_support", title: "Filtragem dos dutos", briefing: "Sincronize os ciclos dos filtros para impedir que partículas alcancem as áreas habitáveis.", success: "Dutos limpos. Suporte à Vida liberou as áreas comuns.", bankPhase: "branch_welcome" },
];

const DENY: NarrativeEvent[] = [
  { id: "EVENT:BIO-IMPACT", phase: "PHI_DENIED", sectorId: "biohabitat", title: "Varredura de material desconhecido", briefing: "O impacto espalhou resíduos externos. Modele a dispersão para afastá-los das áreas de cultivo.", success: "Resíduos localizados e isolados.", bankPhase: "branch_deny" },
  { id: "EVENT:LIFE-BREACH", phase: "STABILIZATION", sectorId: "life_support", title: "Vedação da ruptura", briefing: "Determine a sequência de pressão necessária para conter a perda de atmosfera no casco.", success: "Ruptura selada. A perda de oxigênio foi interrompida.", bankPhase: "branch_deny" },
  { id: "EVENT:ENERGY-REROUTE", phase: "STABILIZATION", sectorId: "energy", title: "Desvio da rede danificada", briefing: "Reorganize os pulsos de energia pelos circuitos que sobreviveram ao impacto.", success: "Rede desviada. Os setores essenciais voltaram a receber energia.", bankPhase: "branch_deny" },
  { id: "EVENT:BIO-DECON", phase: "STABILIZATION", sectorId: "biohabitat", title: "Descontaminação da doca", briefing: "Calcule a aplicação do agente de limpeza sobre as superfícies atingidas.", success: "Doca descontaminada e cultivos protegidos.", bankPhase: "branch_deny" },
  { id: "EVENT:LIFE-OXYGEN", phase: "STABILIZATION", sectorId: "life_support", title: "Recuperação de oxigênio", briefing: "Projete a reposição progressiva do oxigênio perdido durante o impacto.", success: "Atmosfera recuperada para níveis operacionais.", bankPhase: "branch_deny" },
  { id: "EVENT:ENERGY-SHIELD-DENY", phase: "STABILIZATION", sectorId: "energy", title: "Recarga emergencial do Escudo", briefing: "Estabeleça a progressão de carga dos emissores antes da chegada da frente principal.", success: "Emissores religados. O Escudo Helios começou a subir.", bankPhase: "branch_deny" },
];

const questions = (bankData.questions as Question[]).map(withPedagogicalTime);

export function narrativeQueue(state: SessionState): NarrativeEvent[] {
  return [...COMMON, ...(state.branch === "phi_welcomed" ? WELCOME : state.branch === "phi_denied" ? DENY : [])];
}

export function eventCompleted(state: SessionState, eventId: string): boolean {
  return Object.values(state.responses).some((response) => response.missionId === eventId && response.correct);
}

export function activeNarrativeEvent(state: SessionState): NarrativeEvent | null {
  return narrativeQueue(state).find((event) => event.phase === state.phase && !eventCompleted(state, event.id)) ?? null;
}

export function narrativeEventQuestion(state: SessionState, event: NarrativeEvent): Question {
  const eligible = questions.filter((question) => question.phase === event.bankPhase
    && (question.sector === event.sectorId || question.sector === "all")
    && question.responseType !== "mediator");
  const seed = [...`${state.id}:${event.id}`].reduce((hash, char) => ((hash * 31) + char.charCodeAt(0)) >>> 0, 0);
  const base = eligible[seed % eligible.length];
  return { ...base, id: event.id, prompt: `${event.briefing} ${base.prompt}`, explanation: `${event.success} ${base.explanation}` };
}

export function eventResponder(state: SessionState, event: NarrativeEvent): string | null {
  const people = state.sectors[event.sectorId].participantIds.filter((id) => state.participants[id]?.active);
  if (people.length === 0) return null;
  const prior = narrativeQueue(state).filter((item) => item.sectorId === event.sectorId && eventCompleted(state, item.id)).length;
  return people[prior % people.length];
}

export function responsibleSectorLabel(event: NarrativeEvent): string {
  return SECTORS[event.sectorId].name;
}
