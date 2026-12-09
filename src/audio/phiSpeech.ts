/**
 * Fala sintetizada de Phi: bipes originais sincronizados com a revelação do texto.
 *
 * - Um bipe para cada grupo de 2 ou 3 caracteres.
 * - Bipe de 45 a 70 ms, intervalo de 25 a 40 ms.
 * - Pontuação controla as pausas: vírgula 180 ms, ponto 350 ms, reticências 600 ms.
 * - Curva tonal determinística por mensagem (sobe, desce ou arqueia, até ±3 semitons),
 *   gerada a partir do identificador. Repetir a mensagem repete a curva.
 * - Escala hexatônica lídia em dó (dó, ré, mi, fá sustenido, sol, lá): 523 a 880 Hz.
 * - Abertura e fechamento em 1320 e 1480 Hz, longe dos tons Quindar (2525 Hz).
 * - Nada de sample: um seno com um pouco de triângulo e uma modulação de frequência leve.
 */

export const PHI_SCALE_HZ = [523.25, 587.33, 659.25, 739.99, 783.99, 880] as const;
const PHI_SCALE_SEMITONES = [0, 2, 4, 6, 7, 9];
const BASE_HZ = 523.25;

export const PHI_PAUSES_MS = { word: 70, comma: 180, period: 350, ellipsis: 600, message: 0 } as const;

export interface PhiBeep {
  atMs: number;
  durMs: number;
  freq: number;
  /** Intervalo de caracteres revelado com este bipe: [start, end). */
  start: number;
  end: number;
}

export interface PhiRevealStep {
  atMs: number;
  /** Quantos caracteres do texto ficam visíveis a partir deste instante. */
  visible: number;
}

export interface PhiMotifNote {
  atMs: number;
  durMs: number;
  freq: number;
}

export type PhiContour = "rise" | "fall" | "arch";

export interface PhiSpeechPlan {
  messageId: string;
  text: string;
  contour: PhiContour;
  reduced: boolean;
  open: PhiMotifNote[];
  beeps: PhiBeep[];
  close: PhiMotifNote[];
  reveal: PhiRevealStep[];
  totalMs: number;
}

/** FNV-1a de 32 bits. */
export function hashString(value: string): number {
  let hash = 0x811c9dc5;
  for (let i = 0; i < value.length; i += 1) {
    hash ^= value.charCodeAt(i);
    hash = Math.imul(hash, 0x01000193) >>> 0;
  }
  return hash >>> 0;
}

