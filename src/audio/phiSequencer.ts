import type { AudioEngine } from "./engine";
import { PHI_MESSAGE_GAP_MS, visibleText } from "./phiSpeech";

/**
 * Sequência da transmissão de Phi, fora do React.
 *
 * - `PhiSequencer` revela as mensagens uma a uma no ritmo dos bipes e guarda todos os seus timers.
 *   `interrupt()` cancela a fala e os timers na hora e mostra o texto inteiro.
 * - `PhiRunGate` lembra quais transmissões já foram interrompidas ou concluídas. Pausar e retomar
 *   não continua nem recomeça a mesma transmissão: uma nova reprodução precisa de uma nova chave.
 */

export interface PhiMessage {
  id: string;
  text: string;
}

export interface PhiSequenceState {
  /** Texto visível de cada mensagem. */
  texts: string[];
  /** Mensagem sendo falada agora; -1 quando parado. */
  current: number;
  running: boolean;
}

export type PhiEngine = Pick<AudioEngine, "speakPhi" | "play" | "cancelSpeech">;

export interface PhiTimers {
  setTimeout(callback: () => void, ms: number): unknown;
  clearTimeout(handle: unknown): void;
  setInterval(callback: () => void, ms: number): unknown;
  clearInterval(handle: unknown): void;
}

const defaultTimers: PhiTimers = {
  setTimeout: (callback, ms) => setTimeout(callback, ms),
  clearTimeout: (handle) => clearTimeout(handle as ReturnType<typeof setTimeout>),
  setInterval: (callback, ms) => setInterval(callback, ms),
  clearInterval: (handle) => clearInterval(handle as ReturnType<typeof setInterval>),
};

export const fullPhiState = (messages: PhiMessage[]): PhiSequenceState => ({ texts: messages.map((message) => message.text), current: -1, running: false });

export interface PhiSequencerOptions {
  engine: PhiEngine | null;
  messages: PhiMessage[];
  runKey: string;
  reduced?: boolean;
  /** Espera antes da primeira mensagem. */
  startDelayMs?: number;
  /** Toca o sinal de abertura no início. */
  openCue?: boolean;
  onUpdate: (state: PhiSequenceState) => void;
  /** Chamado só quando a transmissão termina inteira; interromper não chama. */
  onFinished?: () => void;
  timers?: PhiTimers;
  now?: () => number;
}

export class PhiSequencer {
  private stopped = false;
  private timer: unknown = null;
  private ticker: unknown = null;
  private cancelSpeech: (() => void) | null = null;
  private texts: string[];
  private readonly timers: PhiTimers;
  private readonly now: () => number;

  constructor(private readonly options: PhiSequencerOptions) {
    this.timers = options.timers ?? defaultTimers;
    this.now = options.now ?? (() => Date.now());
    this.texts = options.messages.map(() => "");
  }

  get isRunning(): boolean {
    return !this.stopped;
  }

  start(): void {
    const { engine, messages, runKey, reduced, startDelayMs = 0, openCue = true } = this.options;
    if (this.stopped) return;
    if (reduced) {
      // Movimento reduzido: texto inteiro e um único motivo curto.
      this.options.onUpdate(fullPhiState(messages));
      const handle = engine?.speakPhi(messages.map((message) => message.text).join(" "), `${runKey}:motivo`, { reduced: true });
      this.cancelSpeech = handle ? handle.cancel : null;
      this.stopped = true;
      return;
    }
    this.options.onUpdate({ texts: [...this.texts], current: 0, running: true });
    if (openCue) engine?.play("phi_open", { key: `${runKey}:abertura` });
    const firstDelay = startDelayMs + (openCue ? 400 : 0);
    if (firstDelay > 0) this.timer = this.timers.setTimeout(() => this.speak(0), firstDelay);
    else this.speak(0);
  }

  private clearTimers(): void {
    if (this.timer !== null) this.timers.clearTimeout(this.timer);
    if (this.ticker !== null) this.timers.clearInterval(this.ticker);
    this.timer = null;
    this.ticker = null;
  }

  private speak(index: number): void {
    if (this.stopped) return;
    const { engine, messages, runKey } = this.options;
    if (index >= messages.length) {
      // Um único fechamento, ao fim da transmissão inteira.
      this.stopped = true;
      this.clearTimers();
      engine?.play("phi_close", { key: `${runKey}:fechamento` });
      this.options.onFinished?.();
      this.options.onUpdate(fullPhiState(messages));
      return;
    }
    const message = messages[index];
    const handle = engine?.speakPhi(message.text, `${runKey}:${message.id}`, { frame: false }) ?? null;
    this.cancelSpeech = handle ? handle.cancel : null;
    const plan = handle?.plan;
    const totalMs = plan ? plan.totalMs : 0;
    const started = this.now();
    this.ticker = this.timers.setInterval(() => {
      if (this.stopped) return;
      this.texts[index] = plan ? visibleText(plan, this.now() - started) : message.text;
      this.options.onUpdate({ texts: [...this.texts], current: index, running: true });
    }, 40);
    this.timer = this.timers.setTimeout(() => {
      if (this.ticker !== null) this.timers.clearInterval(this.ticker);
      this.ticker = null;
      if (this.stopped) return;
      this.texts[index] = message.text;
      this.options.onUpdate({ texts: [...this.texts], current: index, running: true });
      this.timer = this.timers.setTimeout(() => this.speak(index + 1), PHI_MESSAGE_GAP_MS);
    }, totalMs);
  }

  /** Fechar, avançar, pausar ou desmontar: fala e timers param na hora; o texto aparece inteiro. */
  interrupt(): void {
    const wasRunning = !this.stopped;
    this.stopped = true;
    this.clearTimers();
    this.cancelSpeech?.();
    this.cancelSpeech = null;
    this.options.engine?.cancelSpeech();
    if (wasRunning) this.options.onUpdate(fullPhiState(this.options.messages));
  }
}

/**
 * Decide se uma transmissão pode tocar. Uma chave que começou e depois ficou inativa
 * (pausa, avanço de fase) ou terminou fica gasta: retomar não a continua.
 */
export class PhiRunGate {
  private started: string | null = null;
  private readonly spent = new Set<string>();

  /** Verdadeiro se a transmissão deve começar agora. */
  observe(runKey: string | null, active: boolean): boolean {
    if (!runKey) return false;
    if (this.spent.has(runKey)) return false;
    if (!active) {
      if (this.started === runKey) this.spent.add(runKey);
      return false;
    }
    this.started = runKey;
    return true;
  }

  /** A transmissão terminou inteira. */
  complete(runKey: string): void {
    this.spent.add(runKey);
  }

  isSpent(runKey: string): boolean {
    return this.spent.has(runKey);
  }
}
