import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { CaptionController, PAUSE_CAPTION_TEXT, routeCaptions } from "../src/audio/captionController";
import { CUES } from "../src/audio/cues";
import { CueTracker, type TrackResult } from "../src/audio/director";
import { applyCommand, createInitialSession, openingRun, type AdminActor, type GameCommand, type Phase, type SessionState, type TeamActor } from "../src/domain";

const admin: AdminActor = { kind: "admin", uid: "admin-1" };
const actors: TeamActor[] = [
  { kind: "team", sectorId: "life_support", deviceId: "d1" },
  { kind: "team", sectorId: "energy", deviceId: "d2" },
  { kind: "team", sectorId: "biohabitat", deviceId: "d3" },
  { kind: "team", sectorId: "communications", deviceId: "d4" },
];
const MIN = 60_000;
type CommandInput = GameCommand extends infer C ? C extends GameCommand ? Omit<C, "nowMs"> : never : never;

const texts = (controller: CaptionController) => controller.captions.map((caption) => caption.text);

/**
 * TV simulada: estado do domínio → CueTracker → routeCaptions, o mesmo caminho do hook da TV.
 * O relógio é o dos timers falsos.
 */
class Tv {
  state: SessionState;
  readonly tracker: CueTracker;
  readonly captions = new CaptionController();
  constructor() {
    this.state = createInitialSession("legendas", admin.uid);
    this.tracker = new CueTracker(this.state, { nowMs: Date.now() });
    actors.forEach((actor, index) => this.run({ type: "REGISTER_LEADER", actor, participantId: `p${index}`, name: `L${index}` }));
  }
  run(command: CommandInput): TrackResult {
    this.state = applyCommand(this.state, { ...command, nowMs: Date.now() } as GameCommand);
    const result = this.tracker.track(this.state, Date.now());
    routeCaptions(this.captions, { finished: this.state.phase === "FINISHED", paused: this.state.clock.status === "paused" }, result, CUES.pause_chime.caption!);
    return result;
  }
  enter(phase: Phase, durationMs?: number) { return this.run({ type: "ENTER_PHASE", actor: admin, phase, durationMs }); }
  pause() { return this.run({ type: "PAUSE_GLOBAL", actor: admin, reason: "Dúvida" }); }
  resume() { return this.run({ type: "RESUME_GLOBAL", actor: admin }); }
}

/**
 * Leva a TV até a chegada da frente principal (STABILIZATION): a frente em 0 e o cronômetro em 6,2 s.
 * É a sequência com legenda atrasada usada nestes testes desde que a onda precursora passou a
 * pertencer à abertura (que segue o relógio da sessão, sem legendas agendadas).
 */
function diagnostic(): Tv {
  const tv = new Tv();
  tv.enter("WARMUP", 18 * MIN);
  tv.enter("OPENING");
  tv.run({ type: "SKIP_OPENING", actor: admin, runId: openingRun(tv.state)!.runId, diagnosticDurationMs: 10.5 * MIN });
  tv.run({ type: "TRIGGER_CONTACT", actor: admin, force: true, durationMs: 5 * MIN });
  tv.enter("VOTING", 2 * MIN);
  actors.forEach((actor) => tv.run({ type: "CAST_VOTE", actor, decision: "DENY" }));
  tv.run({ type: "RESOLVE_VOTE", actor: admin });
  vi.advanceTimersByTime(12_000); // legendas da decisão aparecem e expiram
  tv.enter("STABILIZATION", 14 * MIN);
  return tv;
}

beforeEach(() => {
  vi.useFakeTimers();
  vi.setSystemTime(1_800_000_000_000);
});
afterEach(() => { vi.useRealTimers(); });

