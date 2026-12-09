import { ASSETS, CHANNEL_TEST_CUE, CHANNEL_TRIM, CUES, DUCK_LEVEL, LOOP_IDS, assetsUsedBy, type AssetId, type CueId, type LoopId } from "./cues";
import { DEFAULT_MIX, sliderToGain } from "./preferences";
import { planPhiSpeech, schedulePhiSpeech, type PhiSpeechPlan } from "./phiSpeech";
import { renderRecipe } from "./synth";
import { AUDIO_CHANNELS, type AudioChannel, type AudioMix, type EngineSnapshot, type EngineStatus } from "./types";

/**
 * Motor de áudio da oficina.
 *
 * - Nada toca antes de `unlock()`, que precisa ser chamado dentro de um gesto (clique ou toque).
 * - Todos os arquivos são baixados e decodificados no desbloqueio. Depois disso, nenhum som
 *   depende de rede.
 * - Eventos únicos tocam no máximo uma vez por chave (`play(id, { key })`).
 * - Laços são reconciliados: `setLoops` pode ser chamado a cada renderização sem reiniciar nada.
 * - Pausa: um aviso calmo e silêncio total. Retomada: a ambiência volta em fade-in.
 * - Sem Web Audio, o motor fica `unsupported` e todas as chamadas viram no-op.
 */

export interface EngineOptions {
  createContext?: () => AudioContext | null;
  fetchAsset?: (url: string) => Promise<ArrayBuffer>;
  /** Arquivos a decodificar no desbloqueio. O celular não carrega nenhum. */
  assets?: AssetId[];
  mix?: AudioMix;
}

interface ActiveSound {
  cueId: string;
  sources: AudioScheduledSourceNode[];
  nodes: AudioNode[];
  remaining: number;
  done: boolean;
}

interface ActiveLoop {
  id: LoopId;
  source: AudioBufferSourceNode;
  gain: GainNode;
  level: number;
}

export interface PlayOptions {
  /** Identificador único do evento (sessão, época e id). Repetido, não toca de novo. */
  key?: string;
  delayMs?: number;
}

export interface PhiSpeechHandle {
  plan: PhiSpeechPlan;
  /** false quando o texto aparece sem bipes (áudio bloqueado, pausado ou Phi desligado). */
  audible: boolean;
  cancel: () => void;
}

export const LOOP_FADE_IN_S = 1.2;
export const LOOP_FADE_OUT_S = 0.8;
export const RESUME_FADE_IN_S = 1.6;
export const PAUSE_STOP_S = 0.06;

function defaultContextFactory(): AudioContext | null {
  if (typeof window === "undefined") return null;
  const Ctor = window.AudioContext ?? (window as unknown as { webkitAudioContext?: typeof AudioContext }).webkitAudioContext;
  if (!Ctor) return null;
  try {
    return new Ctor({ latencyHint: "interactive" });
  } catch {
    return null;
  }
}

async function defaultFetch(url: string): Promise<ArrayBuffer> {
  const response = await fetch(url);
  if (!response.ok) throw new Error(`HTTP ${response.status}`);
  return response.arrayBuffer();
}

function decode(ctx: AudioContext, data: ArrayBuffer): Promise<AudioBuffer> {
  // Safari antigo só aceita a forma com callbacks.
  return new Promise((resolve, reject) => {
    const result = ctx.decodeAudioData(data, resolve, reject);
    if (result && typeof (result as Promise<AudioBuffer>).then === "function") (result as Promise<AudioBuffer>).then(resolve, reject);
  });
}