/** Mulberry32: gerador pequeno e determinístico. */
export function seededRandom(seed: number): () => number {
  let a = seed >>> 0;
  return () => {
    a = (a + 0x6d2b79f5) >>> 0;
    let t = a;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

function contourAt(contour: PhiContour, progress: number): number {
  if (contour === "rise") return -3 + 6 * progress;
  if (contour === "fall") return 3 - 6 * progress;
  return 3 * Math.sin(Math.PI * progress) * 2 - 3;
}

function snapToScale(semitones: number): number {
  let best = PHI_SCALE_SEMITONES[0];
  for (const candidate of PHI_SCALE_SEMITONES) {
    if (Math.abs(candidate - semitones) < Math.abs(best - semitones)) best = candidate;
  }
  return BASE_HZ * 2 ** (best / 12);
}

const isPunctuation = (char: string) => /[.,;:!?…]/.test(char);
const isSpace = (char: string) => /\s/.test(char);

export interface PhiPlanOptions {
  /** Só um motivo curto e o texto inteiro de uma vez (movimento reduzido ou modo reduzido). */
  reduced?: boolean;
  /**
   * Inclui os sinais de abertura e fechamento na própria fala (padrão).
   * Numa transmissão com várias mensagens, a abertura e o fechamento tocam uma vez só, fora da fala.
   */
  frame?: boolean;
}

const OPEN: PhiMotifNote[] = [
  { atMs: 0, durMs: 90, freq: 1320 },
  { atMs: 110, durMs: 120, freq: 1480 },
];

export function planPhiSpeech(text: string, messageId: string, options: PhiPlanOptions = {}): PhiSpeechPlan {
  const seed = hashString(messageId);
  const random = seededRandom(seed);
  const contour: PhiContour = (["rise", "fall", "arch"] as const)[seed % 3];

  if (options.reduced) {
    const base = 1 + (seed % 3);
    const steps = contour === "rise" ? [0, 1, 2] : contour === "fall" ? [2, 1, 0] : [0, 2, 1];
    const motif = steps.map((step, index) => ({ atMs: index * 120, durMs: 90, freq: PHI_SCALE_HZ[base + step] }));
    return { messageId, text, contour, reduced: true, open: motif, beeps: [], close: [], reveal: [{ atMs: 0, visible: text.length }], totalMs: 400 };
  }

  const frame = options.frame !== false;
  const chars = [...text];
  const reveal: PhiRevealStep[] = [];
  const beeps: PhiBeep[] = [];
  const letterCount = chars.filter((char) => !isSpace(char) && !isPunctuation(char)).length || 1;
  let lettersSeen = 0;
  let cursor = frame ? 260 : 40; // depois do sinal de abertura, quando houver
  let index = 0;

  while (index < chars.length) {
    const char = chars[index];
    if (isSpace(char)) {
      cursor += PHI_PAUSES_MS.word;
      index += 1;
      reveal.push({ atMs: cursor, visible: index });
      continue;
    }
    if (isPunctuation(char)) {
      let end = index + 1;
      let pause: number = PHI_PAUSES_MS.comma;
      if (char === "…" || (char === "." && chars[index + 1] === "." && chars[index + 2] === ".")) {
        pause = PHI_PAUSES_MS.ellipsis;
        end = char === "…" ? index + 1 : index + 3;
      } else if (/[.!?]/.test(char)) {
        pause = PHI_PAUSES_MS.period;
      }
      reveal.push({ atMs: cursor, visible: end });
      cursor += pause;
      index = end;
      continue;
    }
    const size = random() < 0.5 ? 2 : 3;
    let end = index;
    while (end < chars.length && end - index < size && !isSpace(chars[end]) && !isPunctuation(chars[end])) end += 1;
    const progress = lettersSeen / letterCount;
    const jitter = Math.round((random() - 0.5) * 4);
    const freq = snapToScale(4 + contourAt(contour, progress) + jitter);
    const durMs = Math.round(45 + random() * 25);
    beeps.push({ atMs: cursor, durMs, freq, start: index, end });
    reveal.push({ atMs: cursor, visible: end });
    lettersSeen += end - index;
    cursor += durMs + Math.round(25 + random() * 15);
    index = end;
  }

  reveal.push({ atMs: cursor, visible: chars.length });
  if (!frame) return { messageId, text, contour, reduced: false, open: [], beeps, close: [], reveal, totalMs: cursor + 60 };
  const closeAt = cursor + 120;
  const close: PhiMotifNote[] = [
    { atMs: closeAt, durMs: 90, freq: 1480 },
    { atMs: closeAt + 110, durMs: 140, freq: 1320 },
  ];
  return { messageId, text, contour, reduced: false, open: OPEN, beeps, close, reveal, totalMs: closeAt + 260 };
}

/** Quantos caracteres devem aparecer após `elapsedMs`. */
export function visibleCharsAt(plan: PhiSpeechPlan, elapsedMs: number): number {
  let visible = 0;
  for (const step of plan.reveal) {
    if (step.atMs > elapsedMs) break;
    visible = Math.max(visible, step.visible);
  }
  return visible;
}

/** Texto visível, respeitando caracteres compostos. */
export function visibleText(plan: PhiSpeechPlan, elapsedMs: number): string {
  return [...plan.text].slice(0, visibleCharsAt(plan, elapsedMs)).join("");
}

export interface ScheduledSpeech {
  nodes: AudioNode[];
  sources: AudioScheduledSourceNode[];
  endTime: number;
}

/**
 * Agenda a fala inteira com poucos nós: um seno, um triângulo e um modulador lento,
 * todos atrás de um envelope automatizado. Cancelar é parar três osciladores.
 */
export function schedulePhiSpeech(ctx: BaseAudioContext, out: AudioNode, plan: PhiSpeechPlan, when: number): ScheduledSpeech {
  const notes: PhiMotifNote[] = [...plan.open, ...plan.beeps, ...plan.close];
  const env = ctx.createGain();
  const carrier = ctx.createOscillator();
  const body = ctx.createOscillator();
  const bodyGain = ctx.createGain();
  const lfo = ctx.createOscillator();
  const lfoDepth = ctx.createGain();
  carrier.type = "sine";
  body.type = "triangle";
  bodyGain.gain.value = 0.18;
  lfo.frequency.value = 5.5;
  lfoDepth.gain.value = 6; // poucos Hz de vibrato: modulação leve e lenta
  lfo.connect(lfoDepth);
  lfoDepth.connect(carrier.frequency);
  lfoDepth.connect(body.frequency);
  carrier.connect(env);
  body.connect(bodyGain);
  bodyGain.connect(env);
  env.connect(out);

  env.gain.setValueAtTime(0, when);
  for (const item of notes) {
    const start = when + item.atMs / 1000;
    const end = start + item.durMs / 1000;
    carrier.frequency.setValueAtTime(item.freq, start);
    body.frequency.setValueAtTime(item.freq, start);
    // Pequeno arco de altura dentro de cada bipe, como uma sílaba.
    carrier.frequency.linearRampToValueAtTime(item.freq * 1.02, start + (end - start) * 0.6);
    body.frequency.linearRampToValueAtTime(item.freq * 1.02, start + (end - start) * 0.6);
    env.gain.setValueAtTime(0, start);
    env.gain.linearRampToValueAtTime(0.32, start + 0.008);
    env.gain.setValueAtTime(0.32, Math.max(start + 0.008, end - 0.015));
    env.gain.linearRampToValueAtTime(0, end);
  }
  const endTime = when + plan.totalMs / 1000 + 0.05;
  [carrier, body, lfo].forEach((osc) => {
    osc.start(when);
    osc.stop(endTime);
  });
  return { nodes: [env, bodyGain, lfoDepth], sources: [carrier, body, lfo], endTime };
}

/** Texto canônico do tradutor (00_PLANEJAMENTO/04_narrativa_e_progressao_dramatica.md). */
export const PHI_TRANSMISSION: Array<{ id: string; text: string }> = [
  { id: "phi-01-traducao", text: "TRADUÇÃO PARCIAL ESTABELECIDA" },
  { id: "phi-02-identificacao", text: "Identificação aproximada: Phi. Nave Épsilon-21. Meu enlace foi destruído pelo início da tempestade." },
  { id: "phi-03-combustivel", text: "Combustível crítico. Proteção externa falhando. Não sobreviverei à frente principal." },
  { id: "phi-04-abrigo", text: "Solicito abrigo em seu compartimento de entrada." },
  { id: "phi-05-biologia", text: "Minha biologia não é igual à sua. Não posso garantir compatibilidade." },
  { id: "phi-06-tecnologia", text: "Possuo tecnologia capaz de reparar parte dos seus sistemas e ampliar o tempo de proteção." },
];

/** Intervalo entre as mensagens da transmissão. */
export const PHI_MESSAGE_GAP_MS = 900;
