/**
 * AudioContext falso para testar o motor em node.
 * Registra cada fonte iniciada e só a considera encerrada quando o tempo passa do fim.
 */

class FakeParam {
  value: number;
  history: Array<{ method: string; value: number; time: number }> = [];
  constructor(value: number) { this.value = value; }
  setValueAtTime(value: number, time: number) { this.value = value; this.history.push({ method: "set", value, time }); return this; }
  linearRampToValueAtTime(value: number, time: number) { this.value = value; this.history.push({ method: "linear", value, time }); return this; }
  exponentialRampToValueAtTime(value: number, time: number) { this.value = value; this.history.push({ method: "exp", value, time }); return this; }
  setTargetAtTime(value: number, time: number) { this.value = value; this.history.push({ method: "target", value, time }); return this; }
  cancelScheduledValues(time: number) { this.history.push({ method: "cancel", value: this.value, time }); return this; }
}

class FakeNode {
  connections = new Set<unknown>();
  constructor(protected ctx: FakeAudioContext) {}
  connect(node: unknown) { this.connections.add(node); return node; }
  disconnect() { this.connections.clear(); this.ctx.disconnects += 1; }
}

class FakeGain extends FakeNode {
  gain = new FakeParam(1);
}

export class FakeSource extends FakeNode {
  startedAt: number | null = null;
  stopAt: number | null = null;
  ended = false;
  onended: (() => void) | null = null;
  kind = "source";
  start(when = 0) {
    if (this.startedAt !== null) throw new Error("InvalidStateError: start twice");
    this.startedAt = when;
    this.ctx.live.add(this);
    this.ctx.started.push(this);
  }
  stop(when?: number) {
    if (this.startedAt === null) throw new Error("InvalidStateError: stop before start");
    const at = when ?? this.ctx.currentTime;
    this.stopAt = this.stopAt === null ? at : Math.min(this.stopAt, at);
    this.ctx.stopCalls += 1;
  }
  naturalEnd(): number | null { return null; }
  endTime(): number | null {
    const natural = this.naturalEnd();
    if (this.stopAt === null) return natural;
    return natural === null ? this.stopAt : Math.min(natural, this.stopAt);
  }
}

class FakeOscillator extends FakeSource {
  kind = "oscillator";
  type = "sine";
  frequency = new FakeParam(440);
}

class FakeBufferSource extends FakeSource {
  kind = "buffer";
  buffer: { duration: number } | null = null;
  loop = false;
  loopStart = 0;
  loopEnd = 0;
  naturalEnd(): number | null {
    if (this.loop || !this.buffer || this.startedAt === null) return null;
    return this.startedAt + this.buffer.duration;
  }
}

export class FakeAudioContext {
  currentTime = 0;
  state: "suspended" | "running" | "closed" = "suspended";
  destination = { kind: "destination" };
  onstatechange: (() => void) | null = null;
  live = new Set<FakeSource>();
  started: FakeSource[] = [];
  disconnects = 0;
  stopCalls = 0;
  bufferSources = 0;
  decoded = 0;
  /** Simula um navegador que recusa retomar (política de autoplay). */
  refuseResume = false;

  createGain() { return new FakeGain(this); }
  createDynamicsCompressor() {
    const node = new FakeGain(this) as FakeGain & Record<string, FakeParam>;
    for (const name of ["threshold", "knee", "ratio", "attack", "release"]) node[name] = new FakeParam(0);
    return node;
  }
  createOscillator() { return new FakeOscillator(this); }
  createBufferSource() { this.bufferSources += 1; return new FakeBufferSource(this); }

  resume() {
    if (!this.refuseResume) {
      this.state = "running";
      this.onstatechange?.();
    }
    return Promise.resolve();
  }
  suspend() { this.state = "suspended"; this.onstatechange?.(); return Promise.resolve(); }
  close() { this.state = "closed"; return Promise.resolve(); }

  decodeAudioData(_data: ArrayBuffer, success?: (buffer: { duration: number }) => void) {
    this.decoded += 1;
    const buffer = { duration: 2 };
    success?.(buffer);
    return Promise.resolve(buffer);
  }

  /** Avança o relógio e dispara `onended` das fontes que terminaram. */
  advance(seconds: number) {
    this.currentTime += seconds;
    for (const source of [...this.live]) {
      const end = source.endTime();
      if (end !== null && end <= this.currentTime + 1e-9) {
        this.live.delete(source);
        source.ended = true;
        source.onended?.();
      }
    }
  }

  liveOfKind(kind: string) { return [...this.live].filter((source) => source.kind === kind).length; }
}

export function fakeEngineDeps(options: { failUrls?: string[] } = {}) {
  const ctx = new FakeAudioContext();
  const fetched: string[] = [];
  let offline = false;
  const deps = {
    createContext: () => ctx as unknown as AudioContext,
    fetchAsset: async (url: string) => {
      fetched.push(url);
      if (offline) throw new Error("offline");
      if (options.failUrls?.includes(url)) throw new Error("404");
      return new ArrayBuffer(16);
    },
  };
  return { ctx, deps, fetched, goOffline: () => { offline = true; } };
}

export class MemoryStorage {
  data = new Map<string, string>();
  getItem(key: string) { return this.data.has(key) ? this.data.get(key)! : null; }
  setItem(key: string, value: string) { this.data.set(key, value); }
}