export class AudioEngine {
  private readonly createContext: () => AudioContext | null;
  private readonly fetchAsset: (url: string) => Promise<ArrayBuffer>;
  private readonly assetIds: AssetId[];
  private ctx: AudioContext | null = null;
  private master: GainNode | null = null;
  private duck: GainNode | null = null;
  private channels: Partial<Record<AudioChannel, GainNode>> = {};
  private readonly buffers = new Map<AssetId, AudioBuffer>();
  private readonly missing = new Set<AssetId>();
  private readonly sounds = new Set<ActiveSound>();
  private readonly loops = new Map<LoopId, ActiveLoop>();
  private readonly playedKeys = new Set<string>();
  private readonly listeners = new Set<(snapshot: EngineSnapshot) => void>();
  private desiredLoops: Partial<Record<LoopId, number>> = {};
  private speech: { sources: AudioScheduledSourceNode[]; nodes: AudioNode[]; timer: ReturnType<typeof setTimeout> | null } | null = null;
  private duckCount = 0;
  private mix: AudioMix;
  private status: EngineStatus = "locked";
  private paused = false;
  private halted = false;
  private finished = false;
  private disposed = false;
  private loading: Promise<void> | null = null;

  constructor(options: EngineOptions = {}) {
    this.createContext = options.createContext ?? defaultContextFactory;
    this.fetchAsset = options.fetchAsset ?? defaultFetch;
    this.assetIds = options.assets ?? assetsUsedBy();
    this.mix = { ...(options.mix ?? DEFAULT_MIX) };
  }

  // ------------------------------------------------------------ estado

  snapshot(): EngineSnapshot {
    return {
      status: this.status,
      paused: this.paused,
      halted: this.halted,
      finished: this.finished,
      loadedAssets: this.buffers.size,
      missingAssets: [...this.missing],
      activeLoops: [...this.loops.keys()],
      activeSounds: this.sounds.size,
      speaking: this.speech !== null,
    };
  }

  subscribe(listener: (snapshot: EngineSnapshot) => void): () => void {
    this.listeners.add(listener);
    listener(this.snapshot());
    return () => this.listeners.delete(listener);
  }

  private emit(): void {
    const snapshot = this.snapshot();
    this.listeners.forEach((listener) => listener(snapshot));
  }

  get isReady(): boolean {
    return this.status === "running" || this.status === "loading";
  }

  /** Nós de áudio que ainda podem soar: sons, laços e fala. Zero significa silêncio garantido. */
  activeNodeCount(): number {
    let count = this.loops.size;
    this.sounds.forEach((sound) => { count += sound.sources.length; });
    if (this.speech) count += this.speech.sources.length;
    return count;
  }

  getMix(): AudioMix {
    return { ...this.mix };
  }

  // ------------------------------------------------------------ desbloqueio

  /**
   * Libera o áudio. Chame direto do manipulador do clique: o contexto é criado e retomado
   * antes de qualquer `await`, como exigem Safari e Chrome.
   */
  unlock(): Promise<boolean> {
    if (this.disposed) return Promise.resolve(false);
    if (!this.ctx) {
      const ctx = this.createContext();
      if (!ctx) {
        this.status = "unsupported";
        this.emit();
        return Promise.resolve(false);
      }
      this.ctx = ctx;
      this.buildGraph(ctx);
      ctx.onstatechange = () => this.syncStatus();
    }
    const ctx = this.ctx;
    const resumed = ctx.state === "running" ? Promise.resolve() : ctx.resume();
    if (this.status === "locked" || this.status === "suspended") this.status = "loading";
    this.emit();
    if (!this.loading) this.loading = this.loadAssets(ctx);
    return Promise.all([resumed.catch(() => undefined), this.loading]).then(() => {
      this.syncStatus();
      return this.status === "running";
    });
  }

  private syncStatus(): void {
    if (!this.ctx || this.disposed) return;
    const state = this.ctx.state as string;
    const next: EngineStatus = state === "running" ? "running" : state === "closed" ? "unsupported" : "suspended";
    if (next === this.status) return;
    this.status = next;
    if (next === "running") this.applyLoops(LOOP_FADE_IN_S);
    this.emit();
  }

