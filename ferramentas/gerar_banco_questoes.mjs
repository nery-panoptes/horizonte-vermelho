import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
// Fonte única de normalização numérica e de auditoria, compartilhada com o aplicativo.
import { cleanNumber, DECIMAL_TOLERANCE, formatNumber, formatPowerBase, fraction, fractionPower, isFraction, multiplyFraction, toNumber } from "../src/app/numeric.ts";
import { auditBank } from "../src/app/questionAudit.ts";

const here = path.dirname(fileURLToPath(import.meta.url));
const projectRoot = path.resolve(here, "../..");
const outputPath = path.join(projectRoot, "02_CODIGO_JOGO/dados/banco_questoes_v2.json");
const reportPath = path.join(projectRoot, "07_TESTES_E_ENSAIOS/validacao_banco_questoes.md");

const defaultEffects = {
  success: { sectorIntegrity: 3, note: "Registrar acerto e avançar." },
  failures: [
    { attempt: 1, sectorIntegrity: -3, globalTimeSeconds: -15, unlockHint: 1 },
    { attempt: 2, sectorIntegrity: -5, globalTimeSeconds: -30, unlockHint: 2, requireMediator: true },
  ],
};

// O aplicativo garante pelo menos 120 s para qualquer missão. Questões que
// exigem reconstrução, comparação ou mais de uma etapa recebem 30 s extras.
const EXTENDED_TIME_TOPICS = new Set([
  "pa_two_missing",
  "pg_two_missing",
  "pg_gain",
  "compare_models",
  "pa_threshold",
  "pg_threshold",
  "pa_inverse",
  "pa_total_variation",
  "two_stage_correction",
  "integrated_comparison",
  "shared_cycle",
  "shared_capacity",
  "shared_safe_cycles",
]);

function question(input) {
  const minimumForTopic = EXTENDED_TIME_TOPICS.has(input.topic) ? 150 : 75;
  return {
    id: input.id,
    phase: input.phase,
    sector: input.sector ?? "all",
    branch: input.branch ?? "neutral",
    difficulty: input.difficulty,
    topic: input.topic,
    responseType: input.responseType,
    prompt: input.prompt,
    data: input.data ?? null,
    options: input.options ?? null,
    answer: input.answer,
    explanation: input.explanation,
    hints: input.hints,
    timeSeconds: Math.max(input.timeSeconds ?? minimumForTopic, minimumForTopic),
    effects: input.effects ?? defaultEffects,
    accessibility: input.accessibility ?? "Compatível com leitura pelo mediador; não depende apenas de cor ou som.",
    tags: input.tags ?? [],
    outputValue: input.outputValue ?? null,
    formulaSpoken: input.formulaSpoken ?? null,
  };
}

// `decimal: true` marca cálculos que passam por razão fracionária ou decimal:
// a resposta continua exata, mas a correção recebe tolerância contra ruído binário.
function numberQuestion(input) {
  const value = cleanNumber(toNumber(input.value));
  const tolerance = input.tolerance ?? (input.decimal ? DECIMAL_TOLERANCE : 0);
  const outputValue = input.outputValue === undefined || input.outputValue === null ? input.outputValue : cleanNumber(input.outputValue);
  return question({ ...input, responseType: "number", answer: { value, tolerance }, outputValue });
}

function choiceQuestion(input) {
  return question({ ...input, responseType: "choice", options: input.options, answer: { value: input.value } });
}

function arithmetic(a1, r, count) {
  return Array.from({ length: count }, (_, i) => a1 + i * r);
}

// Termo geométrico exato: com razão fracionária, a conta é feita em frações inteiras,
// sem passar por 0.333… em ponto flutuante.
function geometricTerm(a1, q, index) {
  if (isFraction(q)) return cleanNumber(toNumber(multiplyFraction(a1, fractionPower(q, index))));
  return cleanNumber(a1 * q ** index);
}

function geometric(a1, q, count) {
  return Array.from({ length: count }, (_, i) => geometricTerm(a1, q, i));
}

function fmt(values) {
  return values.map(formatNumber).join(", ");
}

function capitalize(text) {
  return text.charAt(0).toLocaleUpperCase("pt-BR") + text.slice(1);
}

// "2+2(n-1)" vira "2 + 2(n − 1)"; "5·2^(n-1)" vira "5 · 2^(n − 1)".
function prettyFormula(formula) {
  return formula.replace(/\s+/g, "").replace(/·/g, " · ").replace(/\+/g, " + ").replace(/(?<=[\d)n])-/g, " − ");
}

// Leitura linear para leitor de tela: "a índice n é igual a 2 mais 2 vezes, abre parênteses, n menos 1, fecha parênteses".
function spokenFormula(formula) {
  return `a índice n é igual a ${formula
    .replace(/\s+/g, "")
    .replace(/(\d)\(/g, "$1 vezes (")
    .replace(/\^/g, " elevado a ")
    .replace(/·/g, " vezes ")
    .replace(/\+/g, " mais ")
    .replace(/(?<=[\d)n])-/g, " menos ")
    .replace(/\(/g, ", abre parênteses, ")
    .replace(/\)/g, ", fecha parênteses")
    .replace(/\s+/g, " ")
    .replace(/ ,/g, ",")
    .trim()}`;
}

const questions = [];

// 12 questões de aquecimento e aproximação.
questions.push(
  choiceQuestion({
    id: "AQ-001", phase: "warmup", difficulty: 2, topic: "sequence_ambiguity",
    prompt: "A transmissão mostra 2, 4, 8. Qual alternativa apresenta duas regras coerentes com esses três termos?",
    options: [
      "A: Dobrar cada termo, obtendo 16; ou somar 2, depois 4 e depois 6, obtendo 14.",
      "B: Somar sempre 2, obtendo 10; ou multiplicar sempre por 3, obtendo 24.",
      "C: Somar sempre 4, obtendo 12; ou subtrair 2, obtendo 6.",
    ],
    value: "A: Dobrar cada termo, obtendo 16; ou somar 2, depois 4 e depois 6, obtendo 14.",
    explanation: "Poucos termos podem admitir diferentes leis de formação.",
    hints: ["Uma regra pode multiplicar.", "Outra pode usar diferenças que também formam um padrão."],
    tags: ["pensamento_crítico", "regra"],
  }),
  numberQuestion({
    id: "AQ-002", phase: "warmup", difficulty: 1, topic: "pa_next", value: 16,
    prompt: "Complete a sequência 4, 7, 10, 13, ...",
    explanation: "A diferença constante é 3; o próximo termo é 16.", hints: ["Compare termos consecutivos.", "Some 3."],
  }),
  numberQuestion({
    id: "AQ-003", phase: "warmup", difficulty: 1, topic: "pg_next", value: 48,
    prompt: "Complete a sequência 3, 6, 12, 24, ...",
    explanation: "Cada termo é o dobro do anterior.", hints: ["Compare por divisão.", "Multiplique por 2."],
  }),
  choiceQuestion({
    id: "AQ-004", phase: "warmup", difficulty: 1, topic: "classification", value: "OUTRA",
    prompt: "Classifique 1, 4, 9, 16.", options: ["PA", "PG", "OUTRA"],
    explanation: "São quadrados perfeitos e não têm diferença nem quociente constante.", hints: ["Calcule diferenças e quocientes.", "Observe 1², 2², 3², 4²."],
  }),
  numberQuestion({
    id: "AQ-005", phase: "warmup", difficulty: 1, topic: "pa_missing", value: 19,
    prompt: "Um sinal segue 7, 11, 15, __, 23. Qual termo está ausente?",
    explanation: "É uma PA de razão 4.", hints: ["Observe o acréscimo.", "15 + 4."],
  }),
  numberQuestion({
    id: "AQ-006", phase: "warmup", difficulty: 1, topic: "pg_missing", value: 27,
    prompt: "Uma leitura segue 3, 9, __, 81. Qual termo está ausente?",
    explanation: "É uma PG de razão 3.", hints: ["Compare 9 com 3.", "9 × 3."],
  }),
  choiceQuestion({
    id: "AQ-007", phase: "warmup", difficulty: 2, topic: "pa_negative", value: "PA",
    prompt: "A sequência 30, 24, 18, 12 cresce como PA, PG ou outra sequência?", options: ["PA", "PG", "OUTRA"],
    explanation: "A diferença é constante e igual a -6.", hints: ["Uma razão pode ser negativa.", "Subtraia termos consecutivos."],
  }),
  choiceQuestion({
    id: "AQ-008", phase: "warmup", difficulty: 2, topic: "pg_fraction", value: "PG",
    prompt: "A sequência 80, 40, 20, 10 é PA, PG ou outra?", options: ["PA", "PG", "OUTRA"],
    explanation: "O quociente constante é 1/2.", hints: ["Uma PG pode diminuir.", "Divida cada termo pelo anterior."],
  }),
  choiceQuestion({
    id: "AQ-009", phase: "warmup", difficulty: 2, topic: "verbal_rule",
    prompt: "Qual descrição verbal representa a regra da sequência 11, 15, 19, 23?",
    options: ["A: Acrescentar 4 ao termo anterior.", "B: Multiplicar o termo anterior por 4.", "C: Acrescentar números consecutivos."],
    value: "A: Acrescentar 4 ao termo anterior.", explanation: "A diferença entre termos consecutivos é sempre 4.",
    hints: ["O que muda de um termo para o outro?", "A mudança é sempre +4."],
  }),
  choiceQuestion({
    id: "AQ-010", phase: "warmup", difficulty: 2, topic: "compare_growth", value: "B",
    prompt: "Após vários ciclos, qual tende a crescer mais rapidamente: A = 5, 10, 15, 20 ou B = 5, 10, 20, 40?",
    options: ["A", "B", "Crescem igualmente"], explanation: "B dobra, enquanto A acrescenta 5.",
    hints: ["Compare a operação repetida.", "Multiplicação repetida supera adição constante."],
  }),
  numberQuestion({
    id: "AQ-011", phase: "warmup", difficulty: 2, topic: "recurrence", value: 37,
    prompt: "Começando em 17 e acrescentando 5 a cada etapa, qual é o quinto termo?",
    explanation: "17, 22, 27, 32, 37.", hints: ["Escreva os termos.", "Faça quatro acréscimos de 5."],
  }),
  choiceQuestion({
    id: "AQ-012", phase: "warmup", difficulty: 3, topic: "error_analysis",
    prompt: "Uma pessoa disse que 2, 6, 18, 54 é PA porque os termos aumentam. Qual avaliação está correta?",
    options: ["A: É PA, pois toda sequência crescente é uma PA.", "B: É PG de razão 3, pois cada termo é o triplo do anterior.", "C: É PA de razão 4, pois 6 − 2 = 4."],
    value: "B: É PG de razão 3, pois cada termo é o triplo do anterior.", explanation: "Crescer não basta para caracterizar PA; os quocientes são constantes e iguais a 3.",
    hints: ["Calcule diferenças.", "Depois calcule quocientes."],
  }),
);