describe("legendas agendadas da TV", () => {
  it("1. a legenda atrasada aparece no instante certo, nem antes nem depois", () => {
    const tv = diagnostic();
    expect(texts(tv.captions)).toEqual(["[A frente principal da tempestade se aproxima]"]);
    vi.advanceTimersByTime(6_199);
    expect(texts(tv.captions)).not.toContain("[Cronômetro da missão iniciado]");
    vi.advanceTimersByTime(1);
    expect(texts(tv.captions)).toContain("[Cronômetro da missão iniciado]");
  });

  it("2. pausar antes do atraso impede a legenda", () => {
    const tv = diagnostic();
    vi.advanceTimersByTime(1_000);
    tv.pause();
    expect(tv.captions.pendingKeys).toEqual([]);
    vi.advanceTimersByTime(10_000);
    expect(texts(tv.captions)).not.toContain("[cronômetro da missão iniciado]");
  });

  it("3. durante a pausa a faixa contém só [Pausa pedagógica], mesmo depois de 8 s", () => {
    const tv = diagnostic();
    vi.advanceTimersByTime(2_500); // a frente já na faixa, o cronômetro ainda pendente
    expect(texts(tv.captions).length).toBeGreaterThan(0);
    expect(tv.captions.pendingKeys.length).toBeGreaterThan(0);
    tv.pause();
    expect(texts(tv.captions)).toEqual([PAUSE_CAPTION_TEXT]);
    vi.advanceTimersByTime(9_000);
    expect(texts(tv.captions)).toEqual([PAUSE_CAPTION_TEXT]);
    // Uma legenda direta durante a pausa também é recusada.
    expect(tv.captions.show("intrusa", "[intrusa]")).toBe(false);
    expect(texts(tv.captions)).toEqual([PAUSE_CAPTION_TEXT]);
    // A pausa pelo estado (por exemplo, numa recarga) não duplica a legenda.
    tv.captions.enterPause();
    expect(texts(tv.captions)).toEqual([PAUSE_CAPTION_TEXT]);
  });

  it("4. retomar não faz a legenda cancelada aparecer; só eventos novos criam legendas", () => {
    const tv = diagnostic();
    vi.advanceTimersByTime(1_000);
    tv.pause();
    vi.advanceTimersByTime(3_000);
    tv.resume();
    expect(texts(tv.captions)).toEqual(["[Missão retomada]"]);
    vi.advanceTimersByTime(20_000);
    expect(texts(tv.captions)).toEqual([]);
    expect(tv.captions.pendingKeys).toEqual([]);
    tv.run({ type: "SUBMIT_RESPONSE", actor: actors[1], attemptId: "c1", missionId: "EN-D01", participantId: "p1", answer: 2, correct: true, attemptNumber: 1 });
    expect(texts(tv.captions)[0]).toMatch(/^\[Resposta validada/);
  });

  it("4b. uma chave cancelada não pode ser reagendada", () => {
    const controller = new CaptionController();
    expect(controller.schedule("k", "[k]", 1_000)).toBe(true);
    controller.enterPause();
    controller.leavePause();
    expect(controller.schedule("k", "[k]", 1_000)).toBe(false);
    vi.advanceTimersByTime(5_000);
    expect(texts(controller)).toEqual([]);
  });

  it("5. FINISHED antes do atraso impede a legenda e nada repovoa a faixa", () => {
    const tv = diagnostic();
    vi.advanceTimersByTime(2_500);
    // O domínio só chega a FINISHED a partir de RESULTS: a legenda do cronômetro ainda pendente
    // representa qualquer legenda atrasada viva no momento do encerramento.
    tv.state = { ...tv.state, phase: "RESULTS" };
    expect(tv.captions.pendingKeys.length).toBeGreaterThan(0);
    tv.enter("FINISHED");
    expect(tv.captions.isFinished).toBe(true);
    expect(texts(tv.captions)).toEqual([]);
    expect(tv.captions.pendingKeys).toEqual([]);
    vi.advanceTimersByTime(20_000);
    expect(texts(tv.captions)).toEqual([]);
    expect(tv.captions.show("tarde", "[tarde]")).toBe(false);
    expect(tv.captions.schedule("tarde2", "[tarde]", 100)).toBe(false);
    expect(vi.getTimerCount()).toBe(0);
  });

  it("6. PARAR TODOS OS SONS antes do atraso impede a legenda", () => {
    const tv = diagnostic();
    vi.advanceTimersByTime(1_000);
    tv.captions.cancelPending(); // o que o comando stop-all faz com as legendas
    vi.advanceTimersByTime(10_000);
    expect(texts(tv.captions)).toEqual([]);
    // Eventos novos depois do comando continuam legendados.
    tv.run({ type: "SUBMIT_RESPONSE", actor: actors[1], attemptId: "w1", missionId: "EN-D01", participantId: "p1", answer: 9, correct: false, attemptNumber: 1 });
    expect(texts(tv.captions)[0]).toMatch(/^\[Resposta a recalcular/);
  });

  it("7. a desmontagem limpa todos os timers", () => {
    const tv = diagnostic();
    vi.advanceTimersByTime(2_500);
    expect(vi.getTimerCount()).toBeGreaterThan(0);
    const changes = vi.fn();
    const controller = new CaptionController({ onChange: changes });
    controller.schedule("a", "[a]", 1_000);
    controller.show("b", "[b]");
    tv.captions.dispose();
    controller.dispose();
    expect(vi.getTimerCount()).toBe(0);
    changes.mockClear();
    vi.advanceTimersByTime(20_000);
    expect(changes).not.toHaveBeenCalled();
    expect(controller.show("c", "[c]")).toBe(false);
  });

  it("8. duas agendas com a mesma chave não duplicam", () => {
    const controller = new CaptionController();
    expect(controller.schedule("k", "[k]", 1_000)).toBe(true);
    expect(controller.schedule("k", "[k]", 1_000)).toBe(false);
    expect(controller.schedule("k", "[k]", 500)).toBe(false);
    expect(controller.pendingKeys).toEqual(["k"]);
    expect(vi.getTimerCount()).toBe(1);
    vi.advanceTimersByTime(1_000);
    expect(texts(controller)).toEqual(["[k]"]);
    expect(controller.show("k", "[k]")).toBe(false);
    expect(texts(controller)).toEqual(["[k]"]);
  });

  it("a faixa mantém no máximo 3 legendas e cada uma some depois de 6,5 s", () => {
    const controller = new CaptionController();
    ["a", "b", "c", "d"].forEach((key) => controller.show(key, `[${key}]`));
    expect(texts(controller)).toEqual(["[b]", "[c]", "[d]"]);
    vi.advanceTimersByTime(6_500);
    expect(texts(controller)).toEqual([]);
    expect(vi.getTimerCount()).toBe(0);
  });

  it("uma época antiga nunca escreve na faixa, mesmo se o callback escapar do cancelamento", () => {
    const callbacks: Array<() => void> = [];
    const controller = new CaptionController({ timers: { setTimeout: (callback) => { callbacks.push(callback); return callbacks.length; }, clearTimeout: () => undefined } });
    controller.schedule("velha", "[velha]", 1_000);
    controller.cancelPending();
    callbacks[0]();
    expect(texts(controller)).toEqual([]);
  });
});