  private buildGraph(ctx: AudioContext): void {
    this.master = ctx.createGain();
    // Limitador de segurança: nada passa de cerca de −3 dBFS, mesmo com tudo no máximo.
    const limiter = ctx.createDynamicsCompressor();
    limiter.threshold.value = -6;
    limiter.knee.value = 3;
    limiter.ratio.value = 20;
    limiter.attack.value = 0.003;
    limiter.release.value = 0.25;
    this.master.connect(limiter);
    limiter.connect(ctx.destination);
    this.duck = ctx.createGain();
    this.duck.connect(this.master);
    for (const channel of AUDIO_CHANNELS) {
      const gain = ctx.createGain();
      gain.connect(channel === "ambience" ? this.duck : this.master);
      this.channels[channel] = gain;
    }
    this.applyMix(0);
  }

  private async loadAssets(ctx: AudioContext): Promise<void> {
    await Promise.all(this.assetIds.map(async (id) => {
      try {
        const data = await this.fetchAsset(ASSETS[id].url);
        this.buffers.set(id, await decode(ctx, data));
        this.missing.delete(id);
      } catch {
        // Um arquivo ausente não impede o resto: o cue fica mudo e a legenda continua.
        this.missing.add(id);
      }
    }));
    this.applyLoops(LOOP_FADE_IN_S);
    this.emit();
  }

  // ------------------------------------------------------------ mixagem

  setMix(mix: AudioMix): void {
    this.mix = { ...mix };
    this.applyMix(0.05);
    if (mix.phiMode === "off" || mix.muted) this.cancelSpeech();
    this.emit();
  }

  private channelGain(channel: AudioChannel): number {
    if (this.mix.muted) return 0;
    return sliderToGain(this.mix[channel]) * CHANNEL_TRIM[channel];
  }

  private applyMix(rampS: number): void {
    const ctx = this.ctx;
    if (!ctx || !this.master) return;
    const now = ctx.currentTime;
    const set = (param: AudioParam, value: number) => {
      param.cancelScheduledValues(now);
      param.setValueAtTime(param.value, now);
      if (rampS > 0) param.linearRampToValueAtTime(value, now + rampS);
      else param.setValueAtTime(value, now);
    };
    set(this.master.gain, this.mix.muted ? 0 : sliderToGain(this.mix.master));
    for (const channel of AUDIO_CHANNELS) {
      const node = this.channels[channel];
      if (node) set(node.gain, this.channelGain(channel));
    }
  }

  private canSound(): boolean {
    return Boolean(this.ctx) && this.status === "running" && !this.paused && !this.halted && !this.finished && !this.disposed;
  }

  // ------------------------------------------------------------ sons únicos

  /** Toca um som único. Devolve true se algo foi agendado. */
  play(cueId: CueId, options: PlayOptions = {}): boolean {
    if (options.key) {
      if (this.playedKeys.has(options.key)) return false;
      // Marca mesmo se não tocar agora: um evento perdido com o áudio bloqueado não toca depois.
      this.playedKeys.add(options.key);
      if (this.playedKeys.size > 2000) this.playedKeys.delete(this.playedKeys.values().next().value as string);
    }
    if (!this.canSound()) return false;
    const cue = CUES[cueId];
    if (cue.kind === "loop") return this.previewLoop(cueId as LoopId);
    if (cue.channel === "phi" && this.mix.phiMode === "off") return false;
    return this.schedule(cueId, (options.delayMs ?? 0) / 1000);
  }

  private schedule(cueId: CueId, delayS: number): boolean {
    const ctx = this.ctx!;
    const cue = CUES[cueId];
    const out = this.channels[cue.channel];
    if (!out) return false;
    const when = ctx.currentTime + 0.02 + Math.max(0, delayS);
    const cueGain = ctx.createGain();
    cueGain.gain.value = cue.gain;
    cueGain.connect(out);
    let sources: AudioScheduledSourceNode[];
    let nodes: AudioNode[] = [cueGain];
    let endTime: number;
    if (cue.source.type === "synth") {
      const rendered = renderRecipe(ctx, cueGain, cue.source.recipe, when);
      sources = rendered.sources;
      nodes = nodes.concat(rendered.nodes);
      endTime = rendered.endTime;
    } else {
      const buffer = this.buffers.get(cue.source.asset);
      if (!buffer) {
        cueGain.disconnect();
        return false;
      }
      const source = ctx.createBufferSource();
      source.buffer = buffer;
      source.connect(cueGain);
      source.start(when);
      sources = [source];
      endTime = when + buffer.duration;
    }
    this.track(cueId, sources, nodes);
    if (cue.duck) this.duckFor(when, endTime);
    this.emit();
    return true;
  }

