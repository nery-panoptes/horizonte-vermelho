import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { ASSETS, CUES, LOOP_IDS, ONESHOT_IDS, assetsUsedBy, type LoopId } from "../src/audio/cues";
import { AudioEngine, LOOP_FADE_OUT_S, RESUME_FADE_IN_S } from "../src/audio/engine";
import { DEFAULT_MIX } from "../src/audio/preferences";
import { fakeEngineDeps, type FakeAudioContext } from "./helpers/fakeAudio";

async function unlocked(options: { failUrls?: string[] } = {}) {
  const setup = fakeEngineDeps(options);
  const engine = new AudioEngine({ ...setup.deps });
  const ok = await engine.unlock();
  return { ...setup, engine, ok };
}

/** Deixa todos os sons terminarem e confere silêncio total. */
function drain(ctx: FakeAudioContext, seconds = 30) {
  ctx.advance(seconds);
  vi.runOnlyPendingTimers();
}

beforeEach(() => { vi.useFakeTimers(); });
afterEach(() => { vi.useRealTimers(); });

describe("desbloqueio por gesto e fallback silencioso", () => {
  it("nada toca nem cria nós antes do gesto", () => {
    const { ctx, deps, fetched } = fakeEngineDeps();
    const engine = new AudioEngine({ ...deps });
    expect(engine.snapshot().status).toBe("locked");
    expect(engine.play("answer_correct")).toBe(false);
    engine.setLoops({ loop_base: 1 });
    expect(ctx.started).toHaveLength(0);
    expect(fetched).toHaveLength(0);
  });

  it("o gesto cria o contexto, retoma e decodifica todos os arquivos uma vez", async () => {
    const { engine, ok, fetched, ctx } = await unlocked();
    expect(ok).toBe(true);
    expect(engine.snapshot().status).toBe("running");
    expect(fetched.sort()).toEqual(assetsUsedBy().map((id) => ASSETS[id].url).sort());
    expect(ctx.decoded).toBe(assetsUsedBy().length);
    expect(engine.play("answer_correct")).toBe(true);
  });

  it("sem Web Audio o motor fica sem suporte e tudo vira no-op, inclusive a fala de Phi", async () => {
    const engine = new AudioEngine({ createContext: () => null, fetchAsset: async () => new ArrayBuffer(1) });
    expect(await engine.unlock()).toBe(false);
    expect(engine.snapshot().status).toBe("unsupported");
    expect(engine.play("answer_correct")).toBe(false);
    engine.setLoops({ loop_base: 1 });
    engine.pause({ chime: true });
    engine.resume();
    const speech = engine.speakPhi("Solicito abrigo.", "teste");
    expect(speech.audible).toBe(false);
    expect(speech.plan.beeps.length).toBeGreaterThan(0);
    expect(engine.activeNodeCount()).toBe(0);
  });

  it("se o navegador recusa retomar, o estado fica suspenso e nada toca", async () => {
    const setup = fakeEngineDeps();
    setup.ctx.refuseResume = true;
    const engine = new AudioEngine({ ...setup.deps });
    expect(await engine.unlock()).toBe(false);
    expect(engine.snapshot().status).toBe("suspended");
    expect(engine.play("answer_correct")).toBe(false);
  });

  it("perder o contexto depois (aba oculta) vira suspenso; voltar retoma os laços", async () => {
    const { engine, ctx } = await unlocked();
    engine.setLoops({ loop_base: 1 });
    await ctx.suspend();
    expect(engine.snapshot().status).toBe("suspended");
    expect(engine.play("answer_correct")).toBe(false);
    await ctx.resume();
    expect(engine.snapshot().status).toBe("running");
    expect(engine.snapshot().activeLoops).toEqual(["loop_base"]);
  });
});

describe("funcionamento sem rede depois do carregamento", () => {
  it("todos os sons tocam sem nenhuma nova requisição", async () => {
    const { engine, fetched, goOffline } = await unlocked();
    const before = fetched.length;
    goOffline();
    for (const id of ONESHOT_IDS) expect(engine.play(id), id).toBe(true);
    engine.setLoops(Object.fromEntries(LOOP_IDS.map((id) => [id, 0.5])) as Record<LoopId, number>);
    expect(engine.snapshot().activeLoops.sort()).toEqual([...LOOP_IDS].sort());
    engine.speakPhi("Combustível crítico.", "offline");
    expect(fetched.length).toBe(before);
  });

  it("um arquivo ausente silencia só o seu som", async () => {
    const { engine } = await unlocked({ failUrls: [ASSETS.impact_external.url] });
    expect(engine.snapshot().missingAssets).toEqual(["impact_external"]);
    expect(engine.play("impact_external")).toBe(false);
    expect(engine.play("shield_charge")).toBe(true);
  });
});