const sectorConfigs = [
  {
    code: "SV", sector: "life_support", name: "Suporte à Vida",
    paInc: { label: "capacidade dos purificadores", a1: 18, r: 7, n: 7 },
    paDec: { label: "reserva de oxigênio", a1: 113, r: -9, n: 8, threshold: 95 },
    pgInc: { label: "microrganismos retidos no filtro", a1: 3, q: 2, n: 7, threshold: 150 },
    pgAlt: { label: "cartuchos esterilizados", a1: 5, q: 3 },
    pgIntegerReview: { label: "sensores de pureza validados", a1: 7, q: 2, n: 5 },
    other: { label: "pressão recalibrada", values: [74, 77, 83, 92], reason: "Diferenças 3, 6 e 9" },
    correction: 8,
  },
  {
    code: "EN", sector: "energy", name: "Energia",
    paInc: { label: "segmentos solares ativos", a1: 14, r: 6, n: 8 },
    paDec: { label: "carga da bateria", a1: 137, r: -11, n: 7, threshold: 100 },
    pgInc: { label: "pulsos do conversor", a1: 4, q: 3, n: 5, threshold: 100 },
    pgAlt: { label: "células de reserva ativadas", a1: 8, q: 2 },
    pgIntegerReview: { label: "microrredes religadas", a1: 5, q: 3, n: 5 },
    other: { label: "eficiência sob poeira", values: [96, 87, 79, 72], reason: "Diferenças -9, -8 e -7" },
    correction: 13,
  },
  {
    code: "BI", sector: "biohabitat", name: "Biohabitat",
    paInc: { label: "bandejas nutritivas", a1: 17, r: 4, n: 9 },
    paDec: { label: "reserva de água biológica", a1: 98, r: -7, n: 8, threshold: 63 },
    pgInc: { label: "colônias de algas", a1: 5, q: 2, n: 7, threshold: 70 },
    pgAlt: { label: "lotes de mudas liberados", a1: 3, q: 4 },
    pgIntegerReview: { label: "sensores do Biohabitat sincronizados", a1: 9, q: 2, n: 6 },
    other: { label: "marcadores de crescimento", values: [2, 5, 10, 17, 26], reason: "Diferenças 3, 5, 7 e 9" },
    correction: 11,
  },
  {
    code: "CO", sector: "communications", name: "Comunicação e Navegação",
    paInc: { label: "ganho da antena", a1: 23, r: 8, n: 10 },
    paDec: { label: "atraso do sinal", a1: 194, r: -13, n: 8, threshold: 150 },
    pgInc: { label: "pacotes recuperados", a1: 2, q: 5, n: 5, threshold: 100 },
    pgAlt: { label: "canais de telemetria abertos", a1: 7, q: 2 },
    pgIntegerReview: { label: "blocos de telemetria decodificados", a1: 4, q: 3, n: 6 },
    other: { label: "códigos de canal", values: [3, 8, 15, 24], reason: "Diferenças 5, 7 e 9" },
    correction: 17,
  },
];

function firstBelow(a1, r, threshold) {
  let n = 1;
  let value = a1;
  while (value >= threshold && n < 100) { n += 1; value = a1 + (n - 1) * r; }
  return { n, value };
}

function firstAbove(a1, q, threshold) {
  let n = 1;
  let value = a1;
  while (value <= threshold && n < 100) { n += 1; value = geometricTerm(a1, q, n - 1); }
  return { n, value };
}