  private track(cueId: string, sources: AudioScheduledSourceNode[], nodes: AudioNode[]): ActiveSound {
    const sound: ActiveSound = { cueId, sources, nodes, remaining: sources.length, done: false };
    this.sounds.add(sound);
    sources.forEach((source) => {
      source.onended = () => {
        sound.remaining -= 1;
        if (sound.remaining <= 0) this.releaseSound(sound);
      };
    });
    return sound;
  }

  private releaseSound(sound: ActiveSound): void {
    if (sound.done) return;
    sound.done = true;
    sound.sources.forEach((source) => { source.onended = null; try { source.disconnect(); } catch { /* já desconectado */ } });
    sound.nodes.forEach((node) => { try { node.disconnect(); } catch { /* já desconectado */ } });
    this.sounds.delete(sound);
    this.emit();
  }

  private stopSound(sound: ActiveSound, at: number): void {
    sound.sources.forEach((source) => { try { source.stop(at); } catch { /* ainda não começou ou já parou */ } });
    this.releaseSound(sound);
  }

  private duckFor(start: number, end: number): void {
    const ctx = this.ctx;
    if (!ctx || !this.duck) return;
    this.duckCount += 1;
    const param = this.duck.gain;
    param.cancelScheduledValues(ctx.currentTime);
    param.setValueAtTime(param.value, ctx.currentTime);
    param.linearRampToValueAtTime(DUCK_LEVEL, Math.max(ctx.currentTime + 0.05, start));
    const releaseAt = Math.max(0, (end - ctx.currentTime) * 1000);
    setTimeout(() => {
      this.duckCount = Math.max(0, this.duckCount - 1);
      if (this.duckCount === 0 && this.ctx && this.duck) {
        const now = this.ctx.currentTime;
        this.duck.gain.cancelScheduledValues(now);
        this.duck.gain.setValueAtTime(this.duck.gain.value, now);
        this.duck.gain.linearRampToValueAtTime(1, now + 0.8);
      }
    }, releaseAt);
  }

  /** Teste do canal no painel: um som curto representativo. */
  testChannel(channel: AudioChannel): boolean {
    const cueId = CHANNEL_TEST_CUE[channel];
    if (!this.canSound()) return false;
    if (channel === "phi") {
      if (this.mix.phiMode === "off") return false;
      this.speakPhi("Teste de canal.", "teste-canal-phi");
      return true;
    }
    return CUES[cueId].kind === "loop" ? this.previewLoop(cueId as LoopId) : this.schedule(cueId, 0);
  }

  /** Toca 4 s de um laço como som único (rota de audição e teste de canal). */
  previewLoop(id: LoopId, seconds = 4): boolean {
    if (!this.canSound()) return false;
    const ctx = this.ctx!;
    const cue = CUES[id];
    if (cue.source.type !== "file") return false;
    const buffer = this.buffers.get(cue.source.asset);
    const out = this.channels[cue.channel];
    if (!buffer || !out) return false;
    const now = ctx.currentTime;
    const source = ctx.createBufferSource();
    const gain = ctx.createGain();
    source.buffer = buffer;
    source.loop = true;
    source.loopEnd = ASSETS[cue.source.asset].seconds;
    gain.gain.setValueAtTime(0, now);
    gain.gain.linearRampToValueAtTime(cue.gain, now + 0.4);
    gain.gain.setValueAtTime(cue.gain, now + seconds - 0.6);
    gain.gain.linearRampToValueAtTime(0, now + seconds);
    source.connect(gain);
    gain.connect(out);
    source.start(now);
    source.stop(now + seconds + 0.05);
    this.track(id, [source], [gain]);
    this.emit();
    return true;
  }

