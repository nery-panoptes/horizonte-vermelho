/**
 * Normalização e apresentação numérica central do Horizonte Vermelho.
 *
 * É usada pelo aplicativo (correção de respostas) e pelo gerador do banco
 * (`ferramentas/gerar_banco_questoes.mjs`), que importa este arquivo pelo Node.
 * Por isso o módulo usa apenas TypeScript apagável: tipos, funções e constantes,
 * sem enum, namespace ou importação de outros módulos.
 */

/** Ruído relativo aceito ao comparar números de ponto flutuante (erro binário, não aproximação humana). */
export const BINARY_NOISE = 1e-12;

/** Tolerância das questões cujo cálculo passa por razão decimal ou fracionária. */
export const DECIMAL_TOLERANCE = 1e-9;

export interface Fraction {
  num: number;
  den: number;
}

function gcd(a: number, b: number): number {
  let x = Math.abs(a);
  let y = Math.abs(b);
  while (y !== 0) [x, y] = [y, x % y];
  return x || 1;
}

/** Fração reduzida, com denominador positivo. Aceita apenas inteiros. */
export function fraction(num: number, den = 1): Fraction {
  if (!Number.isInteger(num) || !Number.isInteger(den) || den === 0) throw new Error(`Fração inválida: ${num}/${den}`);
  const sign = den < 0 ? -1 : 1;
  const divisor = gcd(num, den);
  return { num: (sign * num) / divisor, den: (sign * den) / divisor };
}

export function isFraction(value: unknown): value is Fraction {
  return typeof value === "object" && value !== null && "num" in value && "den" in value;
}

export function fractionValue(value: Fraction): number {
  return value.num / value.den;
}

/** Potência exata de uma fração com expoente inteiro não negativo. */
export function fractionPower(base: Fraction, exponent: number): Fraction {
  if (!Number.isInteger(exponent) || exponent < 0) throw new Error(`Expoente inválido: ${exponent}`);
  return fraction(base.num ** exponent, base.den ** exponent);
}

/** Produto exato de um inteiro por uma fração. */
export function multiplyFraction(integer: number, value: Fraction): Fraction {
  return fraction(integer * value.num, value.den);
}

/**
 * Remove o resíduo binário de um resultado de ponto flutuante.
 * 0.9999999999999997 vira 1; 8.999999999999998 vira 9; 0.25 continua 0.25.
 */
export function cleanNumber(value: number): number {
  if (!Number.isFinite(value)) return value;
  const rounded = Math.round(value);
  if (Math.abs(value - rounded) <= DECIMAL_TOLERANCE * Math.max(1, Math.abs(value))) return rounded === 0 ? 0 : rounded;
  return Number(value.toPrecision(12));
}

/** Verdadeiro quando o número carrega resíduo de ponto flutuante. */
export function hasFloatNoise(value: number): boolean {
  return Number.isFinite(value) && cleanNumber(value) !== value;
}

/** Número ou fração em texto pt-BR: inteiros sem casas, frações como a/b, decimais com vírgula. */
export function formatNumber(value: number | Fraction): string {
  if (isFraction(value)) {
    const reduced = fraction(value.num, value.den);
    return reduced.den === 1 ? formatNumber(reduced.num) : `${reduced.num}/${reduced.den}`;
  }
  const clean = cleanNumber(value);
  if (Number.isInteger(clean)) return String(clean);
  return String(clean).replace(".", ",");
}

/** Base de potência: frações e negativos entre parênteses, para `(1/3)^(n-1)`. */
export function formatPowerBase(value: number | Fraction): string {
  const text = formatNumber(value);
  return /[/,-]/.test(text) ? `(${text})` : text;
}

/** Valor numérico de um inteiro ou fração. */
export function toNumber(value: number | Fraction): number {
  return isFraction(value) ? fractionValue(value) : value;
}

/**
 * Interpreta a resposta digitada no terminal.
 * Aceita: "1", " 1 ", "1,0", "1.0", "−6" (sinal de menos tipográfico), "-6", "1/3", "1,5/3".
 * Rejeita: vazio, texto, separador de milhar ambíguo ("1.000,5"), divisão por zero.
 */
export function parseNumericAnswer(raw: string): number | null {
  const text = raw.trim().replace(/\s+/g, "").replace(/[−–]/g, "-");
  if (text === "") return null;
  const parts = text.split("/");
  if (parts.length > 2) return null;
  const values = parts.map(parseDecimal);
  if (values.some((value) => value === null)) return null;
  if (values.length === 1) return values[0];
  const [numerator, denominator] = values as [number, number];
  if (denominator === 0) return null;
  return numerator / denominator;
}

function parseDecimal(text: string): number | null {
  if (text.includes(",") && text.includes(".")) return null;
  const normalized = text.replace(",", ".");
  if (!/^[+-]?(\d+(\.\d*)?|\.\d+)$/.test(normalized)) return null;
  const value = Number(normalized);
  return Number.isFinite(value) ? value : null;
}

/**
 * Compara a resposta recebida com o gabarito.
 * A tolerância da questão vale para cálculos decimais; o ruído binário relativo
 * só absorve erro de ponto flutuante, nunca uma aproximação humana como 0,99.
 */
export function numbersMatch(received: number, expected: number, tolerance = 0): boolean {
  if (!Number.isFinite(received) || !Number.isFinite(expected)) return false;
  const allowed = Math.max(0, tolerance) + BINARY_NOISE * Math.max(1, Math.abs(expected));
  return Math.abs(received - expected) <= allowed;
}
