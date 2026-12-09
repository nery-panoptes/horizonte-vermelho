import { memoryLocal, memorySession, setPath } from "./helpers/browserShim";
import { renderToStaticMarkup } from "react-dom/server";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { PHASE_DURATIONS_MS, WORKSHOP_TIMELINE_MINUTES, WORKSHOP_TOTAL_MINUTES } from "../src/app/config";
import { missionDeadlineMs, OPENING_BEATS, OPENING_SCENES, OPENING_SUMMARY, openingScene, openingSceneNarration, openingScenePhone, openingSceneReadouts } from "../src/app/opening";
import { SessionProvider } from "../src/app/SessionContext";
import { CUES } from "../src/audio/cues";
import { CueTracker } from "../src/audio/director";
import { OpeningCueTracker, openingLoops } from "../src/audio/openingAudio";
import {
  applyCommand, createInitialSession, OPENING_DURATION_MS, OPENING_ENERGY_DAMAGE, openingElapsedMs, openingFinished, openingRun, SECTOR_IDS,
  type AdminActor, type GameCommand, type Phase, type SectorId, type SessionState, type TeamActor,
} from "../src/domain";
import { OpeningControls } from "../src/features/admin/OpeningControls";
import { availableTimeControls, phaseAdvanceLabel } from "../src/features/admin/adminControls";
import LivingMap from "../src/features/display/map/LivingMap";
import { MapEventTracker } from "../src/features/display/map/mapEvents";
import { openingLogLines, openingMapScene, sectorFailAtMs } from "../src/features/display/map/Opening";
import { TeamPage } from "../src/features/team/TeamPage";
import { MemoryStorage } from "./helpers/fakeAudio";

const admin: AdminActor = { kind: "admin", uid: "local-admin" };
const DEVICE = "aparelho-lider";
const team = (sectorId: SectorId): TeamActor => ({ kind: "team", sectorId, deviceId: DEVICE });
const T0 = 1_900_000_000_000;
const OPEN_AT = T0 + 1_000;
const DIAG_MS = PHASE_DURATIONS_MS.DIAGNOSTIC!;
const at = (elapsedMs: number) => OPEN_AT + elapsedMs;

function seed(counts: Partial<Record<SectorId, number>> = { life_support: 1, energy: 1, biohabitat: 1, communications: 1 }, id = "abertura-teste"): SessionState {
  let state = createInitialSession(id, admin.uid);
  let t = T0 - 100_000;
  for (const sectorId of SECTOR_IDS) {
    for (let index = 1; index <= (counts[sectorId] ?? 0); index += 1) {
      const participantId = `${sectorId}-p${index}`;
      state = applyCommand(state, index === 1
        ? { type: "REGISTER_LEADER", actor: team(sectorId), participantId, name: `Líder ${sectorId}`, nowMs: t++ }
        : { type: "ADD_PARTICIPANT", actor: team(sectorId), participantId, name: `Tripulante ${index}`, nowMs: t++ });
    }
  }
  return applyCommand(state, { type: "ENTER_PHASE", actor: admin, phase: "WARMUP", durationMs: 18 * 60_000, nowMs: T0 - 50_000 });
}

/** Sessão em OPENING, iniciada em OPEN_AT. */
function opening(counts?: Partial<Record<SectorId, number>>, id?: string): SessionState {
  return applyCommand(seed(counts, id), { type: "ENTER_PHASE", actor: admin, phase: "OPENING", durationMs: 12_345, nowMs: OPEN_AT });
}

/** Sessão na abertura dirigida usada atualmente pela mesa administrativa. */
function directedOpening(counts?: Partial<Record<SectorId, number>>, id?: string): SessionState {
  return applyCommand(seed(counts, id), { type: "START_DIRECTED_OPENING", actor: admin, nowMs: OPEN_AT });
}

const run = (state: SessionState, command: GameCommand) => applyCommand(state, command);
const runId = (state: SessionState) => openingRun(state)!.runId;
const pause = (state: SessionState, nowMs: number) => run(state, { type: "PAUSE_GLOBAL", actor: admin, reason: "Mediação", nowMs });
const resume = (state: SessionState, nowMs: number) => run(state, { type: "RESUME_GLOBAL", actor: admin, nowMs });

function renderMap(state: SessionState, extra: Record<string, string> = {}): string {
  memoryLocal.clear();
  memorySession.clear();
  for (const [key, value] of Object.entries(extra)) memoryLocal.setItem(key, value);
  return renderToStaticMarkup(<LivingMap state={state} />);
}

