import { OPENING_DURATION_MS } from "../domain";
import { PHASE_DURATIONS_MS } from "./config";

/**
 * Roteiro da abertura canônica (fase OPENING, 90 s).
 *
 * Fonte única para TV, painel, terminais, áudio e leitor de tela. Tudo é função do instante da
 * abertura, que vem do relógio sincronizado da sessão (`openingElapsedMs`). Nada aqui cria regra,
 * recurso ou valor de jogo: os prazos exibidos são as durações canônicas das fases.
 *
 * A onda precursora causa a crise; a frente principal continua a caminho e é a ameaça final.
 * Phi não aparece, não é citado e não é antecipado.
 */

export type OpeningSceneId =
  | "normalidade"
  | "prevista"
  | "anomalia"
  | "impacto"
  | "cascata"
  | "escudo"
  | "calculo"
  | "contagem"
  | "corrida"
  | "missao";

export interface OpeningScene {
  id: OpeningSceneId;
  /** 1 a 10. */
  number: number;
  startMs: number;
  endMs: number;
  /** Instante estático usado quando o administrador seleciona esta cena. */
  controlMs: number;
  /** Título curto (TV, painel, celular). */
  title: string;
  /** Leituras do terminal da base na TV. */
  readouts: string[];
  /** Frase causal para a TV e o leitor de tela, na ordem da história. */
  narration: string;
  /** Texto curto equivalente para o celular dos líderes. */
  phone: string;
}

export const MISSION_YEAR = 2167;
export const YEARS_ON_MARS = 4;

export const OPENING_SCENES: OpeningScene[] = [
  {
    id: "normalidade", number: 1, startMs: 0, endMs: 9_000, controlMs: 0,
    title: "Missão Horizonte Vermelho",
    readouts: ["Ano 2167", "Colonização de Marte", "Tripulação da Base Horizonte"],
    narration: "Ano 2167. Vocês não são mais estudantes: são astronautas da Missão Horizonte Vermelho, selecionados para colonizar Marte.",
    phone: "Prólogo da missão em andamento. Acompanhe a tela principal.",
  },
  {
    id: "prevista", number: 2, startMs: 9_000, endMs: 19_000, controlMs: 9_000,
    title: "Quatro anos em Marte",
    readouts: ["Base habitada há quatro anos", "Frente solar prevista", "ESCUDO HELIOS PROGRAMADO"],
    narration: "Há quatro anos, vocês mantêm a Base Horizonte habitável. A tempestade solar prevista para hoje foi estudada durante anos; com energia estável, o Escudo Helios deveria proteger a colônia.",
    phone: "A tempestade prevista para hoje estava sob controle. Escudo Helios programado.",
  },
  {
    id: "anomalia", number: 3, startMs: 19_000, endMs: 27_000, controlMs: 19_500,
    title: "Anomalia antecipada",
    readouts: ["Ejeção precursora detectada", "Mais intensa que o modelo", "Chegada antes do previsto"],
    narration: "Tudo estava dentro do previsto. Até que os sensores detectam uma ejeção precursora mais intensa e mais adiantada que o modelo previa.",
    phone: "Até que os sensores detectam uma onda precursora chegando antes do previsto.",
  },
  {
    // Para depois do clarão: o avanço atravessa o impacto inteiro e congela numa leitura estável.
    id: "impacto", number: 4, startMs: 27_000, endMs: 33_000, controlMs: 30_000,
    title: "Primeiro impacto",
    readouts: ["Clarão no horizonte", "Interferência eletromagnética", "Sobrecarga na distribuição"],
    narration: "A onda precursora atinge Marte: um clarão e forte interferência eletromagnética.",
    phone: "A onda precursora atingiu a base.",
  },
  {
    id: "cascata", number: 5, startMs: 33_000, endMs: 45_000, controlMs: 42_000,
    title: "Falha em cascata",
    readouts: ["Energia em queda", "Equipamentos apagam e reiniciam", "Quatro setores em falha"],
    narration: "A energia cai em cascata. Equipamentos apagam e reiniciam, e os quatro setores entram em falha.",
    phone: "Queda de energia. Os quatro setores entraram em falha.",
  },
  {
    id: "escudo", number: 6, startMs: 45_000, endMs: 53_000, controlMs: 45_500,
    title: "Escudo indisponível",
    readouts: ["Energia de ativação perdida", "ESCUDO HELIOS INDISPONÍVEL"],
    narration: "Sem a energia necessária para ativá-lo, o Escudo Helios fica indisponível.",
    phone: "Sem energia, o Escudo Helios ficou indisponível.",
  },
  {
    id: "calculo", number: 7, startMs: 53_000, endMs: 62_000, controlMs: 53_500,
    title: "Novo cálculo",
    readouts: ["Sensores restantes recalculam", "Frente principal ainda a caminho"],
    narration: "Os sensores restantes confirmam: A frente principal da tempestade ainda está chegando.",
    phone: "A frente principal da tempestade ainda está chegando.",
  },
  {
    id: "contagem", number: 8, startMs: 62_000, endMs: 70_000, controlMs: 62_500,
    title: "Contagem regressiva",
    readouts: ["Prazo da Missão 1 em contagem", "Restaurar a base antes do impacto"],
    narration: "Começa a contagem regressiva. É preciso restaurar a base antes do impacto.",
    phone: "Contagem regressiva iniciada. Preparem-se.",
  },
  {
    id: "corrida", number: 9, startMs: 70_000, endMs: 82_000, controlMs: 78_000,
    title: "Corrida aos postos",
    readouts: ["Tripulação deixa as áreas de descanso", "Postos dos quatro setores ocupados"],
    narration: "A tripulação deixa as áreas de descanso e corre para os postos dos quatro setores.",
    phone: "Tripulação a caminho dos postos. Líder, fique atento ao terminal.",
  },
  {
    id: "missao", number: 10, startMs: 82_000, endMs: OPENING_DURATION_MS, controlMs: 82_000,
    title: "Missão 1",
    readouts: ["Diagnóstico da base", "Missões matemáticas sendo liberadas"],
    narration: "Missão 1: diagnóstico da base. As missões matemáticas serão liberadas agora.",
    phone: "Missão 1 em instantes. As missões aparecerão neste terminal.",
  },
];

