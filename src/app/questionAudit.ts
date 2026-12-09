/**
 * Auditoria automática do banco de questões.
 *
 * Usada pelo gerador (que interrompe a geração se houver problema) e pelos testes.
 * Detecta resíduo de ponto flutuante, tolerância zero em cálculo decimal e
 * enunciados que citam um modelo ou dados que não aparecem na tela.
 */
import { DECIMAL_TOLERANCE, hasFloatNoise } from "./numeric.ts";

export interface AuditableQuestion {
  id: string;
  responseType: string;
  prompt: string;
  data?: unknown;
  options?: string[] | null;
  answer: { value?: string | number; tolerance?: number; criteria?: string };
  explanation: string;
  hints: string[];
  outputValue?: number | null;
  tags?: string[];
}

/** Expressões que exigem um modelo, fórmula ou conjunto de dados visível. */
export const MODEL_REFERENCE = /usando o modelo|pelo modelo|com o modelo|segundo o modelo|de acordo com (a|o) (fórmula|modelo)|considere a sequência|usando os dados( acima)?|com os dados acima/i;

/** Fórmula explícita: `aₙ = ...`, `a_n = ...` ou termo geral com n. */
const EXPLICIT_MODEL = /a(ₙ|_n|\(n\))\s*=\s*[^.]*n/;

/** Pelo menos três números em lista, como `2, 4, 6`. */
const NUMBER_LIST = /-?\d+(?:[.,]\d+)?(?:\/\d+)?(?:\s*,\s*-?\d+(?:[.,]\d+)?(?:\/\d+)?){2,}/;

/** Cauda binária em texto: 0.9999999, 8,999999, 2.0000001 ou decimais com 7 casas ou mais. */
const TEXT_FLOAT_RESIDUE = /\d[.,]\d*(?:9{6,}|0{6,}[1-9])|\d\.\d{7,}/;

/** Razão ou dado decimal/fracionário no enunciado: 1/3, 0,5, 0.5. */
const NON_INTEGER_IN_PROMPT = /\d+\/\d+|\d[.,]\d+/;

function textFields(question: AuditableQuestion): Array<[string, string]> {
  const fields: Array<[string, string]> = [
    ["prompt", question.prompt],
    ["explanation", question.explanation],
    ...question.hints.map((hint, index): [string, string] => [`hints[${index}]`, hint]),
  ];
  (question.options ?? []).forEach((option, index) => fields.push([`options[${index}]`, option]));
  if (question.answer.criteria) fields.push(["answer.criteria", question.answer.criteria]);
  if (typeof question.answer.value === "string") fields.push(["answer.value", question.answer.value]);
  return fields;
}

export function auditQuestion(question: AuditableQuestion): string[] {
  const issues: string[] = [];
  const { id } = question;

  for (const [field, text] of textFields(question)) {
    if (TEXT_FLOAT_RESIDUE.test(text)) issues.push(`${id}: resíduo de ponto flutuante em ${field}: "${text}"`);
  }

  if (typeof question.answer.value === "number" && hasFloatNoise(question.answer.value)) {
    issues.push(`${id}: answer.value com resíduo de ponto flutuante (${question.answer.value})`);
  }
  if (typeof question.outputValue === "number" && hasFloatNoise(question.outputValue)) {
    issues.push(`${id}: outputValue com resíduo de ponto flutuante (${question.outputValue})`);
  }

  if (question.responseType === "number") {
    const value = question.answer.value;
    const tolerance = question.answer.tolerance ?? 0;
    const decimalCalculation = (typeof value === "number" && !Number.isInteger(value)) || NON_INTEGER_IN_PROMPT.test(question.prompt);
    if (decimalCalculation && tolerance < DECIMAL_TOLERANCE) {
      issues.push(`${id}: cálculo decimal com tolerância ${tolerance}; use pelo menos ${DECIMAL_TOLERANCE}`);
    }
    if (tolerance > 0.01) issues.push(`${id}: tolerância ${tolerance} larga demais; aceitaria respostas conceitualmente erradas`);
  }

  if (MODEL_REFERENCE.test(question.prompt)) {
    const hasData = question.data !== null && question.data !== undefined;
    const visible = EXPLICIT_MODEL.test(question.prompt) || NUMBER_LIST.test(question.prompt) || hasData;
    if (!visible) issues.push(`${id}: o enunciado cita um modelo ou dados que não aparecem na tela`);
  }

  return issues;
}

export function auditBank(questions: AuditableQuestion[]): string[] {
  const issues: string[] = [];
  const seen = new Set<string>();
  for (const question of questions) {
    if (seen.has(question.id)) issues.push(`ID duplicado: ${question.id}`);
    seen.add(question.id);
    issues.push(...auditQuestion(question));
  }
  return issues;
}