function diagnostics(cfg) {
  const pInc = arithmetic(cfg.paInc.a1, cfg.paInc.r, 4);
  const pDec = arithmetic(cfg.paDec.a1, cfg.paDec.r, 4);
  const gInc = geometric(cfg.pgInc.a1, cfg.pgInc.q, 4);
  const gDec = geometric(cfg.pgDec.a1, cfg.pgDec.q, 4);
  const below = firstBelow(cfg.paDec.a1, cfg.paDec.r, cfg.paDec.threshold);
  const above = firstAbove(cfg.pgInc.a1, cfg.pgInc.q, cfg.pgInc.threshold);
  const paNth = cfg.paInc.a1 + (cfg.paInc.n - 1) * cfg.paInc.r;
  const pgNth = geometricTerm(cfg.pgInc.a1, cfg.pgInc.q, cfg.pgInc.n - 1);
  const paDecNth = cfg.paDec.a1 + (cfg.paDec.n - 1) * cfg.paDec.r;
  const pgIntegerReviewNth = geometricTerm(cfg.pgIntegerReview.a1, cfg.pgIntegerReview.q, cfg.pgIntegerReview.n - 1);
  const qInc = formatNumber(cfg.pgInc.q);
  const qDec = formatNumber(cfg.pgDec.q);
  const prefix = `${cfg.code}-D`;
  return [
    numberQuestion({ id: `${prefix}01`, phase: "diagnostic", sector: cfg.sector, difficulty: 1, topic: "pa_next", value: pInc[3] + cfg.paInc.r,
      prompt: `Em ${cfg.name}, ${cfg.paInc.label} seguem ${fmt(pInc)}. Qual é o próximo valor?`,
      explanation: `PA de razão ${cfg.paInc.r}.`, hints: ["Compare diferenças.", `Some ${cfg.paInc.r}.`] }),
    numberQuestion({ id: `${prefix}02`, phase: "diagnostic", sector: cfg.sector, difficulty: 1, topic: "pa_next", value: pDec[3] + cfg.paDec.r,
      prompt: `Em ${cfg.name}, ${cfg.paDec.label} seguem ${fmt(pDec)}. Qual é o próximo valor?`,
      explanation: `PA de razão ${cfg.paDec.r}.`, hints: ["A perda é constante.", `Aplique ${cfg.paDec.r}.`] }),
    numberQuestion({ id: `${prefix}03`, phase: "diagnostic", sector: cfg.sector, difficulty: 1, topic: "pg_next", value: geometricTerm(cfg.pgInc.a1, cfg.pgInc.q, 4),
      prompt: `Em ${cfg.name}, ${cfg.pgInc.label} seguem ${fmt(gInc)}. Qual é o próximo valor?`,
      explanation: `PG de razão ${qInc}.`, hints: ["Compare quocientes.", `Multiplique por ${qInc}.`] }),
    numberQuestion({ id: `${prefix}04`, phase: "diagnostic", sector: cfg.sector, difficulty: 2, topic: "pg_fraction", value: geometricTerm(cfg.pgDec.a1, cfg.pgDec.q, 4), decimal: true,
      prompt: `Em ${cfg.name}, ${cfg.pgDec.label} seguem ${fmt(gDec)}. Qual é o próximo valor?`,
      explanation: `PG de razão ${qDec}.`, hints: ["Uma PG também pode diminuir.", `Multiplique por ${qDec}.`] }),
    choiceQuestion({ id: `${prefix}05`, phase: "diagnostic", sector: cfg.sector, difficulty: 2, topic: "classification_other", value: "OUTRA",
      prompt: `As leituras de ${cfg.other.label} são ${fmt(cfg.other.values)}. Classifique.`, options: ["PA", "PG", "OUTRA"],
      explanation: `É OUTRA: ${cfg.other.reason}.`, hints: ["Teste diferença e quociente.", cfg.other.reason] }),
    numberQuestion({ id: `${prefix}06`, phase: "diagnostic", sector: cfg.sector, difficulty: 2, topic: "pa_missing", value: cfg.paInc.a1 + 2 * cfg.paInc.r,
      prompt: `Complete os registros de ${cfg.paInc.label}: ${cfg.paInc.a1}, ${cfg.paInc.a1 + cfg.paInc.r}, __, ${cfg.paInc.a1 + 3 * cfg.paInc.r}.`,
      explanation: `O termo ausente preserva razão ${cfg.paInc.r}.`, hints: ["Observe o primeiro salto.", "Repita a mesma diferença."] }),
    numberQuestion({ id: `${prefix}07`, phase: "diagnostic", sector: cfg.sector, difficulty: 2, topic: "pg_missing", value: geometricTerm(cfg.pgInc.a1, cfg.pgInc.q, 2),
      prompt: `Complete os registros de ${cfg.pgInc.label}: ${fmt([cfg.pgInc.a1, geometricTerm(cfg.pgInc.a1, cfg.pgInc.q, 1)])}, __, ${formatNumber(geometricTerm(cfg.pgInc.a1, cfg.pgInc.q, 3))}.`,
      explanation: `O termo ausente preserva razão ${qInc}.`, hints: ["Observe o primeiro fator.", "Repita a multiplicação."] }),
    numberQuestion({ id: `${prefix}08`, phase: "diagnostic", sector: cfg.sector, difficulty: 2, topic: "pa_ratio", value: cfg.paDec.r,
      prompt: `Qual é a razão da sequência de ${cfg.paDec.label}: ${fmt(pDec)}?`,
      explanation: `A diferença constante é ${cfg.paDec.r}.`, hints: ["Subtraia o primeiro termo do segundo.", "Mantenha o sinal."] }),
    numberQuestion({ id: `${prefix}09`, phase: "diagnostic", sector: cfg.sector, difficulty: 2, topic: "pg_ratio", value: cfg.pgInc.q,
      prompt: `Qual é a razão da sequência de ${cfg.pgInc.label}: ${fmt(gInc)}?`,
      explanation: `O quociente constante é ${qInc}.`, hints: ["Divida o segundo pelo primeiro.", "Confirme nos demais pares."] }),
    numberQuestion({ id: `${prefix}10`, phase: "diagnostic", sector: cfg.sector, difficulty: 3, topic: "pa_nth", value: paNth,
      prompt: `${capitalize(cfg.paInc.label)} começam em ${cfg.paInc.a1} e aumentam ${cfg.paInc.r} por ciclo. Qual é o ${cfg.paInc.n}º termo?`,
      explanation: `${cfg.paInc.a1}+(${cfg.paInc.n}-1)·${cfg.paInc.r}=${paNth}.`, hints: ["Há n-1 acréscimos.", "Use a₁+(n-1)r."] }),
    numberQuestion({ id: `${prefix}11`, phase: "diagnostic", sector: cfg.sector, difficulty: 3, topic: "pg_nth", value: pgNth,
      prompt: `${capitalize(cfg.pgInc.label)} começam em ${cfg.pgInc.a1} e são multiplicados por ${qInc} por ciclo. Qual é o ${cfg.pgInc.n}º termo?`,
      explanation: `${cfg.pgInc.a1}·${formatPowerBase(cfg.pgInc.q)}^(${cfg.pgInc.n}-1)=${formatNumber(pgNth)}.`, hints: ["Há n-1 multiplicações.", "Use a₁·q^(n-1)."] }),
    choiceQuestion({ id: `${prefix}12`, phase: "diagnostic", sector: cfg.sector, difficulty: 3, topic: "pa_formula", value: `A: ${cfg.paInc.a1}+${cfg.paInc.r}(n-1)`,
      prompt: `Escolha o termo geral de ${cfg.paInc.label}, com a₁=${cfg.paInc.a1} e r=${cfg.paInc.r}.`,
      options: [`A: ${cfg.paInc.a1}+${cfg.paInc.r}(n-1)`, `B: ${cfg.paInc.a1}·${cfg.paInc.r}^(n-1)`, `C: ${cfg.paInc.r}+${cfg.paInc.a1}n`],
      explanation: "PA usa a₁+(n-1)r.", hints: ["É crescimento aditivo.", "Procure n-1 multiplicando a razão."] }),
    choiceQuestion({ id: `${prefix}13`, phase: "diagnostic", sector: cfg.sector, difficulty: 3, topic: "pg_formula", value: `B: ${cfg.pgInc.a1}·${formatPowerBase(cfg.pgInc.q)}^(n-1)`,
      prompt: `Escolha o termo geral de ${cfg.pgInc.label}, com a₁=${cfg.pgInc.a1} e q=${qInc}.`,
      options: [`A: ${cfg.pgInc.a1}+${qInc}(n-1)`, `B: ${cfg.pgInc.a1}·${formatPowerBase(cfg.pgInc.q)}^(n-1)`, `C: ${qInc}·${cfg.pgInc.a1}^n`],
      explanation: "PG usa a₁·q^(n-1).", hints: ["É crescimento multiplicativo.", "A razão aparece como base da potência."] }),
    numberQuestion({ id: `${prefix}14`, phase: "diagnostic", sector: cfg.sector, difficulty: 4, topic: "pa_threshold", value: below.n,
      prompt: `${capitalize(cfg.paDec.label)} começam em ${cfg.paDec.a1} e variam ${cfg.paDec.r} por ciclo. Em qual ciclo ficam abaixo de ${cfg.paDec.threshold} pela primeira vez?`,
      explanation: `No ciclo ${below.n}, o valor é ${formatNumber(below.value)}.`, hints: ["Escreva os termos ou use a fórmula.", "Procure o primeiro valor estritamente menor."] }),
    numberQuestion({ id: `${prefix}15`, phase: "diagnostic", sector: cfg.sector, difficulty: 4, topic: "pg_threshold", value: above.n,
      prompt: `${capitalize(cfg.pgInc.label)} começam em ${cfg.pgInc.a1} e são multiplicados por ${qInc}. Em qual ciclo ultrapassam ${cfg.pgInc.threshold} pela primeira vez?`,
      explanation: `No ciclo ${above.n}, o valor é ${formatNumber(above.value)}.`, hints: ["Gere os termos sucessivos.", "Procure o primeiro valor estritamente maior."] }),
    choiceQuestion({ id: `${prefix}16`, phase: "diagnostic", sector: cfg.sector, difficulty: 4, topic: "error_analysis",
      prompt: `Um operador afirmou que ${fmt(cfg.other.values)} é PA porque há uma regra. Qual avaliação está correta para ${cfg.other.label}?`,
      options: ["A: É PA, pois toda sequência que possui uma regra é uma PA.", "B: É PG, pois os termos apresentam o mesmo quociente.", `C: É outra sequência, pois ${cfg.other.reason.toLocaleLowerCase("pt-BR")}.`],
      value: `C: É outra sequência, pois ${cfg.other.reason.toLocaleLowerCase("pt-BR")}.`, explanation: "Ter uma regra não basta; PA exige diferença constante.",
      hints: ["Toda sequência tem uma regra, mas PA exige algo específico.", "Calcule as diferenças."],
    }),
    choiceQuestion({ id: `${prefix}17`, phase: "diagnostic", sector: cfg.sector, difficulty: 1, topic: "classification", value: "PA",
      prompt: `Classifique a sequência de ${cfg.paInc.label}: ${fmt(pInc)}.`, options: ["PA", "PG", "OUTRA"],
      explanation: `PA de razão ${cfg.paInc.r}.`, hints: ["Compare termos consecutivos por subtração.", `A diferença é ${cfg.paInc.r}.`] }),
    choiceQuestion({ id: `${prefix}18`, phase: "diagnostic", sector: cfg.sector, difficulty: 2, topic: "classification", value: "PG",
      prompt: `Classifique a sequência de ${cfg.pgDec.label}: ${fmt(gDec)}.`, options: ["PA", "PG", "OUTRA"],
      explanation: `PG de razão ${qDec}.`, hints: ["Uma PG pode diminuir.", `O quociente é ${qDec}.`] }),
    numberQuestion({ id: `${prefix}19`, phase: "diagnostic", sector: cfg.sector, difficulty: 3, topic: "pa_nth", value: paDecNth,
      prompt: `${capitalize(cfg.paDec.label)} começam em ${cfg.paDec.a1} e variam ${cfg.paDec.r} por ciclo. Qual é o ${cfg.paDec.n}º termo?`,
      explanation: `${cfg.paDec.a1}+(${cfg.paDec.n}-1)·(${cfg.paDec.r})=${paDecNth}.`, hints: ["Há n-1 variações.", "Use a₁+(n-1)r e mantenha o sinal da razão."] }),
    numberQuestion({ id: `${prefix}20`, phase: "diagnostic", sector: cfg.sector, difficulty: 3, topic: "pg_nth_integer", value: pgIntegerReviewNth,
      prompt: `${capitalize(cfg.pgIntegerReview.label)} começam com ${cfg.pgIntegerReview.a1} unidades, e o total é multiplicado por ${cfg.pgIntegerReview.q} a cada ciclo. Qual é o ${cfg.pgIntegerReview.n}º termo?`,
      explanation: `${cfg.pgIntegerReview.a1}·${cfg.pgIntegerReview.q}^(${cfg.pgIntegerReview.n}-1)=${formatNumber(pgIntegerReviewNth)}.`, hints: ["Há n-1 multiplicações.", "Use a₁·q^(n-1)."] }),
    choiceQuestion({ id: `${prefix}21`, phase: "diagnostic", sector: cfg.sector, difficulty: 3, topic: "error_analysis", value: "PG",
      prompt: `Um operador chamou os registros de ${cfg.pgInc.label}, ${fmt(gInc)}, de PA porque os valores crescem. Qual é a classificação correta?`, options: ["PA", "PG", "OUTRA"],
      explanation: `É PG de razão ${qInc}; crescer não é suficiente para caracterizar uma PA.`, hints: ["Teste as diferenças e os quocientes.", `Cada termo é multiplicado por ${qInc}.`] }),
  ];
}