/** Texto da cena com a tripulação real cadastrada incorporada ao prólogo. */
export function openingSceneNarration(scene: OpeningScene, participantCount?: number): string {
  if (scene.id !== "normalidade" || participantCount === undefined) return scene.narration;
  if (participantCount === 0) return `Ano ${MISSION_YEAR}. A Missão Horizonte Vermelho aguarda sua tripulação. Nenhum astronauta foi credenciado para a colonização de Marte.`;
  if (participantCount === 1) return `Ano ${MISSION_YEAR}. Você não é mais estudante: é o astronauta da Missão Horizonte Vermelho, selecionado para colonizar Marte e manter a Base Horizonte viva.`;
  return `Ano ${MISSION_YEAR}. Vocês não são mais estudantes: são os ${participantCount} astronautas da Missão Horizonte Vermelho, selecionados para colonizar Marte e manter a Base Horizonte viva.`;
}

/** Leituras da TV com a quantidade real da tripulação, sem inventar pessoas ausentes. */
export function openingSceneReadouts(scene: OpeningScene, participantCount?: number): string[] {
  if (scene.id !== "normalidade" || participantCount === undefined) return scene.readouts;
  const label = participantCount === 1 ? "1 astronauta credenciado" : `${participantCount} astronautas credenciados`;
  return [`Ano ${MISSION_YEAR}`, label, "Missão Horizonte Vermelho · Marte"];
}

/** Texto do terminal do líder durante o prólogo. */
export function openingScenePhone(scene: OpeningScene, participantCount?: number): string {
  if (scene.id !== "normalidade" || participantCount === undefined) return scene.phone;
  const label = participantCount === 1 ? "1 astronauta credenciado" : `${participantCount} astronautas credenciados`;
  return `${label}. Prólogo da missão em andamento; aguardem as instruções da Estação e acompanhem a tela principal.`;
}