  // ------------------------------------------------------------ laços

  /**
   * Define os laços desejados e seus níveis (0 a 1). Idempotente: o que já toca só ajusta o
   * nível; o que sai faz fade-out e para uma única vez.
   */
  setLoops(desired: Partial<Record<LoopId, number>>): void {
    const clean: Partial<Record<LoopId, number>> = {};
    for (const id of LOOP_IDS) {
      const level = desired[id];
      if (typeof level === "number" && level > 0) clean[id] = Math.min(1, level);
    }
    this.desiredLoops = clean;
    this.applyLoops(LOOP_FADE_IN_S);
  }

  getDesiredLoops(): Partial<Record<LoopId, number>> {
    return { ...this.desiredLoops };
  }

  private applyLoops(fadeInS: number): void {
    if (!this.canSound()) return;
    const ctx = this.ctx!;
    const now = ctx.currentTime;
    for (const id of LOOP_IDS) {
      const level = this.desiredLoops[id];
      const active = this.loops.get(id);
      if (!level) {
        if (active) this.stopLoop(active, LOOP_FADE_OUT_S);
        continue;
      }
      const target = level * CUES[id].gain;
      if (active) {
        if (Math.abs(active.level - target) > 0.001) {
          active.gain.gain.cancelScheduledValues(now);
          active.gain.gain.setValueAtTime(active.gain.gain.value, now);
          active.gain.gain.linearRampToValueAtTime(target, now + 0.8);
          active.level = target;
        }
        continue;
      }
      const cue = CUES[id];
      if (cue.source.type !== "file") continue;
      const buffer = this.buffers.get(cue.source.asset);
      const out = this.channels[cue.channel];
      if (!buffer || !out) continue;
      const source = ctx.createBufferSource();
      const gain = ctx.createGain();
      source.buffer = buffer;
      source.loop = true;
      source.loopStart = 0;
      source.loopEnd = Math.min(buffer.duration, ASSETS[cue.source.asset].seconds);
      gain.gain.setValueAtTime(0, now);
      gain.gain.linearRampToValueAtTime(target, now + fadeInS);
      source.connect(gain);
      gain.connect(out);
      source.start(now);
      this.loops.set(id, { id, source, gain, level: target });
    }
    this.emit();
  }

  private stopLoop(loop: ActiveLoop, fadeS: number): void {
    const ctx = this.ctx;
    this.loops.delete(loop.id);
    if (!ctx) return;
    const now = ctx.currentTime;
    loop.gain.gain.cancelScheduledValues(now);
    loop.gain.gain.setValueAtTime(loop.gain.gain.value, now);
    loop.gain.gain.linearRampToValueAtTime(0, now + fadeS);
    try { loop.source.stop(now + fadeS + 0.02); } catch { /* já parado */ }
    loop.source.onended = () => {
      try { loop.source.disconnect(); loop.gain.disconnect(); } catch { /* já desconectado */ }
    };
  }

  private stopEverything(fadeS: number): void {
    const now = this.ctx?.currentTime ?? 0;
    this.cancelSpeech();
    [...this.sounds].forEach((sound) => this.stopSound(sound, now + fadeS));
    [...this.loops.values()].forEach((loop) => this.stopLoop(loop, fadeS));
  }

  // ------------------------------------------------------------ pausa, parada e fim