function revisedDiagnostics(cfg) {
  const pInc = arithmetic(cfg.paInc.a1, cfg.paInc.r, 4);
  const pDec = arithmetic(cfg.paDec.a1, cfg.paDec.r, 4);
  const gInc = geometric(cfg.pgInc.a1, cfg.pgInc.q, 4);
  const gAlt = geometric(cfg.pgAlt.a1, cfg.pgAlt.q, 4);
  const below = firstBelow(cfg.paDec.a1, cfg.paDec.r, cfg.paDec.threshold);
  const above = firstAbove(cfg.pgInc.a1, cfg.pgInc.q, cfg.pgInc.threshold);
  const paNth = cfg.paInc.a1 + (cfg.paInc.n - 1) * cfg.paInc.r;
  const pgNth = geometricTerm(cfg.pgInc.a1, cfg.pgInc.q, cfg.pgInc.n - 1);
  const paDecNth = cfg.paDec.a1 + (cfg.paDec.n - 1) * cfg.paDec.r;
  const pgReviewNth = geometricTerm(cfg.pgIntegerReview.a1, cfg.pgIntegerReview.q, cfg.pgIntegerReview.n - 1);
  const paTwoAhead = pInc[3] + 2 * cfg.paInc.r;
  const pgTwoAhead = geometricTerm(cfg.pgInc.a1, cfg.pgInc.q, 5);
  const missingPa = [cfg.paInc.a1 + cfg.paInc.r, cfg.paInc.a1 + 2 * cfg.paInc.r];
  const missingPg = [geometricTerm(cfg.pgInc.a1, cfg.pgInc.q, 1), geometricTerm(cfg.pgInc.a1, cfg.pgInc.q, 2)];
  const comparisonCycle = 5;
  const paAtComparison = cfg.paInc.a1 + (comparisonCycle - 1) * cfg.paInc.r;
  const pgAltAtComparison = geometricTerm(cfg.pgAlt.a1, cfg.pgAlt.q, comparisonCycle - 1);
  const comparisonWinner = paAtComparison > pgAltAtComparison ? "A" : "B";
  const integratedDifference = Math.abs(paNth - pgReviewNth);
  const qInc = formatNumber(cfg.pgInc.q);
  const qAlt = formatNumber(cfg.pgAlt.q);
  const prefix = `${cfg.code}-D`;

  return [
    numberQuestion({ id: `${prefix}01`, phase: "diagnostic", sector: cfg.sector, difficulty: 2, topic: "pa_two_steps", value: paTwoAhead,
      prompt: `Em ${cfg.name}, ${cfg.paInc.label} registraram ${fmt(pInc)}. Mantendo o padrão por mais dois ciclos, qual será o último valor?`,
      explanation: `A razão é ${cfg.paInc.r}; após dois acréscimos, o valor será ${paTwoAhead}.`, hints: ["Compare as diferenças.", `Aplique ${cfg.paInc.r} duas vezes.`] }),
    numberQuestion({ id: `${prefix}02`, phase: "diagnostic", sector: cfg.sector, difficulty: 2, topic: "pa_previous", value: cfg.paDec.a1 - cfg.paDec.r,
      prompt: `Em ${cfg.name}, ${cfg.paDec.label} aparecem como ${fmt(pDec)}. Qual era o valor imediatamente anterior ao primeiro registro?`,
      explanation: `Como a variação é ${cfg.paDec.r}, voltar um ciclo exige desfazer essa variação.`, hints: ["Descubra a diferença constante.", "Volte um ciclo realizando a operação inversa."] }),
    numberQuestion({ id: `${prefix}03`, phase: "diagnostic", sector: cfg.sector, difficulty: 2, topic: "pg_two_steps", value: pgTwoAhead,
      prompt: `Em ${cfg.name}, ${cfg.pgInc.label} registraram ${fmt(gInc)}. Mantendo o padrão por mais dois ciclos, qual será o último valor?`,
      explanation: `A razão é ${qInc}; duas multiplicações adicionais produzem ${pgTwoAhead}.`, hints: ["Compare os quocientes.", `Multiplique por ${qInc} duas vezes.`] }),
    numberQuestion({ id: `${prefix}04`, phase: "diagnostic", sector: cfg.sector, difficulty: 2, topic: "pg_previous", value: cfg.pgAlt.a1,
      prompt: `Em ${cfg.name}, ${cfg.pgAlt.label} aparecem como ${fmt(gAlt.slice(1))}. Qual era o valor do ciclo imediatamente anterior?`,
      explanation: `Os valores são multiplicados por ${qAlt}; portanto, o registro anterior era ${cfg.pgAlt.a1}.`, hints: ["Descubra o fator constante.", `Divida o primeiro registro por ${qAlt}.`] }),
    choiceQuestion({ id: `${prefix}05`, phase: "diagnostic", sector: cfg.sector, difficulty: 2, topic: "classification_other", value: "OUTRA",
      prompt: `As leituras de ${cfg.other.label} são ${fmt(cfg.other.values)}. Classifique.`, options: ["PA", "PG", "OUTRA"],
      explanation: `É OUTRA: ${cfg.other.reason}.`, hints: ["Teste diferença e quociente.", cfg.other.reason] }),
    numberQuestion({ id: `${prefix}06`, phase: "diagnostic", sector: cfg.sector, difficulty: 3, topic: "pa_two_missing", value: missingPa[0] + missingPa[1],
      prompt: `Dois registros de ${cfg.paInc.label} se perderam: ${cfg.paInc.a1}, __, __, ${cfg.paInc.a1 + 3 * cfg.paInc.r}. Qual é a soma dos dois valores ausentes?`,
      explanation: `Os termos ausentes são ${missingPa.join(" e ")}; a soma é ${missingPa[0] + missingPa[1]}.`, hints: ["Divida a variação total em três intervalos iguais.", "Encontre os dois termos e some-os."] }),
    numberQuestion({ id: `${prefix}07`, phase: "diagnostic", sector: cfg.sector, difficulty: 3, topic: "pg_two_missing", value: missingPg[0] + missingPg[1],
      prompt: `Dois registros de ${cfg.pgInc.label} se perderam: ${cfg.pgInc.a1}, __, __, ${geometricTerm(cfg.pgInc.a1, cfg.pgInc.q, 3)}. Qual é a soma dos dois valores ausentes?`,
      explanation: `Os termos ausentes são ${missingPg.join(" e ")}; a soma é ${missingPg[0] + missingPg[1]}.`, hints: ["Descubra o fator constante.", "Encontre os dois termos e some-os."] }),
    numberQuestion({ id: `${prefix}08`, phase: "diagnostic", sector: cfg.sector, difficulty: 2, topic: "pa_ratio", value: cfg.paDec.r,
      prompt: `Qual é a razão da sequência de ${cfg.paDec.label}: ${fmt(pDec)}?`,
      explanation: `A diferença constante é ${cfg.paDec.r}.`, hints: ["Subtraia o primeiro termo do segundo.", "Mantenha o sinal."] }),
    numberQuestion({ id: `${prefix}09`, phase: "diagnostic", sector: cfg.sector, difficulty: 3, topic: "pg_gain", value: geometricTerm(cfg.pgInc.a1, cfg.pgInc.q, 2) - cfg.pgInc.a1,
      prompt: `Em ${cfg.name}, ${cfg.pgInc.label} partem de ${cfg.pgInc.a1} e são multiplicados por ${qInc} a cada ciclo. Qual é o aumento total após dois ciclos completos?`,
      explanation: `Após dois ciclos, o valor é ${geometricTerm(cfg.pgInc.a1, cfg.pgInc.q, 2)}; o aumento foi ${geometricTerm(cfg.pgInc.a1, cfg.pgInc.q, 2) - cfg.pgInc.a1}.`, hints: ["Calcule o valor após duas multiplicações.", "Subtraia o valor inicial do resultado."] }),
    numberQuestion({ id: `${prefix}10`, phase: "diagnostic", sector: cfg.sector, difficulty: 3, topic: "pa_nth", value: paNth,
      prompt: `${capitalize(cfg.paInc.label)} começam em ${cfg.paInc.a1} e aumentam ${cfg.paInc.r} por ciclo. Qual é o ${cfg.paInc.n}º termo?`,
      explanation: `${cfg.paInc.a1}+(${cfg.paInc.n}-1)·${cfg.paInc.r}=${paNth}.`, hints: ["Há n-1 acréscimos.", "Use a₁+(n-1)r."] }),
    numberQuestion({ id: `${prefix}11`, phase: "diagnostic", sector: cfg.sector, difficulty: 3, topic: "pg_nth", value: pgNth,
      prompt: `${capitalize(cfg.pgInc.label)} começam em ${cfg.pgInc.a1} e são multiplicados por ${qInc} por ciclo. Qual é o ${cfg.pgInc.n}º termo?`,
      explanation: `${cfg.pgInc.a1}·${formatPowerBase(cfg.pgInc.q)}^(${cfg.pgInc.n}-1)=${formatNumber(pgNth)}.`, hints: ["Há n-1 multiplicações.", "Use a₁·q^(n-1)."] }),
    choiceQuestion({ id: `${prefix}12`, phase: "diagnostic", sector: cfg.sector, difficulty: 3, topic: "compare_models", value: comparisonWinner,
      prompt: `Em ${cfg.name}, o plano A começa com ${cfg.paInc.a1} unidades de ${cfg.paInc.label} e soma ${cfg.paInc.r} por ciclo. O plano B começa com ${cfg.pgAlt.a1} unidades de ${cfg.pgAlt.label} e multiplica por ${qAlt}. Qual plano terá o maior valor no ${comparisonCycle}º ciclo?`,
      options: ["A", "B", "Valores iguais"], explanation: `No ${comparisonCycle}º ciclo, A vale ${paAtComparison} e B vale ${pgAltAtComparison}.`, hints: ["Calcule quatro transformações em cada plano.", "Compare os dois resultados finais."] }),
    choiceQuestion({ id: `${prefix}13`, phase: "diagnostic", sector: cfg.sector, difficulty: 3, topic: "pa_formula_negative", value: `A: ${cfg.paDec.a1}${cfg.paDec.r}(n-1)`,
      prompt: `Escolha o termo geral de ${cfg.paDec.label}, que começa em ${cfg.paDec.a1} e varia ${cfg.paDec.r} por ciclo.`,
      options: [`A: ${cfg.paDec.a1}${cfg.paDec.r}(n-1)`, `B: ${cfg.paDec.a1}·${Math.abs(cfg.paDec.r)}^(n-1)`, `C: ${cfg.paDec.a1}+${Math.abs(cfg.paDec.r)}(n-1)`],
      explanation: `A expressão correta mantém a razão negativa ${cfg.paDec.r}.`, hints: ["Use a₁+(n-1)r.", "Mantenha o sinal da variação."] }),
    numberQuestion({ id: `${prefix}14`, phase: "diagnostic", sector: cfg.sector, difficulty: 4, topic: "pa_threshold", value: below.n,
      prompt: `${capitalize(cfg.paDec.label)} começam em ${cfg.paDec.a1} e variam ${cfg.paDec.r} por ciclo. Em qual ciclo ficam abaixo de ${cfg.paDec.threshold} pela primeira vez?`,
      explanation: `No ciclo ${below.n}, o valor é ${formatNumber(below.value)}.`, hints: ["Escreva os termos ou use a fórmula.", "Procure o primeiro valor estritamente menor."] }),
    numberQuestion({ id: `${prefix}15`, phase: "diagnostic", sector: cfg.sector, difficulty: 4, topic: "pg_threshold", value: above.n,
      prompt: `${capitalize(cfg.pgInc.label)} começam em ${cfg.pgInc.a1} e são multiplicados por ${qInc}. Em qual ciclo ultrapassam ${cfg.pgInc.threshold} pela primeira vez?`,
      explanation: `No ciclo ${above.n}, o valor é ${formatNumber(above.value)}.`, hints: ["Gere os termos sucessivos.", "Procure o primeiro valor estritamente maior."] }),
    choiceQuestion({ id: `${prefix}16`, phase: "diagnostic", sector: cfg.sector, difficulty: 4, topic: "error_analysis",
      prompt: `Um operador afirmou que ${fmt(cfg.other.values)} é PA porque há uma regra. Qual avaliação está correta para ${cfg.other.label}?`,
      options: ["A: É PA, pois toda sequência que possui uma regra é uma PA.", "B: É PG, pois os termos apresentam o mesmo quociente.", `C: É outra sequência, pois ${cfg.other.reason.toLocaleLowerCase("pt-BR")}.`],
      value: `C: É outra sequência, pois ${cfg.other.reason.toLocaleLowerCase("pt-BR")}.`, explanation: "Ter uma regra não basta; PA exige diferença constante.",
      hints: ["Toda sequência tem uma regra, mas PA exige algo específico.", "Calcule as diferenças."] }),
    numberQuestion({ id: `${prefix}17`, phase: "diagnostic", sector: cfg.sector, difficulty: 3, topic: "pa_inverse", value: cfg.paInc.n,
      prompt: `Em ${cfg.name}, ${cfg.paInc.label} começam em ${cfg.paInc.a1} e aumentam ${cfg.paInc.r} por ciclo. Em qual ciclo atingem exatamente ${paNth}?`,
      explanation: `São necessários ${cfg.paInc.n - 1} aumentos; o alvo aparece no ciclo ${cfg.paInc.n}.`, hints: ["Compare o alvo com o valor inicial.", "Divida a diferença pela razão e lembre do primeiro ciclo."] }),
    numberQuestion({ id: `${prefix}18`, phase: "diagnostic", sector: cfg.sector, difficulty: 3, topic: "pa_total_variation", value: paDecNth - cfg.paDec.a1,
      prompt: `Em ${cfg.name}, ${cfg.paDec.label} começam em ${cfg.paDec.a1} e variam ${cfg.paDec.r} por ciclo. Qual é a variação total, com sinal, até o ${cfg.paDec.n}º termo?`,
      explanation: `O ${cfg.paDec.n}º termo é ${paDecNth}; a variação total é ${paDecNth - cfg.paDec.a1}.`, hints: ["Existem n-1 intervalos.", "Multiplique a razão pelo número de intervalos e mantenha o sinal."] }),
    numberQuestion({ id: `${prefix}19`, phase: "diagnostic", sector: cfg.sector, difficulty: 4, topic: "two_stage_correction", value: paDecNth + cfg.correction,
      prompt: `Em ${cfg.name}, ${cfg.paDec.label} começam em ${cfg.paDec.a1} e variam ${cfg.paDec.r} por ciclo. No ${cfg.paDec.n}º ciclo, uma correção de emergência acrescenta ${cfg.correction} unidades. Qual é o valor final?`,
      explanation: `Antes da correção, o valor é ${paDecNth}; depois, fica ${paDecNth + cfg.correction}.`, hints: ["Calcule primeiro o termo da PA.", "Só depois aplique a correção de emergência."] }),
    numberQuestion({ id: `${prefix}20`, phase: "diagnostic", sector: cfg.sector, difficulty: 4, topic: "pg_nth_integer", value: pgReviewNth,
      prompt: `${capitalize(cfg.pgIntegerReview.label)} começam com ${cfg.pgIntegerReview.a1} unidades, e o total é multiplicado por ${cfg.pgIntegerReview.q} a cada ciclo. Qual é o ${cfg.pgIntegerReview.n}º termo?`,
      explanation: `${cfg.pgIntegerReview.a1}·${cfg.pgIntegerReview.q}^(${cfg.pgIntegerReview.n}-1)=${formatNumber(pgReviewNth)}.`, hints: ["Há n-1 multiplicações.", "Use a₁·q^(n-1)."] }),
    numberQuestion({ id: `${prefix}21`, phase: "diagnostic", sector: cfg.sector, difficulty: 4, topic: "integrated_comparison", value: integratedDifference,
      prompt: `No ${cfg.paInc.n}º ciclo de ${cfg.name}, ${cfg.paInc.label} chegam a ${paNth}. Já ${cfg.pgIntegerReview.label} chegam a ${pgReviewNth}. Qual é a diferença absoluta entre os dois valores?`,
      explanation: `A diferença absoluta é |${paNth} − ${pgReviewNth}| = ${integratedDifference}.`, hints: ["Os dois valores já estão informados.", "Subtraia o menor do maior."] }),
  ];
}

