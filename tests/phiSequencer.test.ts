import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { AudioEngine } from "../src/audio/engine";
import { PHI_TRANSMISSION } from "../src/audio/phiSpeech";
import { PhiRunGate, PhiSequencer, type PhiSequenceState } from "../src/audio/phiSequencer";
import { fakeEngineDeps } from "./helpers/fakeAudio";

const messages = PHI_TRANSMISSION.slice(0, 3);
const full = messages.map((message) => message.text);

async function unlockedEngine() {
  const setup = fakeEngineDeps();
  const engine = new AudioEngine({ ...setup.deps });
  await engine.unlock();
  return { ...setup, engine };
}

/**
 * Laboratório simulado: o mesmo caminho do `usePhiSequence`, com `active = fala pedida && !pausado`,
 * como na rota /audio e na TV.
 */
class LabPhi {
  readonly gate = new PhiRunGate();
  readonly updates: PhiSequenceState[] = [];
  finished = 0;
  private sequencer: PhiSequencer | null = null;
  constructor(private readonly engine: AudioEngine) {}
  get last(): PhiSequenceState { return this.updates[this.updates.length - 1]; }
  render(runKey: string | null, paused: boolean) {
    const active = runKey !== null && !paused;
    this.sequencer?.interrupt();
    this.sequencer = null;
    if (!runKey || !this.gate.observe(runKey, active)) return;
    const sequencer = new PhiSequencer({
      engine: this.engine,
      messages,
      runKey,
      onUpdate: (state) => this.updates.push(state),
      onFinished: () => { this.gate.complete(runKey); this.finished += 1; },
    });
    this.sequencer = sequencer;
    sequencer.start();
  }
}

beforeEach(() => { vi.useFakeTimers(); });
afterEach(() => { vi.useRealTimers(); });

describe("pausa do laboratório e a fala de Phi", () => {
  it("9. a pausa simulada cancela a revelação do texto e a fala, como na TV", async () => {
    const { engine, ctx } = await unlockedEngine();
    const lab = new LabPhi(engine);
    lab.render("lab-1", false);
    vi.advanceTimersByTime(900); // meio da primeira mensagem
    expect(lab.last.running).toBe(true);
    expect(lab.last.texts[0].length).toBeGreaterThan(0);
    expect(lab.last.texts[0].length).toBeLessThan(full[0].length);
    expect(engine.snapshot().speaking).toBe(true);

    engine.pause({ chime: true });
    lab.render("lab-1", true);
    expect(engine.snapshot().speaking).toBe(false);
    expect(lab.last).toEqual({ texts: full, current: -1, running: false });

    const count = lab.updates.length;
    vi.advanceTimersByTime(30_000);
    expect(lab.updates.length).toBe(count); // a revelação não continua escondida
    expect(lab.finished).toBe(0); // interromper não toca fechamento
    ctx.advance(5);
    vi.runOnlyPendingTimers();
    expect(engine.activeNodeCount()).toBe(0); // aviso da pausa terminou, nada da fala ficou
  });

  it("ao retomar, a mensagem antiga não continua nem recomeça; uma nova fala precisa ser pedida", async () => {
    const { engine } = await unlockedEngine();
    const lab = new LabPhi(engine);
    lab.render("lab-1", false);
    vi.advanceTimersByTime(900);
    engine.pause({ chime: true });
    lab.render("lab-1", true);
    engine.resume();
    lab.render("lab-1", false);
    const count = lab.updates.length;
    vi.advanceTimersByTime(30_000);
    expect(lab.updates.length).toBe(count);
    expect(engine.snapshot().speaking).toBe(false);
    expect(lab.gate.isSpent("lab-1")).toBe(true);

    lab.render("lab-2", false);
    vi.advanceTimersByTime(500);
    expect(lab.last.running).toBe(true);
    expect(engine.snapshot().speaking).toBe(true);
  });

  it("a transmissão inteira termina com um único fechamento e sem timers vivos", async () => {
    const { engine, ctx } = await unlockedEngine();
    const played: string[] = [];
    const original = engine.play.bind(engine);
    engine.play = (id, options) => { played.push(id); return original(id, options); };
    const lab = new LabPhi(engine);
    lab.render("lab-1", false);
    vi.advanceTimersByTime(60_000);
    expect(lab.finished).toBe(1);
    expect(played.filter((id) => id === "phi_open")).toHaveLength(1);
    expect(played.filter((id) => id === "phi_close")).toHaveLength(1);
    expect(lab.last).toEqual({ texts: full, current: -1, running: false });
    expect(vi.getTimerCount()).toBe(0);
    ctx.advance(5);
    vi.runOnlyPendingTimers();
    expect(engine.activeNodeCount()).toBe(0);
    // Reativar a mesma chave depois do fim não repete a transmissão.
    lab.render("lab-1", false);
    vi.advanceTimersByTime(60_000);
    expect(lab.finished).toBe(1);
  });

  it("montagem dupla do StrictMode (ativa → limpeza → ativa) ainda fala", async () => {
    const { engine } = await unlockedEngine();
    const lab = new LabPhi(engine);
    lab.render("tv-1", false);
    lab.render("tv-1", false);
    vi.advanceTimersByTime(500);
    expect(lab.last.running).toBe(true);
    expect(engine.snapshot().speaking).toBe(true);
  });

  it("sem motor (áudio bloqueado), a revelação acontece em silêncio e para na pausa", () => {
    const gate = new PhiRunGate();
    const updates: PhiSequenceState[] = [];
    const sequencer = new PhiSequencer({ engine: null, messages, runKey: "mudo", onUpdate: (state) => updates.push(state) });
    expect(gate.observe("mudo", true)).toBe(true);
    sequencer.start();
    vi.advanceTimersByTime(500);
    sequencer.interrupt();
    expect(gate.observe("mudo", false)).toBe(false);
    expect(updates[updates.length - 1]).toEqual({ texts: full, current: -1, running: false });
    expect(vi.getTimerCount()).toBe(0);
  });
});
