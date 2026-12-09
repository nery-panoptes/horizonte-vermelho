/**
 * Ciclo de vida das legendas da TV, fora do React.
 *
 * - Legendas imediatas e agendadas (`delayMs`) passam por aqui; cada agendamento guarda o seu timer
 *   por chave e nunca se duplica.
 * - Cada cancelamento avança a época. Um callback só escreve na faixa se a época ainda for a sua e
 *   se a missão não estiver pausada, encerrada ou desmontada.
 * - Pausa: cancela tudo o que estava pendente, limpa a faixa e deixa só `[Pausa pedagógica]`,
 *   fixa até a retomada.
 * - FINISHED: cancela tudo, limpa a faixa e não aceita mais nada até a sessão ser reaberta.
 * - Retomar não ressuscita nada: uma chave cancelada fica gasta. Só eventos novos criam legendas.
 */

import type { TrackResult } from "./director";

export interface Caption {
  key: string;
  text: string;
  atMs: number;
  /** Fica na faixa até ser removida (a legenda da pausa). */
  sticky?: boolean;
}

export interface CaptionTimers {
  setTimeout(callback: () => void, ms: number): unknown;
  clearTimeout(handle: unknown): void;
}

export interface CaptionControllerOptions {
  onChange?: (captions: Caption[]) => void;
  now?: () => number;
  timers?: CaptionTimers;
  visibleMs?: number;
  max?: number;
}

export const CAPTION_VISIBLE_MS = 6_500;
export const MAX_CAPTIONS = 3;
export const PAUSE_CAPTION_KEY = "pausa-pedagogica";
export const PAUSE_CAPTION_TEXT = "[Pausa pedagógica]";
const MAX_SPENT_KEYS = 1_000;

const defaultTimers: CaptionTimers = {
  setTimeout: (callback, ms) => setTimeout(callback, ms),
  clearTimeout: (handle) => clearTimeout(handle as ReturnType<typeof setTimeout>),
};

interface PendingCaption {
  handle: unknown;
  epoch: number;
}

export class CaptionController {
  private list: Caption[] = [];
  private readonly pending = new Map<string, PendingCaption>();
  /** Chaves já mostradas, agendadas ou canceladas: nunca voltam. */
  private readonly spent = new Set<string>();
  private epoch = 0;
  private paused = false;
  private finished = false;
  private disposed = false;
  private expiry: unknown = null;
  private readonly onChange: (captions: Caption[]) => void;
  private readonly now: () => number;
  private readonly timers: CaptionTimers;
  private readonly visibleMs: number;
  private readonly max: number;

  constructor(options: CaptionControllerOptions = {}) {
    this.onChange = options.onChange ?? (() => undefined);
    this.now = options.now ?? (() => Date.now());
    this.timers = options.timers ?? defaultTimers;
    this.visibleMs = options.visibleMs ?? CAPTION_VISIBLE_MS;
    this.max = options.max ?? MAX_CAPTIONS;
  }

  get captions(): Caption[] {
    return this.list;
  }

  /** Chaves com legenda agendada ainda por aparecer. */
  get pendingKeys(): string[] {
    return [...this.pending.keys()];
  }

  get isPaused(): boolean {
    return this.paused;
  }

  get isFinished(): boolean {
    return this.finished;
  }

  private accepting(): boolean {
    return !this.disposed && !this.paused && !this.finished;
  }

  private spend(key: string): void {
    this.spent.add(key);
    if (this.spent.size > MAX_SPENT_KEYS) {
      const oldest = this.spent.values().next().value;
      if (oldest !== undefined) this.spent.delete(oldest);
    }
  }

  /** Mostra agora. Recusa durante a pausa, depois do fim e para chaves já usadas. */
  show(key: string, text: string): boolean {
    if (!this.accepting() || this.spent.has(key)) return false;
    this.spend(key);
    this.put({ key, text, atMs: this.now() });
    return true;
  }

  /** Agenda uma legenda. A mesma chave nunca é agendada duas vezes. */
  schedule(key: string, text: string, delayMs: number): boolean {
    if (delayMs <= 0) return this.show(key, text);
    if (!this.accepting() || this.spent.has(key)) return false;
    this.spend(key);
    const entry: PendingCaption = { handle: null, epoch: this.epoch };
    entry.handle = this.timers.setTimeout(() => {
      if (this.pending.get(key) !== entry) return;
      this.pending.delete(key);
      if (entry.epoch !== this.epoch || !this.accepting()) return;
      this.put({ key, text, atMs: this.now() });
    }, delayMs);
    this.pending.set(key, entry);
    return true;
  }