for (const cfg of sectorConfigs) questions.push(...revisedDiagnostics(cfg));

function branchSet({ branch, phase, sector, code, name, context, sequence, classification, ratio, formula, requestedN, output, benefit }) {
  const optionsClass = ["PA", "PG", "OUTRA"];
  const formulaOptions = classification === "PA"
    ? [formula, `${sequence[0]}·${Math.abs(ratio)}^(n-1)`, `${ratio}+${sequence[0]}n`]
    : [formula, `${sequence[0]}+${ratio}(n-1)`, `${ratio}·${sequence[0]}^n`];
  return [
    choiceQuestion({ id: `${code}1`, phase, sector, branch, difficulty: 2, topic: "branch_classification", value: classification,
      prompt: `${name}: ${context} Os registros são ${fmt(sequence)}. Classifique.`, options: optionsClass,
      explanation: `${classification} de razão ${ratio}.`, hints: ["Compare diferenças e quocientes.", `A razão correta é ${ratio}.`] }),
    numberQuestion({ id: `${code}2`, phase, sector, branch, difficulty: 3, topic: "branch_ratio", value: ratio,
      prompt: `${name}: determine a razão dos registros ${fmt(sequence)}.`,
      explanation: `A razão é ${ratio}.`, hints: [classification === "PA" ? "Subtraia termos consecutivos." : "Divida termos consecutivos.", "Confirme em mais de um par."] }),
    choiceQuestion({ id: `${code}3`, phase, sector, branch, difficulty: 3, topic: "branch_formula", value: formulaOptions[0],
      prompt: `${name}: escolha o termo geral compatível com ${fmt(sequence)}.`, options: formulaOptions,
      explanation: `O modelo é ${formula}.`, hints: [classification === "PA" ? "Use a₁+(n-1)r." : "Use a₁·q^(n-1).", `Substitua a₁=${sequence[0]} e razão ${ratio}.`] }),
    // O modelo aparece no próprio enunciado: a explicação não pode ser o primeiro lugar onde ele surge.
    numberQuestion({ id: `${code}4`, phase, sector, branch, difficulty: 4, topic: "branch_nth", value: output, outputValue: output,
      prompt: `${name}: ${context} Usando o modelo aₙ = ${prettyFormula(formula)}, calcule o ${requestedN}º termo. Esse valor será enviado ao Escudo Helios.`,
      formulaSpoken: `Leitura do modelo: ${spokenFormula(formula)}.`,
      explanation: `aₙ = ${prettyFormula(formula)} produz ${output} no termo ${requestedN}. ${benefit}`, hints: ["Substitua n no termo geral.", `O resultado precisa ser ${classification === "PA" ? "obtido após n-1 acréscimos" : "obtido após n-1 multiplicações"}.`] }),
  ];
}