function renderPhone(state: SessionState, sectorId: SectorId = "energy"): string {
  memoryLocal.clear();
  memorySession.clear();
  memoryLocal.setItem(`hv:session:${state.id}`, JSON.stringify(state));
  memorySession.setItem("hv:device-id", DEVICE);
  setPath(`/team/${state.id}/${sectorId}`);
  return renderToStaticMarkup(<SessionProvider><TeamPage sectorId={sectorId} /></SessionProvider>);
}

const count = (html: string, needle: string) => html.split(needle).length - 1;
const text = (html: string) => html.replace(/<[^>]+>/g, " ").replace(/&[a-z#0-9]+;/g, " ");

beforeEach(() => {
  vi.useFakeTimers();
  vi.setSystemTime(OPEN_AT);
});
afterEach(() => { vi.useRealTimers(); });

/* 1 ─────────────────────────────────────────────────────────────── */
describe("1. OPENING entre WARMUP e DIAGNOSTIC", () => {
  it("segue SETUP → WARMUP → OPENING → DIAGNOSTIC e não abre atalhos", () => {
    const setup = createInitialSession("t", admin.uid);
    expect(() => run(setup, { type: "ENTER_PHASE", actor: admin, phase: "OPENING", nowMs: 1 })).toThrow(/Transição inválida: SETUP -> OPENING/);
    const warmup = seed();
    expect(() => run(warmup, { type: "ENTER_PHASE", actor: admin, phase: "DIAGNOSTIC", durationMs: DIAG_MS, nowMs: 1 })).toThrow(/Transição inválida: WARMUP -> DIAGNOSTIC/);
    const state = opening();
    expect(state.phase).toBe("OPENING");
    // Nenhuma fase é alcançada por ENTER_PHASE durante a abertura, nem o próprio diagnóstico.
    for (const phase of ["DIAGNOSTIC", "CONTACT_ARMED", "PHI_CONTACT", "VOTING", "STABILIZATION", "RESULTS", "FINISHED", "WARMUP", "OPENING"] as Phase[]) {
      expect(() => run(state, { type: "ENTER_PHASE", actor: admin, phase, nowMs: at(1) })).toThrow();
    }
    expect(() => run(state, { type: "TRIGGER_CONTACT", actor: admin, force: true, nowMs: at(1) })).toThrow(/Transição inválida/);
    const diagnostic = run(state, { type: "SKIP_OPENING", actor: admin, runId: runId(state), diagnosticDurationMs: DIAG_MS, nowMs: at(5_000) });
    expect(diagnostic.phase).toBe("DIAGNOSTIC");
    expect(() => run(diagnostic, { type: "ENTER_PHASE", actor: admin, phase: "OPENING", nowMs: at(6_000) })).toThrow(/Transição inválida: DIAGNOSTIC -> OPENING/);
  });

  it("missões, ajustes de tempo e acréscimo na retomada ficam bloqueados na abertura", () => {
    const state = opening();
    expect(() => run(state, { type: "SUBMIT_RESPONSE", actor: team("energy"), attemptId: "a", missionId: "EN-D01", participantId: "energy-p1", answer: 1, correct: true, attemptNumber: 1, nowMs: at(1) })).toThrow(/abertura terminar/);
    expect(() => run(state, { type: "ADJUST_TIME", actor: admin, deltaMs: 60_000, reason: "x", nowMs: at(1) })).toThrow(/90 segundos/);
    const paused = pause(state, at(2_000));
    expect(() => run(paused, { type: "RESUME_GLOBAL", actor: admin, addTimeMs: 60_000, nowMs: at(3_000) })).toThrow(/sem acréscimo/);
    expect(availableTimeControls(paused)).toEqual({ pause: false, resume: true, resumeWithExtra: false, addMinute: false });
    expect(availableTimeControls(state).addMinute).toBe(false);
    expect(phaseAdvanceLabel("OPENING")).toBe("Iniciar o prólogo dirigido da missão");
  });
});

/* 2 ─────────────────────────────────────────────────────────────── */
describe("2. tempo da Rodada 1 e da oficina", () => {
  it("90 s de abertura + 10 min 30 s de diagnóstico = 12 min; total continua 105 min", () => {
    expect(OPENING_DURATION_MS).toBe(90_000);
    expect(PHASE_DURATIONS_MS.OPENING).toBe(90_000);
    expect(PHASE_DURATIONS_MS.DIAGNOSTIC).toBe(630_000);
    expect(PHASE_DURATIONS_MS.OPENING! + PHASE_DURATIONS_MS.DIAGNOSTIC!).toBe(12 * 60_000);
    expect(WORKSHOP_TIMELINE_MINUTES.OPENING + WORKSHOP_TIMELINE_MINUTES.DIAGNOSTIC).toBe(12);
    expect(WORKSHOP_TOTAL_MINUTES).toBe(105);
  });

  it("a abertura sempre dura 90 s, mesmo que a tela peça outra duração", () => {
    const state = opening();
    expect(state.clock).toMatchObject({ status: "running", durationMs: 90_000, remainingMs: 90_000, startedAtMs: OPEN_AT });
    expect(state.events.at(-1)).toMatchObject({ type: "PHASE_ENTERED", payload: { phase: "OPENING", durationMs: 90_000 } });
  });

  it("o prazo exibido na contagem emenda exatamente no relógio da Missão 1", () => {
    expect(missionDeadlineMs(OPENING_DURATION_MS)).toBe(DIAG_MS);
    expect(missionDeadlineMs(62_000)).toBe(28_000 + DIAG_MS);
    const done = run(opening(), { type: "COMPLETE_OPENING", actor: { kind: "system" }, runId: runId(opening()), diagnosticDurationMs: DIAG_MS, nowMs: at(90_000) });
    expect(done.clock).toMatchObject({ status: "running", durationMs: DIAG_MS, remainingMs: DIAG_MS });
  });
});

/* 3 ─────────────────────────────────────────────────────────────── */
describe("3. recarga e reconexão preservam o instante", () => {
  it("o instante vem do estado persistido, não da tela", () => {
    const state = opening();
    const reloaded = JSON.parse(JSON.stringify(state)) as SessionState;
    expect(openingElapsedMs(reloaded, at(41_234))).toBe(41_234);
    expect(openingScene(openingElapsedMs(reloaded, at(41_234))!).id).toBe("cascata");
    expect(openingElapsedMs(reloaded, at(500_000))).toBe(90_000);
  });

  it("uma TV que recarrega no meio da abertura não toca de novo o que já passou", () => {
    const storage = new MemoryStorage();
    const state = opening();
    const tv = new OpeningCueTracker(state, { nowMs: at(0), storage });
    const before = tv.track(state, at(30_000));
    expect(before.map((cue) => cue.cueId)).toEqual(["precursor_wave"]); // o alerta de 19,5 s foi perdido há mais de 3 s
    const reloaded = new OpeningCueTracker(state, { nowMs: at(34_000), storage: new MemoryStorage() });
    expect(reloaded.track(state, at(34_000))).toEqual([]);
    expect(reloaded.track(state, at(37_000)).map((cue) => cue.cueId)).toEqual(["electric_fail"]);
    // A lista persistida também protege uma TV que recebe o estado depois de abrir vazia.
    const empty = new OpeningCueTracker(createInitialSession(state.id, admin.uid), { nowMs: at(30_500), storage });
    expect(empty.track(state, at(30_500))).toEqual([]);
  });

  it("o mapa mostra a mesma cena antes e depois de recarregar", () => {
    vi.setSystemTime(at(50_000));
    const state = opening();
    const first = renderMap(state);
    const second = renderMap(JSON.parse(JSON.stringify(state)) as SessionState);
    expect(second).toBe(first);
    expect(first).toContain('data-scene="escudo"');
  });
});

/* 4 ─────────────────────────────────────────────────────────────── */
describe("4. a onda e suas consequências são idempotentes", () => {
  it("interpola cada avanço dirigido e congela somente depois de mostrar os efeitos", () => {
    let state = directedOpening(FIVE);
    state = run(state, { type: "SET_OPENING_SCENE", actor: admin, runId: runId(state), elapsedMs: OPENING_SCENES[3].controlMs, nowMs: at(1_000) });
    expect(openingElapsedMs(state, at(1_000))).toBe(0);
    expect(openingElapsedMs(state, at(4_000))).toBe(15_000);
    expect(openingElapsedMs(state, at(7_100))).toBe(30_000);

    vi.setSystemTime(at(5_200));
    expect(renderMap(state)).toContain("opening-precursor");
    vi.setSystemTime(at(7_100));
    expect(renderMap(state)).not.toContain("opening-precursor");

    state = run(state, { type: "SET_OPENING_SCENE", actor: admin, runId: runId(state), elapsedMs: OPENING_SCENES[4].controlMs, nowMs: at(8_000) });
    vi.setSystemTime(at(9_500));
    const cascade = renderMap(state);
    expect(cascade).toContain("opening-cascade");
    expect(cascade).toContain('data-sector="energy"');
    expect(cascade).toContain("opening-alert-frame");
  });

  it("no modo dirigido, o avanço reproduz as batidas atravessadas na ordem, sem rajada", () => {
    let state = directedOpening();
    const tv = new OpeningCueTracker(state, { nowMs: at(0) });
    state = run(state, { type: "SET_OPENING_SCENE", actor: admin, runId: runId(state), elapsedMs: OPENING_SCENES[4].controlMs, nowMs: at(1_000) });
    expect(tv.track(state, at(1_000))).toEqual([]);
    const wallAt = (openingMs: number) => at(1_000 + (openingMs / OPENING_SCENES[4].controlMs) * 6_000 + 20);
    expect(tv.track(state, wallAt(19_500)).map((cue) => cue.cueId)).toEqual(["alarm_short"]);
    expect(tv.track(state, wallAt(27_000)).map((cue) => cue.cueId)).toEqual(["precursor_wave"]);
    expect(tv.track(state, wallAt(33_000)).map((cue) => cue.cueId)).toEqual(["power_down"]);
    expect(tv.track(state, wallAt(36_600)).map((cue) => cue.cueId)).toEqual(["electric_fail"]);
    expect(tv.track(state, wallAt(42_000)).map((cue) => cue.cueId)).toEqual(["reboot_partial"]);
    expect(tv.track(state, at(8_000))).toEqual([]);
  });

  it("concluir duas vezes, pular duas vezes ou concluir uma abertura reiniciada não aplica nada", () => {
    const state = opening();
    const id = runId(state);
    expect(run(state, { type: "COMPLETE_OPENING", actor: { kind: "system" }, runId: id, diagnosticDurationMs: DIAG_MS, nowMs: at(89_000) })).toBe(state); // ainda não terminou
    expect(openingFinished(state, at(90_000))).toBe(true);
    const done = run(state, { type: "COMPLETE_OPENING", actor: { kind: "system" }, runId: id, diagnosticDurationMs: DIAG_MS, nowMs: at(90_000) });
    expect(done.phase).toBe("DIAGNOSTIC");
    expect(run(done, { type: "COMPLETE_OPENING", actor: { kind: "system" }, runId: id, diagnosticDurationMs: DIAG_MS, nowMs: at(90_100) })).toBe(done);
    expect(run(done, { type: "SKIP_OPENING", actor: admin, runId: id, diagnosticDurationMs: DIAG_MS, nowMs: at(90_200) })).toBe(done);
    expect(done.events.filter((event) => event.type === "OPENING_COMPLETED")).toHaveLength(1);
    expect(done.events.filter((event) => event.type === "PHASE_ENTERED" && event.payload.phase === "DIAGNOSTIC")).toHaveLength(1);
    // A onda precursora deixa uma consequência funcional equilibrada para a Missão 1.
    expect(OPENING_ENERGY_DAMAGE).toBe(15);
    expect(done.resources).toEqual({ ...state.resources, energy: 85 });
    expect(SECTOR_IDS.map((sectorId) => done.sectors[sectorId].integrity)).toEqual([100, 100, 100, 100]);

    const restarted = run(state, { type: "RESTART_OPENING", actor: admin, runId: id, nowMs: at(40_000) });
    expect(run(restarted, { type: "RESTART_OPENING", actor: admin, runId: id, nowMs: at(40_100) })).toBe(restarted); // clique duplo
    expect(run(restarted, { type: "COMPLETE_OPENING", actor: { kind: "system" }, runId: id, diagnosticDurationMs: DIAG_MS, nowMs: at(200_000) })).toBe(restarted);
  });

  it("entrar no diagnóstico não repete a onda no mapa nem no som", () => {
    const state = opening();
    const map = new MapEventTracker(state, null);
    const audio = new CueTracker(state, { nowMs: at(0) });
    const done = run(state, { type: "COMPLETE_OPENING", actor: { kind: "system" }, runId: runId(state), diagnosticDurationMs: DIAG_MS, nowMs: at(90_000) });
    expect(map.track(done, at(90_000))).toEqual([]);
    expect(audio.track(done, at(90_000)).cues).toEqual([]);
    const skipped = run(state, { type: "SKIP_OPENING", actor: admin, runId: runId(state), diagnosticDurationMs: DIAG_MS, nowMs: at(10_000) });
    const audioSkip = new CueTracker(state, { nowMs: at(0) });
    expect(audioSkip.track(skipped, at(10_000)).cues.map((cue) => cue.cueId)).toEqual(["clock_start"]);
    expect(new MapEventTracker(state, null).track(skipped, at(10_000))).toEqual([]);
  });

  it("cada som da abertura sai uma única vez, na ordem da história, e só com sons já aprovados", () => {
    const state = opening();
    const tv = new OpeningCueTracker(state, { nowMs: at(0) });
    const heard: string[] = [];
    for (let t = 0; t <= 90_000; t += 200) heard.push(...tv.track(state, at(t)).map((cue) => cue.cueId));
    expect(heard).toEqual(OPENING_BEATS.map((beat) => beat.cueId));
    for (const beat of OPENING_BEATS) {
      expect(CUES[beat.cueId], beat.cueId).toBeDefined();
      expect(beat.caption).toMatch(/^\[.+\]$/);
    }
    expect(tv.track(state, at(90_000))).toEqual([]);
  });
});

/* 5 e 6 ─────────────────────────────────────────────────────────── */
describe("5–6. pausa congela tudo; retomar continua sem repetir", () => {
  it("relógio, cena, sons, ambiência, mapa e celular ficam congelados; retomar segue do mesmo ponto", () => {
    let state = opening({ life_support: 2, energy: 2, biohabitat: 2, communications: 2 });
    const tv = new OpeningCueTracker(state, { nowMs: at(0) });
    for (let t = 0; t <= 74_000; t += 200) tv.track(state, at(t));
    state = pause(state, at(74_000));
    expect(openingElapsedMs(state, at(74_000))).toBe(74_000);
    expect(openingElapsedMs(state, at(200_000))).toBe(74_000);
    expect(tv.track(state, at(200_000))).toEqual([]);

    vi.setSystemTime(at(74_000));
    const mapA = renderMap(state);
    const phoneA = renderPhone(state);
    vi.setSystemTime(at(150_000));
    const mapB = renderMap(state);
    expect(mapB).toBe(mapA); // astronautas, cena e terminal da base idênticos
    expect(mapA).toContain("is-paused");
    expect(mapA).toContain("Cena 9 de 10 · Congelada");
    expect(renderPhone(state)).toBe(phoneA);
    expect(phoneA).toContain("pausada");

    // Retoma 76 s depois: a cena continua de 74 s, e nada do que já tocou volta.
    state = resume(state, at(150_000));
    expect(openingElapsedMs(state, at(150_000))).toBe(74_000);
    expect(openingElapsedMs(state, at(160_000))).toBe(84_000);
    expect(tv.track(state, at(150_000))).toEqual([]);
    expect(openingFinished(state, at(150_000 + 16_000))).toBe(true);
    expect(openingFinished(state, at(150_000 + 15_000))).toBe(false);
  });

  it("na pausa a ambiência some; antes do impacto é calma, no apagão só o vento", () => {
    const state = opening();
    expect(openingLoops(state, 5_000, null)).toEqual({ loop_base: 1 });
    expect(openingLoops(state, 38_000, null)).toEqual({ loop_storm: 0.25 });
    expect(Object.keys(openingLoops(state, 60_000, null))).toEqual(expect.arrayContaining(["loop_base", "loop_storm", "loop_energy"]));
  });

  it("retomar no meio de uma batida perdida não dispara uma rajada de sons", () => {
    let state = opening();
    const tv = new OpeningCueTracker(state, { nowMs: at(0) });
    tv.track(state, at(26_000));
    state = pause(state, at(26_000));
    state = resume(state, at(60_000));
    expect(tv.track(state, at(61_000)).map((cue) => cue.cueId)).toEqual(["precursor_wave"]);
  });
});

/* 7 ─────────────────────────────────────────────────────────────── */
describe("7. pular e reiniciar exigem administrador e ficam no log", () => {
  it("só o administrador da sessão pula ou reinicia, com confirmação de execução e registro", () => {
    const state = opening();
    const id = runId(state);
    const intruder: AdminActor = { kind: "admin", uid: "outra-pessoa" };
    expect(() => run(state, { type: "SKIP_OPENING", actor: intruder, runId: id, diagnosticDurationMs: DIAG_MS, nowMs: at(1) })).toThrow(/administrador/);
    expect(() => run(state, { type: "RESTART_OPENING", actor: intruder, runId: id, nowMs: at(1) })).toThrow(/administrador/);

    const skipped = run(state, { type: "SKIP_OPENING", actor: admin, runId: id, diagnosticDurationMs: DIAG_MS, nowMs: at(30_000) });
    expect(skipped.resources.energy).toBe(85);
    expect(skipped.events.slice(-2).map((event) => [event.type, event.payload])).toEqual([
      ["OPENING_SKIPPED", { runId: id, atElapsedMs: 30_000 }],
      ["PHASE_ENTERED", { phase: "DIAGNOSTIC", durationMs: DIAG_MS, via: "opening_skipped", openingEnergyDamage: -15, energy: 85 }],
    ]);
    expect(skipped.clock).toMatchObject({ status: "running", remainingMs: DIAG_MS, startedAtMs: at(30_000) });

    const restarted = run(state, { type: "RESTART_OPENING", actor: admin, runId: id, nowMs: at(50_000) });
    expect(restarted.events.at(-1)).toMatchObject({ type: "OPENING_RESTARTED", actor: admin, payload: { previousRunId: id, atElapsedMs: 50_000 } });
    expect(openingElapsedMs(restarted, at(50_000))).toBe(0);
    expect(openingRun(restarted)).toMatchObject({ restarts: 1, startedAtMs: at(50_000) });
    // Reiniciar devolve as batidas: a nova execução toca de novo, uma vez.
    const tv = new OpeningCueTracker(state, { nowMs: at(0) });
    for (let t = 0; t <= 50_000; t += 200) tv.track(state, at(t));
    const replay: string[] = [];
    for (let t = 50_000; t <= 50_000 + 30_000; t += 200) replay.push(...tv.track(restarted, t + OPEN_AT).map((cue) => cue.cueId));
    expect(replay).toEqual(["alarm_short", "precursor_wave"]);
  });

  it("recarregar nunca reinicia: só o comando explícito faz isso", () => {
    const state = opening();
    const reloaded = JSON.parse(JSON.stringify(state)) as SessionState;
    expect(openingRun(reloaded)).toEqual(openingRun(state));
    expect(reloaded.events.filter((event) => event.type === "OPENING_RESTARTED")).toHaveLength(0);
  });

  it("pular ou reiniciar durante a pausa é recusado (retome antes)", () => {
    const paused = pause(opening(), at(10_000));
    expect(() => run(paused, { type: "SKIP_OPENING", actor: admin, runId: runId(paused), diagnosticDurationMs: DIAG_MS, nowMs: at(11_000) })).toThrow(/Pausa/);
    expect(() => run(paused, { type: "RESTART_OPENING", actor: admin, runId: runId(paused), nowMs: at(11_000) })).toThrow(/Pausa/);
  });

  it("o painel dirigido mantém a cena até o comando e oferece avanço, retorno e conclusão", () => {
    let state = directedOpening();
    state = run(state, { type: "SET_OPENING_SCENE", actor: admin, runId: runId(state), elapsedMs: OPENING_SCENES[5].controlMs, nowMs: at(47_000) });
    vi.setSystemTime(at(47_000));
    const transitioning = renderToStaticMarkup(<OpeningControls state={state} admin={admin} run={() => undefined} />);
    expect(transitioning).toContain("Transição para a cena 6: Escudo indisponível");
    expect(transitioning).toContain("Acontecimento em reprodução");
    vi.setSystemTime(at(53_100));
    const html = renderToStaticMarkup(<OpeningControls state={state} admin={admin} run={() => undefined} />);
    expect(html).toContain("Cena 6 de 10: Escudo indisponível");
    expect(html).toContain("Aguardando seu comando");
    expect(html).toContain("Próximo acontecimento");
    expect(html).toContain("Cena anterior");
    expect(html).toContain("Voltar ao início");
    expect(html).toContain("Pular restante");
    expect(html).toContain("4 astronautas");
    expect(html).toContain("Áudio da TV:");
    expect(html).toContain("legendas");
    state = run(state, { type: "SET_OPENING_SCENE", actor: admin, runId: runId(state), elapsedMs: OPENING_SCENES[9].controlMs, nowMs: at(54_000) });
    vi.setSystemTime(at(60_100));
    const last = renderToStaticMarkup(<OpeningControls state={state} admin={admin} run={() => undefined} />);
    expect(last).toContain("Encerrar prólogo e iniciar Missão 1");
  });
});

/* 8 ─────────────────────────────────────────────────────────────── */
describe("8. celulares em espera calma", () => {
  it("após o credenciamento, aguardam as instruções da Estação antes do prólogo", () => {
    const html = renderPhone(seed());
    expect(html).toContain("Credenciamento concluído");
    expect(html).toContain("Aguardando instruções da Estação");
    expect(html).toContain("incorporada à tripulação da Missão Horizonte Vermelho");
  });

  it("mostram texto curto equivalente à cena da TV, sem missão", () => {
    for (const [elapsed, sceneId] of [[2_000, "normalidade"], [30_000, "impacto"], [47_000, "escudo"], [75_000, "corrida"]] as const) {
      vi.setSystemTime(at(elapsed));
      const html = renderPhone(opening());
      const scene = OPENING_SCENES.find((item) => item.id === sceneId)!;
      expect(html).toContain(`data-opening-scene="${sceneId}"`);
      expect(html).toContain(openingScenePhone(scene, 4));
      expect(html).toContain(`cena ${scene.number} de 10`);
      expect(html).not.toContain("mission-countdown");
      expect(html).not.toContain("Enviar resposta");
    }
  });
});

/* 9 e 10 ───────────────────────────────────────────────────────── */
describe("9–10. leitura em qualquer modo", () => {
  it("a abertura dirigida mostra todos os astronautas credenciados e recusa tripulação vazia", () => {
    const state = directedOpening({ life_support: 2, energy: 1, biohabitat: 3, communications: 1 });
    const html = renderMap(state);
    expect(count(html, "data-participant=")).toBe(7);
    expect(html).toContain("7 astronautas credenciados");
    expect(() => applyCommand(seed({}, "sem-tripulacao"), { type: "START_DIRECTED_OPENING", actor: admin, nowMs: OPEN_AT })).toThrow(/Credencie ao menos um astronauta/);
  });

  it("o terminal da base traz título, leituras e texto central em todas as cenas", () => {
    for (const scene of OPENING_SCENES) {
      vi.setSystemTime(at(scene.startMs + 500));
      const html = renderMap(opening());
      expect(html).toContain(`data-scene="${scene.id}"`);
      expect(html).toContain(`<h2>${scene.title}</h2>`);
      expect(html).toContain(`<p class="opening-narration" aria-live="polite">${openingSceneNarration(scene, 4)}</p>`);
      openingSceneReadouts(scene, 4).forEach((line) => expect(html).toContain(line));
    }
    vi.setSystemTime(at(66_000));
    const countdown = renderMap(opening());
    OPENING_SUMMARY.forEach((line) => expect(countdown).toContain(`<p class="is-shown">${line}</p>`));
    expect(countdown).toContain("Prazo da Missão 1");
  });

  it("usa a quantidade real de astronautas cadastrados no prólogo", () => {
    vi.setSystemTime(at(2_000));
    const html = renderMap(opening({ life_support: 1, energy: 2, biohabitat: 3, communications: 7 }));
    expect(html).toContain("são os 13 astronautas da Missão Horizonte Vermelho");
    expect(html).toContain("13 astronautas credenciados");
    expect(html).not.toContain("20 astronautas credenciados");
  });

  it("movimento reduzido e modo econômico: sem clarão nem corrida, mesma causalidade em texto e placas", () => {
    for (const extra of [{ "hv:tv:economico": "1" }]) {
      vi.setSystemTime(at(27_300));
      const impact = renderMap(opening(FIVE), extra);
      expect(impact).not.toContain("opening-flash");
      expect(impact).not.toContain("opening-sweep");
      expect(impact).toContain("A onda precursora atinge Marte");
      vi.setSystemTime(at(72_000));
      const run = renderMap(opening(FIVE), extra);
      expect(count(run, "astro--run")).toBe(0);
      expect(count(run, 'class="astro')).toBe(20);
      vi.setSystemTime(at(40_000));
      const failing = renderMap(opening(FIVE), extra);
      expect(count(failing, "plate--falha")).toBe(4);
      expect(count(failing, "✕ Em falha")).toBeGreaterThanOrEqual(4);
    }
    // Com animação, o clarão é único e fraco (sem alternância).
    vi.setSystemTime(at(27_300));
    expect(renderMap(opening(FIVE))).toContain("opening-flash");
  });
});

const FIVE = { life_support: 5, energy: 5, biohabitat: 5, communications: 5 };

/* 11 ─────────────────────────────────────────────────────────────── */
describe("11. leitor de tela recebe a história na ordem", () => {
  it("o diário (aria-live) anuncia cada cena e a lista oculta guarda a sequência completa", () => {
    expect(openingLogLines(90_000, 10, 4).map((line) => line.text).reverse()).toEqual(OPENING_SCENES.map((scene) => openingSceneNarration(scene, 4)));
    vi.setSystemTime(at(55_000));
    const html = renderMap(opening());
    const list = html.slice(html.indexOf('aria-label="Abertura até aqui"'));
    const positions = OPENING_SCENES.slice(0, 7).map((scene) => list.indexOf(openingSceneNarration(scene, 4)));
    expect(positions.every((value) => value > 0)).toBe(true);
    expect([...positions].sort((a, b) => a - b)).toEqual(positions);
    expect(list).not.toContain(openingSceneNarration(OPENING_SCENES[7], 4));
    expect(html).toMatch(/class="hud-log" aria-label="Diário da base" aria-live="polite"/);
    expect(html).toContain("7/10");
  });
});

/* 12 ─────────────────────────────────────────────────────────────── */
describe("12. 0, 1, 5 e 7 participantes por setor", () => {
  it("lazer antes da corrida e postos depois, com a mesma contagem e +2 fora de quadro", () => {
    const counts = { life_support: 0, energy: 1, biohabitat: 5, communications: 7 };
    for (const elapsed of [5_000, 60_000, 88_000]) {
      vi.setSystemTime(at(elapsed));
      const html = renderMap(opening(counts));
      expect(count(html, 'data-sector="life_support" data-leader')).toBe(0);
      for (const [sectorId, visible] of [["life_support", 0], ["energy", 1], ["biohabitat", 5], ["communications", 5]] as const) {
        expect(count(html, `class="astro" data-sector="${sectorId}"`) + count(html, `class="astro astro--run" data-sector="${sectorId}"`), `${sectorId} @${elapsed}`).toBe(visible);
      }
      expect(html).toContain("+2 fora de quadro");
    }
    const before = openingMapScene(5_000);
    const after = openingMapScene(88_000);
    expect(before.leisure).toBe(true);
    expect(after.leisure).toBe(false);
  });

  it("os quatro setores caem em cascata, um a um", () => {
    const order = [...SECTOR_IDS].sort((a, b) => sectorFailAtMs(a) - sectorFailAtMs(b));
    expect(order).toEqual(["energy", "life_support", "biohabitat", "communications"]);
    expect(openingMapScene(33_500).failedSectors.size).toBe(1);
    expect(openingMapScene(37_000).failedSectors.size).toBe(4);
    expect(openingMapScene(20_000).shieldProgrammed).toBe(true);
    expect(openingMapScene(46_000).shieldProgrammed).toBe(false);
  });
});

/* 13 ─────────────────────────────────────────────────────────────── */
describe("13. nada na abertura antecipa Phi", () => {
  it("nenhum texto, som, legenda ou camada do mapa cita Phi ou a Épsilon-21", () => {
    const forbidden = /phi|φ|épsilon|epsilon|alien|nave desconhecida/i;
    for (const scene of OPENING_SCENES) [scene.title, scene.narration, scene.phone, ...scene.readouts].forEach((line) => expect(line).not.toMatch(forbidden));
    OPENING_SUMMARY.forEach((line) => expect(line).not.toMatch(forbidden));
    OPENING_BEATS.forEach((beat) => { expect(beat.caption).not.toMatch(forbidden); expect(beat.cueId).not.toMatch(/phi|epsilon/); });
    for (const scene of OPENING_SCENES) {
      vi.setSystemTime(at(scene.startMs + 1_000));
      const html = renderMap(opening());
      expect(html).toContain("phi--nenhum");
      expect(text(html)).not.toMatch(forbidden);
      expect(text(renderPhone(opening()))).not.toMatch(forbidden);
    }
  });
});