describe("eventos sem duplicação", () => {
  it("a mesma chave toca uma única vez", async () => {
    const { engine, ctx } = await unlocked();
    expect(engine.play("vote_click", { key: "demo:event-3-4:100:0" })).toBe(true);
    const created = ctx.started.length;
    expect(engine.play("vote_click", { key: "demo:event-3-4:100:0" })).toBe(false);
    expect(engine.play("vote_click", { key: "demo:event-3-4:100:0" })).toBe(false);
    expect(ctx.started.length).toBe(created);
  });

  it("um evento recebido com o áudio bloqueado não toca depois do desbloqueio", async () => {
    const { ctx, deps } = fakeEngineDeps();
    const engine = new AudioEngine({ ...deps });
    expect(engine.play("epsilon_detect", { key: "k1" })).toBe(false);
    await engine.unlock();
    expect(engine.play("epsilon_detect", { key: "k1" })).toBe(false);
    expect(ctx.started).toHaveLength(0);
  });
});

describe("laços começam e param exatamente uma vez", () => {
  it("reconciliar repetidamente não reinicia nada", async () => {
    const { engine, ctx } = await unlocked();
    for (let i = 0; i < 5; i += 1) engine.setLoops({ loop_base: 0.6, loop_storm: 0.3 });
    expect(ctx.bufferSources).toBe(2);
    expect(ctx.liveOfKind("buffer")).toBe(2);

    engine.setLoops({ loop_base: 0.6, loop_storm: 0.5 });
    expect(ctx.bufferSources).toBe(2);

    const stopsBefore = ctx.stopCalls;
    engine.setLoops({ loop_base: 0.6 });
    engine.setLoops({ loop_base: 0.6 });
    engine.setLoops({ loop_base: 0.6 });
    expect(ctx.stopCalls - stopsBefore).toBe(1);
    ctx.advance(LOOP_FADE_OUT_S + 0.1);
    expect(ctx.liveOfKind("buffer")).toBe(1);

    engine.setLoops({});
    engine.setLoops({});
    ctx.advance(LOOP_FADE_OUT_S + 0.1);
    expect(ctx.liveOfKind("buffer")).toBe(0);
    expect(ctx.stopCalls - stopsBefore).toBe(2);
  });

  it("o laço entra em fade-in e sai em fade-out, com emenda no tempo nominal", async () => {
    const { engine, ctx } = await unlocked();
    engine.setLoops({ loop_radar: 1 });
    const source = ctx.started.find((item) => item.kind === "buffer") as unknown as { loop: boolean; loopEnd: number };
    expect(source.loop).toBe(true);
    expect(source.loopEnd).toBe(ASSETS.radar_loop.seconds);
  });
});

describe("pausa, retomada e fim", () => {
  it("a pausa corta fala, sons e laços na hora, toca um aviso e depois silêncio total", async () => {
    const { engine, ctx } = await unlocked();
    engine.setLoops({ loop_base: 1, loop_storm: 0.4 });
    engine.play("storm_approach");
    engine.speakPhi("Solicito abrigo em seu compartimento de entrada.", "pausa");
    expect(engine.snapshot().speaking).toBe(true);

    engine.pause({ chime: true, key: "demo:event-9-30:5000" });
    const snap = engine.snapshot();
    expect(snap.paused).toBe(true);
    expect(snap.speaking).toBe(false);
    expect(snap.activeLoops).toEqual([]);
    expect(snap.activeSounds).toBe(1); // só o aviso

    ctx.advance(0.1);
    expect([...ctx.live].every((source) => source.kind === "oscillator")).toBe(true);
    drain(ctx);
    expect(ctx.live.size).toBe(0);
    expect(engine.activeNodeCount()).toBe(0);

    expect(engine.play("answer_correct")).toBe(false);
    engine.setLoops({ loop_base: 1 });
    expect(engine.snapshot().activeLoops).toEqual([]);
  });

  it("o aviso de pausa toca uma vez, mesmo com re-renderizações e recarga", async () => {
    const { engine } = await unlocked();
    engine.pause({ chime: true, key: "p1" });
    const sounds = engine.snapshot().activeSounds;
    engine.pause({ chime: true, key: "p1" });
    engine.pause({ chime: false });
    expect(engine.snapshot().activeSounds).toBe(sounds);

    const reloaded = (await unlocked()).engine;
    reloaded.pause({ chime: false });
    expect(reloaded.snapshot().activeSounds).toBe(0);
  });

  it("a retomada devolve os laços desejados em fade-in suave", async () => {
    const { engine, ctx } = await unlocked();
    engine.pause({ chime: true });
    engine.setLoops({ loop_base: 1 });
    engine.resume();
    expect(engine.snapshot().activeLoops).toEqual(["loop_base"]);
    const gain = [...ctx.started].reverse().find((item) => item.kind === "buffer");
    expect(gain).toBeDefined();
    const loopGain = [...(gain!.connections)][0] as { gain: { history: Array<{ method: string; value: number; time: number }> } };
    const ramp = loopGain.gain.history.find((step) => step.method === "linear");
    expect(ramp?.time).toBeCloseTo(ctx.currentTime + RESUME_FADE_IN_S, 5);
    expect(loopGain.gain.history[0]).toMatchObject({ method: "set", value: 0 });
  });

  it("FINISHED não deixa nenhum áudio residual", async () => {
    const { engine, ctx } = await unlocked();
    engine.setLoops({ loop_base: 0.5, loop_shield: 0.5, loop_contamination: 0.5 });
    engine.play("outcome_full");
    engine.speakPhi("Possuo tecnologia capaz de reparar parte dos seus sistemas.", "fim");
    engine.finish();
    ctx.advance(0.2);
    vi.runOnlyPendingTimers();
    expect(ctx.live.size).toBe(0);
    expect(engine.activeNodeCount()).toBe(0);
    expect(engine.play("answer_correct")).toBe(false);
    engine.setLoops({ loop_base: 1 });
    expect(ctx.live.size).toBe(0);
    expect(engine.testChannel("effects")).toBe(false);
  });

  it("PARAR TODOS OS SONS silencia até retomar", async () => {
    const { engine, ctx } = await unlocked();
    engine.setLoops({ loop_base: 1 });
    engine.play("alarm_short");
    engine.stopAll();
    ctx.advance(0.1);
    expect(ctx.live.size).toBe(0);
    expect(engine.play("answer_correct")).toBe(false);
    engine.release();
    expect(engine.snapshot().activeLoops).toEqual(["loop_base"]);
  });
});