const welcomed = [
  { sector: "life_support", code: "SV-A", name: "Suporte à Vida", context: "A margem dos filtros de quarentena cai sete unidades por ciclo.", sequence: [34,27,20,13], classification: "PA", ratio: -7, formula: "34-7(n-1)", requestedN: 5, output: 6, benefit: "Filtros isolados." },
  { sector: "energy", code: "EN-A", name: "Energia", context: "O módulo alienígena triplica a recuperação energética a cada pulso.", sequence: [2,6,18], classification: "PG", ratio: 3, formula: "2·3^(n-1)", requestedN: 3, output: 18, benefit: "Esterilização energizada." },
  { sector: "biohabitat", code: "BI-A", name: "Biohabitat", context: "O neutralizador libera dez bandejas adicionais por ciclo.", sequence: [14,24,34,44], classification: "PA", ratio: 10, formula: "14+10(n-1)", requestedN: 5, output: 54, benefit: "Contaminação reduzida." },
  { sector: "communications", code: "CO-A", name: "Comunicação", context: "O tradutor triplica os blocos decodificados por ciclo.", sequence: [2,6,18,54], classification: "PG", ratio: 3, formula: "2·3^(n-1)", requestedN: 5, output: 162, benefit: "Instruções de Phi traduzidas." },
];

for (const item of welcomed) questions.push(...branchSet({ ...item, branch: "phi_welcomed", phase: "branch_welcome" }));