/** Texto central da abertura, em linguagem simples (aparece por inteiro a partir do novo cálculo). */
export const OPENING_SUMMARY = [
  "A tempestade era conhecida e o Escudo Helios estava programado.",
  "Uma onda precursora atingiu Marte antes do previsto, derrubou a energia e tornou o escudo indisponível.",
  "A frente principal ainda está chegando.",
  "Restaure a base antes do impacto.",
];

/** Quantas frases do texto central já foram reveladas na subcena. */
export function summaryLinesFor(scene: OpeningSceneId): number {
  const index = OPENING_SCENES.findIndex((item) => item.id === scene);
  if (index < 1) return 0; // normalidade
  if (index < 4) return 1; // prevista, anomalia, impacto
  if (index < 6) return 2; // cascata, escudo
  if (index < 7) return 3; // cálculo
  return 4; // contagem em diante
}

export function openingScene(elapsedMs: number): OpeningScene {
  const t = Math.max(0, Math.min(OPENING_DURATION_MS, elapsedMs));
  return OPENING_SCENES.find((scene) => t >= scene.startMs && t < scene.endMs) ?? OPENING_SCENES[OPENING_SCENES.length - 1];
}

/**
 * Prazo da Missão 1 durante a contagem: o tempo que falta da abertura somado à duração canônica
 * do diagnóstico. Ao terminar a abertura ele vale exatamente a duração do diagnóstico, e o
 * relógio da fase seguinte continua do mesmo número (transição contínua).
 */
export function missionDeadlineMs(elapsedMs: number): number {
  return Math.max(0, OPENING_DURATION_MS - elapsedMs) + (PHASE_DURATIONS_MS.DIAGNOSTIC ?? 0);
}

/* ---------------------------------------------------------------- sons e legendas */

/** Sons já aprovados no catálogo, reutilizados por sentido. Nenhum som novo foi criado. */
export type OpeningCueId = "alarm_short" | "precursor_wave" | "power_down" | "electric_fail" | "reboot_partial" | "storm_approach" | "clock_start";

export interface OpeningBeat {
  id: string;
  atMs: number;
  cueId: OpeningCueId;
  caption: string;
}

export const OPENING_BEATS: OpeningBeat[] = [
  { id: "alerta-sensores", atMs: 19_500, cueId: "alarm_short", caption: "[Alerta dos sensores · ejeção precursora antecipada]" },
  { id: "onda", atMs: 27_000, cueId: "precursor_wave", caption: "[Onda precursora atinge a base]" },
  { id: "queda", atMs: 33_000, cueId: "power_down", caption: "[Queda de energia em cascata]" },
  { id: "falha", atMs: 36_600, cueId: "electric_fail", caption: "[Falha elétrica nos painéis]" },
  { id: "religamento", atMs: 42_000, cueId: "reboot_partial", caption: "[Reinicialização parcial dos sistemas]" },
  { id: "escudo", atMs: 45_500, cueId: "alarm_short", caption: "[Alarme: escudo Helios indisponível]" },
  { id: "frente", atMs: 53_500, cueId: "storm_approach", caption: "[A frente principal da tempestade se aproxima]" },
  { id: "contagem", atMs: 62_500, cueId: "clock_start", caption: "[Contagem regressiva iniciada]" },
];

/* ---------------------------------------------------------------- linha do tempo visual */

/** Instantes visuais da onda dentro da abertura (ms). */
export const OPENING_VISUAL = {
  impact: 27_000,
  /** Clarão único: sobe em 0,6 s e apaga em 2 s. Sem piscadas nem alternância repetitiva. */
  flashRiseMs: 600,
  flashFallMs: 2_000,
  powerDown: 33_000,
  /** Os setores apagam um a um (cascata), a cada 1,2 s. */
  cascadeStepMs: 1_200,
  electricFail: 36_600,
  reboot: 42_000,
  runStart: 70_000,
  /** A corrida usa as rotas já aceitas em ritmo 1,6× mais lento que na onda antiga. */
  runPace: 1.6,
} as const;