describe("fala de Phi", () => {
  it("usa poucos nós e cancelar não deixa nenhum ativo", async () => {
    const { engine, ctx } = await unlocked();
    const handle = engine.speakPhi("Identificação aproximada: Phi. Nave Épsilon-21.", "phi-02");
    expect(handle.audible).toBe(true);
    expect(ctx.liveOfKind("oscillator")).toBe(3);
    handle.cancel();
    ctx.advance(0.01);
    expect(ctx.liveOfKind("oscillator")).toBe(0);
    expect(engine.activeNodeCount()).toBe(0);
    expect(engine.snapshot().speaking).toBe(false);
  });

  it("uma fala nova interrompe a anterior", async () => {
    const { engine, ctx } = await unlocked();
    engine.speakPhi("Combustível crítico.", "a");
    engine.speakPhi("Proteção externa falhando.", "b");
    ctx.advance(0.01);
    expect(ctx.liveOfKind("oscillator")).toBe(3);
  });

  it("termina sozinha e libera os nós", async () => {
    const { engine, ctx } = await unlocked();
    const handle = engine.speakPhi("Solicito abrigo.", "c");
    ctx.advance(handle.plan.totalMs / 1000 + 0.2);
    vi.runOnlyPendingTimers();
    expect(engine.snapshot().speaking).toBe(false);
    expect(ctx.live.size).toBe(0);
  });

  it("desligada, a fala devolve o plano sem som; reduzida, só um motivo", async () => {
    const { engine, ctx } = await unlocked();
    engine.setMix({ ...DEFAULT_MIX, phiMode: "off" });
    const off = engine.speakPhi("Solicito abrigo.", "d");
    expect(off.audible).toBe(false);
    expect(ctx.liveOfKind("oscillator")).toBe(0);
    engine.setMix({ ...DEFAULT_MIX, phiMode: "reduced" });
    const reduced = engine.speakPhi("Solicito abrigo.", "d");
    expect(reduced.plan.reduced).toBe(true);
    expect(reduced.plan.beeps).toHaveLength(0);
    expect(reduced.plan.open).toHaveLength(3);
  });

  it("desligar Phi no meio da fala interrompe na hora", async () => {
    const { engine, ctx } = await unlocked();
    engine.speakPhi("Minha biologia não é igual à sua.", "e");
    engine.setMix({ ...DEFAULT_MIX, phiMode: "off" });
    ctx.advance(0.01);
    expect(ctx.live.size).toBe(0);
  });
});

describe("mixagem", () => {
  it("mudo e volumes chegam aos ganhos dos canais", async () => {
    const { engine } = await unlocked();
    engine.setMix({ ...DEFAULT_MIX, muted: true });
    expect(engine.getMix().muted).toBe(true);
    engine.setMix({ ...DEFAULT_MIX, effects: 0 });
    expect(engine.getMix().effects).toBe(0);
  });

  it("cada canal tem um teste", async () => {
    const { engine } = await unlocked();
    expect(engine.testChannel("ambience")).toBe(true);
    expect(engine.testChannel("effects")).toBe(true);
    expect(engine.testChannel("alarms")).toBe(true);
    expect(engine.testChannel("phi")).toBe(true);
  });

  it("descartar o motor fecha o contexto e para tudo", async () => {
    const { engine, ctx } = await unlocked();
    engine.setLoops({ loop_base: 1 });
    engine.play(CUES.answer_correct.id as "answer_correct");
    engine.dispose();
    ctx.advance(0.1);
    expect(ctx.live.size).toBe(0);
    expect(ctx.state).toBe("closed");
  });
});