const denied = [
  { sector: "life_support", code: "SV-B", name: "Suporte à Vida", context: "A reserva de pressão cai doze unidades após cada impacto.", sequence: [65,53,41,29], classification: "PA", ratio: -12, formula: "65-12(n-1)", requestedN: 5, output: 17, benefit: "Seção danificada isolada." },
  { sector: "energy", code: "EN-B", name: "Energia", context: "As microrredes restauram oito circuitos por ciclo.", sequence: [5,13,21,29], classification: "PA", ratio: 8, formula: "5+8(n-1)", requestedN: 4, output: 29, benefit: "Rota alternativa energizada." },
  { sector: "biohabitat", code: "BI-B", name: "Biohabitat", context: "A reserva alimentar recebe dez bandejas protegidas por isolamento.", sequence: [1,11,21,31], classification: "PA", ratio: 10, formula: "1+10(n-1)", requestedN: 5, output: 41, benefit: "Reserva alimentar estabilizada." },
  { sector: "communications", code: "CO-B", name: "Comunicação", context: "O enlace de emergência recupera quinze canais por ciclo.", sequence: [8,23,38,53], classification: "PA", ratio: 15, formula: "8+15(n-1)", requestedN: 4, output: 53, benefit: "Enlace de emergência restabelecido." },
];

for (const item of denied) questions.push(...branchSet({ ...item, branch: "phi_denied", phase: "branch_deny" }));

// 6 variações de desempate Hipátia, com operações diferentes entre si.
questions.push(
  numberQuestion({ id: "HI-001", phase: "hipatia", sector: "all", branch: "tie", difficulty: 3, topic: "shared_next", value: 30,
    prompt: "Protocolo Hipátia: os setores reuniram 6, 12, 18, 24 unidades. Qual é o próximo valor?",
    explanation: "É uma PA de razão 6; o próximo valor é 30.", hints: ["Compare as diferenças.", "Some a razão ao último valor."], timeSeconds: 90, tags: ["viable", "intersector"] }),
  numberQuestion({ id: "HI-002", phase: "hipatia", sector: "all", branch: "tie", difficulty: 3, topic: "shared_missing", value: 36,
    prompt: "Protocolo Hipátia: a sequência integrada é 4, 12, __, 108. Qual valor foi perdido?",
    explanation: "É uma PG de razão 3; o termo ausente é 36.", hints: ["Compare o primeiro salto.", "Multiplique 12 pela mesma razão."], timeSeconds: 90, tags: ["viable", "intersector"] }),
  numberQuestion({ id: "HI-003", phase: "hipatia", sector: "all", branch: "tie", difficulty: 3, topic: "shared_cycle", value: 8,
    prompt: "Protocolo Hipátia: a reserva começa em 100 unidades e perde 9 por ciclo. Em qual ciclo ela atinge 37 unidades?",
    explanation: "São sete perdas de 9; contando o valor inicial, o alvo aparece no oitavo ciclo.", hints: ["Calcule a diferença entre 100 e 37.", "Divida pela razão e conte o ciclo inicial."], timeSeconds: 100, tags: ["viable", "intersector"] }),
  numberQuestion({ id: "HI-004", phase: "hipatia", sector: "all", branch: "tie", difficulty: 4, topic: "shared_capacity", value: 23,
    prompt: "Protocolo Hipátia: o sinal integrado segue 5, 15, 45, 135. A capacidade segura é 112. Quantas unidades excedem o limite?",
    explanation: "O valor 135 excede 112 em 23 unidades.", hints: ["Use o último valor observado.", "Subtraia a capacidade segura do valor observado."], timeSeconds: 100, tags: ["not_viable", "intersector"] }),
  numberQuestion({ id: "HI-005", phase: "hipatia", sector: "all", branch: "tie", difficulty: 4, topic: "shared_safe_cycles", value: 4,
    prompt: "Protocolo Hipátia: uma carga começa em 7 e dobra a cada ciclo. O limite é 60. Quantos ciclos, contando o inicial, permanecem dentro do limite?",
    explanation: "Os valores seguros são 7, 14, 28 e 56; portanto, quatro ciclos.", hints: ["Liste os valores enquanto não ultrapassarem 60.", "Conte também o ciclo inicial."], timeSeconds: 110, tags: ["viable", "intersector"] }),
  choiceQuestion({ id: "HI-006", phase: "hipatia", sector: "all", branch: "tie", difficulty: 4, topic: "shared_error_analysis",
    prompt: "Protocolo Hipátia: um operador classificou 3, 8, 15, 24 como PA porque os termos crescem. Qual análise está correta?",
    options: ["A: É PA, pois toda sequência crescente possui razão constante.", "B: É PG, pois todo termo é maior que o anterior.", "C: É outra sequência, pois as diferenças 5, 7 e 9 não são constantes."],
    value: "C: É outra sequência, pois as diferenças 5, 7 e 9 não são constantes.", explanation: "Crescer não basta para caracterizar PA ou PG.",
    hints: ["Calcule as diferenças consecutivas.", "Verifique se elas permanecem constantes."], timeSeconds: 110, tags: ["not_viable", "intersector"] }),
);

// 8 questões de integração e encerramento.
questions.push(
  choiceQuestion({ id: "IN-001", phase: "integrated", branch: "phi_welcomed", difficulty: 2, topic: "final_classification", value: "PG",
    prompt: "As saídas dos setores foram 6, 18, 54, 162. Classifique o protocolo.", options: ["PA", "PG", "OUTRA"],
    explanation: "PG de razão 3.", hints: ["Compare quocientes.", "Cada saída triplica."] }),
  numberQuestion({ id: "IN-002", phase: "integrated", branch: "phi_welcomed", difficulty: 3, topic: "final_next", value: 486,
    prompt: "No protocolo 6, 18, 54, 162, qual é a próxima saída necessária para ativar o escudo?",
    explanation: "162×3=486.", hints: ["É uma PG.", "Triplique 162."] }),
  choiceQuestion({ id: "IN-003", phase: "integrated", branch: "phi_denied", difficulty: 2, topic: "final_classification", value: "PA",
    prompt: "As saídas dos setores foram 17, 29, 41, 53. Classifique o protocolo.", options: ["PA", "PG", "OUTRA"],
    explanation: "PA de razão 12.", hints: ["Compare diferenças.", "Cada saída acrescenta 12."] }),
  numberQuestion({ id: "IN-004", phase: "integrated", branch: "phi_denied", difficulty: 3, topic: "final_next", value: 65,
    prompt: "No protocolo 17, 29, 41, 53, qual é a próxima saída necessária para ativar o escudo?",
    explanation: "53+12=65.", hints: ["É uma PA.", "Some 12."] }),
  choiceQuestion({ id: "IN-005", phase: "integrated", difficulty: 3, topic: "formula_match", value: "A: 6·3^(n-1)",
    prompt: "Qual expressão representa 6, 18, 54, 162?", options: ["A: 6·3^(n-1)", "B: 6+3(n-1)", "C: 3·6^(n-1)"],
    explanation: "Primeiro termo 6 e razão 3.", hints: ["É crescimento multiplicativo.", "A razão é a base da potência."] }),
  choiceQuestion({ id: "IN-006", phase: "integrated", difficulty: 3, topic: "formula_match", value: "B: 17+12(n-1)",
    prompt: "Qual expressão representa 17, 29, 41, 53?", options: ["A: 17·12^(n-1)", "B: 17+12(n-1)", "C: 12+17(n-1)"],
    explanation: "Primeiro termo 17 e razão aditiva 12.", hints: ["É crescimento aditivo.", "Use a₁+(n-1)r."] }),
  choiceQuestion({ id: "IN-007", phase: "integrated", difficulty: 4, topic: "ethical_interpretation",
    prompt: "Qual alternativa representa melhor o papel da matemática na decisão sobre acolher Phi?",
    options: ["A: A matemática decidiu sozinha, eliminando qualquer responsabilidade humana.", "B: Os cálculos informaram riscos e possibilidades, mas a decisão também envolveu responsabilidade e valores.", "C: A matemática não forneceu nenhuma informação relevante para a decisão."],
    value: "B: Os cálculos informaram riscos e possibilidades, mas a decisão também envolveu responsabilidade e valores.",
    explanation: "Modelos apoiam decisões sem eliminar dimensões éticas.", hints: ["Pense no que os números mostraram.", "Depois pense no que eles não podiam decidir sozinhos."] }),
  choiceQuestion({ id: "IN-008", phase: "integrated", difficulty: 3, topic: "exit_ticket",
    prompt: "Qual procedimento permite distinguir PA, PG e outras sequências?",
    options: ["A: Verificar se os termos apenas aumentam ou diminuem.", "B: Comparar as diferenças para PA, os quocientes para PG e classificar como outra quando nenhuma dessas regularidades é constante.", "C: Observar somente o primeiro e o último termo."],
    value: "B: Comparar as diferenças para PA, os quocientes para PG e classificar como outra quando nenhuma dessas regularidades é constante.",
    explanation: "Síntese conceitual da oficina.", hints: ["Compare como um termo vira o seguinte.", "Pense em somar versus multiplicar."],
  }),
);