  /**
   * Pausa Pedagógica: fala, sons e laços param na hora; toca um único aviso calmo
   * e depois silêncio total. `chime: false` serve para recarregar a TV já em pausa.
   */
  pause(options: { chime?: boolean; key?: string } = {}): void {
    const fresh = !options.key || !this.playedKeys.has(options.key);
    if (options.key) this.playedKeys.add(options.key);
    // Já em pausa: nada mais toca além do aviso, que não deve ser cortado.
    if (this.paused) return;
    this.paused = true;
    this.stopEverything(PAUSE_STOP_S);
    if (options.chime !== false && fresh && this.ctx && this.status === "running" && !this.halted && !this.finished) {
      this.schedule("pause_chime", PAUSE_STOP_S);
    }
    this.emit();
  }

  resume(): void {
    if (!this.paused) return;
    this.paused = false;
    this.applyLoops(RESUME_FADE_IN_S);
    this.emit();
  }

  /** PARAR TODOS OS SONS: silêncio imediato até `release()`. */
  stopAll(): void {
    this.halted = true;
    this.stopEverything(0.03);
    this.emit();
  }

  release(): void {
    if (!this.halted) return;
    this.halted = false;
    this.applyLoops(RESUME_FADE_IN_S);
    this.emit();
  }

  /** FINISHED: nada mais toca nem fica ativo. */
  finish(): void {
    this.finished = true;
    this.desiredLoops = {};
    this.stopEverything(0.03);
    this.emit();
  }

  /** Uma nova sessão (reinício) volta a permitir som. */
  reopen(): void {
    if (!this.finished) return;
    this.finished = false;
    this.applyLoops(LOOP_FADE_IN_S);
    this.emit();
  }

  // ------------------------------------------------------------ Phi

  /**
   * Fala de Phi. Sempre devolve o plano, para a tela revelar o texto no mesmo ritmo
   * mesmo sem som. `reduced` toca só um motivo curto.
   */
  speakPhi(text: string, messageId: string, options: { reduced?: boolean; frame?: boolean } = {}): PhiSpeechHandle {
    const reduced = Boolean(options.reduced) || this.mix.phiMode === "reduced";
    const plan = planPhiSpeech(text, messageId, { reduced, frame: options.frame });
    this.cancelSpeech();
    const out = this.channels.phi;
    if (!this.canSound() || !out || this.mix.phiMode === "off") return { plan, audible: false, cancel: () => undefined };
    const ctx = this.ctx!;
    const when = ctx.currentTime + 0.03;
    const scheduled = schedulePhiSpeech(ctx, out, plan, when);
    const entry = { sources: scheduled.sources, nodes: scheduled.nodes, timer: null as ReturnType<typeof setTimeout> | null };
    this.speech = entry;
    this.duckFor(when, scheduled.endTime);
    const finish = () => {
      if (this.speech !== entry) return;
      this.disposeSpeech(entry, null);
    };
    scheduled.sources[0].onended = finish;
    entry.timer = setTimeout(finish, (scheduled.endTime - ctx.currentTime) * 1000 + 250);
    this.emit();
    return { plan, audible: true, cancel: () => { if (this.speech === entry) this.disposeSpeech(entry, ctx.currentTime); } };
  }

  cancelSpeech(): void {
    if (this.speech) this.disposeSpeech(this.speech, this.ctx?.currentTime ?? 0);
  }

  private disposeSpeech(entry: NonNullable<AudioEngine["speech"]>, stopAt: number | null): void {
    if (entry.timer) clearTimeout(entry.timer);
    entry.sources.forEach((source) => {
      source.onended = null;
      if (stopAt !== null) { try { source.stop(stopAt); } catch { /* já parado */ } }
      try { source.disconnect(); } catch { /* já desconectado */ }
    });
    entry.nodes.forEach((node) => { try { node.disconnect(); } catch { /* já desconectado */ } });
    if (this.speech === entry) this.speech = null;
    this.emit();
  }

  // ------------------------------------------------------------ descarte

  dispose(): void {
    if (this.disposed) return;
    this.stopEverything(0);
    this.disposed = true;
    this.listeners.clear();
    const ctx = this.ctx;
    this.ctx = null;
    if (ctx) {
      ctx.onstatechange = null;
      ctx.close().catch(() => undefined);
    }
  }
}