  /** Cancela todas as legendas agendadas (pausa, fim, PARAR TODOS OS SONS, desmontagem). */
  cancelPending(): void {
    this.epoch += 1;
    for (const entry of this.pending.values()) this.timers.clearTimeout(entry.handle);
    this.pending.clear();
  }

  /** Pausa Pedagógica: só a legenda da pausa fica na faixa. Repetir não faz nada. */
  enterPause(text: string = PAUSE_CAPTION_TEXT): void {
    if (this.disposed || this.finished || this.paused) return;
    this.paused = true;
    this.cancelPending();
    this.list = [{ key: PAUSE_CAPTION_KEY, text, atMs: this.now(), sticky: true }];
    this.clearExpiry();
    this.emit();
  }

  /** Fim da pausa: tira a legenda fixa. Nada do que foi cancelado volta. */
  leavePause(): void {
    if (!this.paused) return;
    this.paused = false;
    this.list = this.list.filter((caption) => !caption.sticky);
    this.emit();
    this.armExpiry();
  }

  /** FINISHED: cancela, limpa e fecha a faixa. */
  finish(): void {
    if (this.disposed) return;
    this.cancelPending();
    this.clearExpiry();
    const changed = this.list.length > 0;
    this.finished = true;
    this.paused = false;
    this.list = [];
    if (changed) this.emit();
  }

  /** Sessão reaberta (reinício). Os timers cancelados continuam cancelados. */
  reopen(): void {
    this.finished = false;
  }

  /** Desmontagem: nenhum timer fica vivo. */
  dispose(): void {
    if (this.disposed) return;
    this.cancelPending();
    this.clearExpiry();
    this.disposed = true;
  }

  private put(caption: Caption): void {
    this.list = [...this.list.filter((item) => item.key !== caption.key), caption].slice(-this.max);
    this.emit();
    this.armExpiry();
  }

  private emit(): void {
    if (!this.disposed) this.onChange(this.list);
  }

  private clearExpiry(): void {
    if (this.expiry !== null) this.timers.clearTimeout(this.expiry);
    this.expiry = null;
  }

  private armExpiry(): void {
    this.clearExpiry();
    if (this.disposed) return;
    const expiring = this.list.filter((caption) => !caption.sticky);
    if (expiring.length === 0) return;
    const oldest = Math.min(...expiring.map((caption) => caption.atMs));
    const wait = Math.max(0, oldest + this.visibleMs - this.now());
    this.expiry = this.timers.setTimeout(() => {
      this.expiry = null;
      const now = this.now();
      const kept = this.list.filter((caption) => caption.sticky || now - caption.atMs < this.visibleMs);
      if (kept.length !== this.list.length) {
        this.list = kept;
        this.emit();
      }
      this.armExpiry();
    }, wait);
  }
}

/** Alinha a faixa ao estado sincronizado: fim e pausa valem antes de qualquer legenda nova. */
export function syncCaptionGate(controller: CaptionController, gate: { finished: boolean; paused: boolean }, pauseText: string = PAUSE_CAPTION_TEXT): void {
  if (gate.finished) {
    controller.finish();
    return;
  }
  controller.reopen();
  if (gate.paused) controller.enterPause(pauseText);
  else controller.leavePause();
}

/**
 * Um passo da TV: primeiro o portão (fim e pausa), depois as legendas novas.
 * Usado pelo hook da TV e pelos testes, para que os dois sigam exatamente o mesmo caminho.
 */
export function routeCaptions(controller: CaptionController, gate: { finished: boolean; paused: boolean }, result: TrackResult, pauseText: string = PAUSE_CAPTION_TEXT): void {
  syncCaptionGate(controller, gate, pauseText);
  for (const control of result.controls) {
    if (control.kind === "resume") controller.show(control.key, control.caption);
  }
  for (const cue of result.cues) {
    if (cue.caption) controller.schedule(cue.key, cue.caption, cue.delayMs);
  }
}