function validate(items) {
  const errors = [];
  const required = ["id", "phase", "sector", "branch", "difficulty", "topic", "responseType", "prompt", "answer", "explanation", "hints", "timeSeconds", "effects"];
  const ids = new Set();
  const prompts = new Set();
  for (const item of items) {
    for (const field of required) if (item[field] === undefined || item[field] === null || item[field] === "") errors.push(`${item.id ?? "SEM-ID"}: campo ausente ${field}`);
    if (ids.has(item.id)) errors.push(`ID duplicado: ${item.id}`);
    ids.add(item.id);
    const normalizedPrompt = item.prompt.trim().toLowerCase();
    if (prompts.has(normalizedPrompt)) errors.push(`Enunciado duplicado: ${item.id}`);
    prompts.add(normalizedPrompt);
    if (!Array.isArray(item.hints) || item.hints.length !== 2) errors.push(`${item.id}: precisa de duas pistas`);
    if (item.difficulty < 1 || item.difficulty > 4) errors.push(`${item.id}: dificuldade fora do intervalo`);
    if (!["number", "choice"].includes(item.responseType)) errors.push(`${item.id}: tipo de resposta não permitido (${item.responseType})`);
    if (!/^[A-ZÁÀÂÃÉÊÍÓÔÕÚÜÇ0-9]/.test(item.prompt.trim())) errors.push(`${item.id}: enunciado deve começar com letra maiúscula`);
    if (item.responseType === "choice" && (!Array.isArray(item.options) || item.options.length < 2)) errors.push(`${item.id}: alternativas inválidas`);
    if (item.responseType === "choice" && Array.isArray(item.options) && !item.options.includes(item.answer.value)) errors.push(`${item.id}: gabarito não corresponde a uma alternativa`);
    if (item.responseType === "number" && !Number.isInteger(item.answer.value)) errors.push(`${item.id}: resposta numérica precisa ser inteira`);
    if (item.responseType === "number" && item.answer.tolerance !== 0) errors.push(`${item.id}: resposta inteira deve usar tolerância zero`);
    if (EXTENDED_TIME_TOPICS.has(item.topic) && item.timeSeconds < 150) errors.push(`${item.id}: questão multietapas precisa de pelo menos 150 segundos`);
  }

  const expectedPhases = { warmup: 12, diagnostic: 84, branch_welcome: 16, branch_deny: 16, hipatia: 6, integrated: 8 };
  const phaseCounts = Object.fromEntries(Object.keys(expectedPhases).map((phase) => [phase, items.filter((q) => q.phase === phase).length]));
  for (const [phase, expected] of Object.entries(expectedPhases)) if (phaseCounts[phase] !== expected) errors.push(`${phase}: esperado ${expected}, encontrado ${phaseCounts[phase]}`);

  for (const cfg of sectorConfigs) {
    const count = items.filter((q) => q.phase === "diagnostic" && q.sector === cfg.sector).length;
    if (count !== 21) errors.push(`${cfg.sector}: esperado 21 diagnósticos, encontrado ${count}`);
  }

  const outputA = items.filter((q) => q.phase === "branch_welcome" && q.outputValue !== null).sort((a,b) => ["life_support","energy","biohabitat","communications"].indexOf(a.sector) - ["life_support","energy","biohabitat","communications"].indexOf(b.sector)).map((q) => q.outputValue);
  const outputB = items.filter((q) => q.phase === "branch_deny" && q.outputValue !== null).sort((a,b) => ["life_support","energy","biohabitat","communications"].indexOf(a.sector) - ["life_support","energy","biohabitat","communications"].indexOf(b.sector)).map((q) => q.outputValue);
  if (JSON.stringify(outputA) !== JSON.stringify([6,18,54,162])) errors.push(`Saídas da ramificação A inválidas: ${outputA}`);
  if (JSON.stringify(outputB) !== JSON.stringify([17,29,41,53])) errors.push(`Saídas da ramificação B inválidas: ${outputB}`);

  const auditIssues = auditBank(items);
  errors.push(...auditIssues);

  return { errors, phaseCounts, outputA, outputB, auditIssues };
}

const validation = validate(questions);
if (validation.errors.length) {
  console.error(validation.errors.join("\n"));
  process.exit(1);
}

const topics = {};
for (const item of questions) topics[item.topic] = (topics[item.topic] ?? 0) + 1;

const payload = {
  metadata: {
    title: "Horizonte Vermelho — Banco de questões",
    version: "2.4.0",
    date: "2026-12-08",
    count: questions.length,
    targetAudience: "1º ano do Ensino Médio",
    excludedContent: ["soma dos termos de PA", "soma dos termos de PG"],
    phaseCounts: validation.phaseCounts,
    topicCounts: topics,
  },
  questions,
};

fs.writeFileSync(outputPath, `${JSON.stringify(payload, null, 2)}\n`, "utf8");

const report = `# Validação do banco de questões\n\n- Data: 8 de dezembro de 2026.\n- Versão: ${payload.metadata.version}.\n- Total: **${questions.length} questões**.\n- IDs únicos: **${new Set(questions.map((q) => q.id)).size}**.\n- Enunciados duplicados: **0**.\n- Campos obrigatórios ausentes: **0**.\n- Itens com quantidade incorreta de pistas: **0**.\n- Saídas da ramificação Phi acolhido: **${validation.outputA.join(", ")}**.\n- Saídas da ramificação entrada negada: **${validation.outputB.join(", ")}**.\n\n## Distribuição por fase\n\n| Fase | Quantidade |\n|---|---:|\n${Object.entries(validation.phaseCounts).map(([phase,count]) => `| ${phase} | ${count} |`).join("\n")}\n\n## Verificações executadas\n\n- Estrutura mínima de cada questão.\n- Unicidade dos identificadores e dos enunciados.\n- Início dos enunciados com letra maiúscula.\n- Duas pistas graduais por item.\n- Dificuldade entre 1 e 4.\n- Somente respostas numéricas inteiras ou de múltipla escolha.\n- Tolerância zero em toda resposta numérica.\n- Vinte e uma questões diagnósticas contextualizadas por setor.\n- Variedade de operações: projeção, reconstrução, termos ausentes, comparação, limiar, análise de erro e cálculo em duas etapas.\n- Formação da PG final \`6, 18, 54, 162\`.\n- Formação da PA final \`17, 29, 41, 53\`.\n- Auditoria numérica central (\`src/app/questionAudit.ts\`): nenhum resíduo de ponto flutuante em respostas, saídas ou textos.\n- Auditoria de dados ausentes: todo enunciado que cita um modelo ou dados mostra o modelo ou a sequência na própria tela.\n- Problemas encontrados pela auditoria: **${validation.auditIssues.length}**.\n\n## Resultado\n\n**APROVADO NA VALIDAÇÃO ESTRUTURAL E ARITMÉTICA DO GERADOR.**\n\nA revisão pedagógica humana continua necessária durante o ensaio para calibrar clareza, dificuldade e tempo real de resposta.\n`;
fs.writeFileSync(reportPath, report, "utf8");

console.log(`Banco gerado: ${questions.length} questões`);
console.log(`JSON: ${outputPath}`);
console.log(`Relatório: ${reportPath}`);
