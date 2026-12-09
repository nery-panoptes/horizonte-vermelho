import { memoryLocal, memorySession } from "./helpers/browserShim";
import { createHash } from "node:crypto";
import { existsSync, readFileSync } from "node:fs";
import { join } from "node:path";
import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it } from "vitest";
import { applyCommand, createInitialSession, SECTOR_IDS, type AdminActor, type GameCommand, type Phase, type SectorId, type SessionState, type TeamActor } from "../src/domain";
import { Structures } from "../src/features/display/map/art/rooms";
import { resourceCritical, TransmissionPanel } from "../src/features/display/map/Hud";
import { STATIONS, LEISURE, ZONE_ORDER, ZONES } from "../src/features/display/map/layout";
import LivingMap, { cameraFor, constrainCamera, MAX_MAP_ZOOM, MIN_MAP_ZOOM, zoomCameraAt } from "../src/features/display/map/LivingMap";
import { EFFECT_MS, MapEventTracker, recentLog, type KeyValueStore, type MapEffect } from "../src/features/display/map/mapEvents";
import { allPlacedCrew, phiStage, placedCrew, runRoute, stormStage, zoneView } from "../src/features/display/map/mapState";
import { CREW_BANK } from "../src/features/team/terminal/crewBank";
import { throughOpening } from "./helpers/opening";

const ROOT = join(__dirname, "..");
const SPRITES_DIR = join(ROOT, "..", "03_ARTE_2D", "mapa_base_viva", "sprites");
const PHI_SOURCE = join(ROOT, "..", "03_ARTE_2D", "identidade", "propostas_claude", "eventos_especiais", "phi-conceito.svg");
const PHI_APPROVED_MD5 = "53387b1423a8280d2455cb53d7fea02d";
const DEVICE = "aparelho-lider";
const admin: AdminActor = { kind: "admin", uid: "local-admin" };
const team = (sectorId: SectorId, deviceId = DEVICE): TeamActor => ({ kind: "team", sectorId, deviceId });

let clock = 1_000_000;
const run = (state: SessionState, command: GameCommand) => applyCommand(state, command);
const md5 = (path: string) => createHash("md5").update(readFileSync(path)).digest("hex");

function seed(counts: Partial<Record<SectorId, number>>, sessionId = "mapa-teste"): SessionState {
  let state = createInitialSession(sessionId, admin.uid);
  for (const sectorId of SECTOR_IDS) {
    for (let index = 1; index <= (counts[sectorId] ?? 0); index += 1) {
      const participantId = `${sectorId}-p${index}`;
      state = run(state, index === 1
        ? { type: "REGISTER_LEADER", actor: team(sectorId), participantId, name: `Líder ${sectorId}`, nowMs: clock++ }
        : { type: "ADD_PARTICIPANT", actor: team(sectorId), participantId, name: `Tripulante ${sectorId} ${index}`, nowMs: clock++ });
    }
  }
  return state;
}

function to(state: SessionState, ...phases: Array<Phase | "!contact">): SessionState {
  let next = state;
  for (const phase of phases) {
    next = phase === "!contact"
      ? run(next, { type: "TRIGGER_CONTACT", actor: admin, force: true, nowMs: clock++ })
      : phase === "DIAGNOSTIC" && next.phase === "WARMUP" ? throughOpening(next, admin, 10 * 60_000, clock++)
      : run(next, { type: "ENTER_PHASE", actor: admin, phase, durationMs: 10 * 60_000, nowMs: clock++ });
  }
  return next;
}

const FULL = { life_support: 7, energy: 7, biohabitat: 7, communications: 7 };
const answer = (state: SessionState, sectorId: SectorId, participantId: string, attemptId: string, correct: boolean, attemptNumber: number) =>
  run(state, { type: "SUBMIT_RESPONSE", actor: team(sectorId), attemptId, missionId: "missao-teste", participantId, answer: correct ? 1 : 0, correct, attemptNumber, nowMs: clock++ });

class Store implements KeyValueStore {
  map = new Map<string, string>();
  getItem(key: string) { return this.map.get(key) ?? null; }
  setItem(key: string, value: string) { this.map.set(key, value); }
}

function renderMap(state: SessionState, extra: Record<string, string> = {}): string {
  memoryLocal.clear();
  memorySession.clear();
  for (const [key, value] of Object.entries(extra)) memoryLocal.setItem(key, value);
  return renderToStaticMarkup(<LivingMap state={state} />);
}

/* ───────────────────────────── arte e arquivos aprovados ───────────────────────────── */

describe.skipIf(!existsSync(join(SPRITES_DIR, "manifesto_sprites.json")) || !existsSync(PHI_SOURCE))("arquivos do mapa vivo", () => {
  it("publica os 80 sprites 3/4 (posto, ação e versões de liderança) idênticos à arte gerada", () => {
    const manifest = JSON.parse(readFileSync(join(SPRITES_DIR, "manifesto_sprites.json"), "utf8")) as { viewbox: number[] };
    expect(CREW_BANK).toHaveLength(20);
    for (const identity of CREW_BANK) {
      for (const file of ["mapa_posto.svg", "mapa_posto_lider.svg", "mapa_acao.svg", "mapa_acao_lider.svg"]) {
        const published = join(ROOT, "public", "crew", identity.code, file);
        expect(existsSync(published), published).toBe(true);
        expect(md5(published)).toBe(md5(join(SPRITES_DIR, identity.code, file)));
        const svg = readFileSync(published, "utf8");
        expect(svg).toContain(`viewBox="${manifest.viewbox.join(" ")}"`);
        expect(svg).not.toContain("<text");
      }
      const leader = readFileSync(join(ROOT, "public", "crew", identity.code, "mapa_posto_lider.svg"), "utf8");
      expect(leader).toContain("marcador-lider");
    }
  });

  it("usa a prancha aprovada de Phi sem nenhuma alteração", () => {
    const published = join(ROOT, "public", "phi", "phi-conceito.svg");
    expect(md5(PHI_SOURCE)).toBe(PHI_APPROVED_MD5);
    expect(md5(published)).toBe(PHI_APPROVED_MD5);
  });
});

describe("transmissão de Phi", () => {
  it("ocupa a TV somente durante o primeiro contato e é retirada na votação", () => {
    const contact = to(seed(FULL), "WARMUP", "DIAGNOSTIC", "!contact");
    const voting = to(contact, "VOTING");
    const panel = (state: SessionState) => renderToStaticMarkup(
      <TransmissionPanel state={state} phiArt="/phi/phi-conceito.svg"><p>Mensagem integral de Phi</p></TransmissionPanel>,
    );
    expect(panel(contact)).toContain("tx-panel");
    expect(panel(contact)).toContain("Mensagem integral de Phi");
    expect(panel(voting)).toBe("");
  });
});

/* ───────────────────────────── planta da base ───────────────────────────── */

describe("planta da Base Horizonte", () => {
  it("tem as 12 áreas obrigatórias, cada uma selecionável", () => {
    expect(ZONE_ORDER).toHaveLength(12);
    expect(new Set(ZONE_ORDER)).toEqual(new Set(["life_support", "energy", "biohabitat", "communications", "nucleo", "dormitorio", "refeitorio", "hangar", "piscina", "bar", "enfermaria", "doca"]));
    const html = renderMap(to(seed(FULL), "WARMUP", "DIAGNOSTIC"));
    for (const zone of ZONE_ORDER) expect(html).toContain(`data-zone="${zone}"`);
    expect(html.match(/class="zone-hit"/g)).toHaveLength(12);
    expect(html.match(/tabindex="0"/g)!.length).toBeGreaterThanOrEqual(12);
  });

  it("dormitório com 14 beliches (28 camas), refeitório com 28 lugares, 3 sinucas e 4 naves de 7 lugares", () => {
    const html = renderToStaticMarkup(<svg><Structures /></svg>);
    expect(html.match(/data-item="beliche"/g)).toHaveLength(14);
    expect(html.match(/data-camas="2"/g)).toHaveLength(14);
    expect(html.match(/data-item="lugar-refeitorio"/g)).toHaveLength(28);
    expect(html.match(/data-item="sinuca"/g)).toHaveLength(3);
    expect(html.match(/data-item="nave" data-lugares="7"/g)).toHaveLength(4);
  });

  it("cinco postos e cinco lugares de lazer por setor; rota até o posto começa no lazer e termina no posto", () => {
    for (const sectorId of SECTOR_IDS) {
      expect(STATIONS[sectorId]).toHaveLength(5);
      expect(LEISURE[sectorId]).toHaveLength(5);
      for (let slot = 0; slot < 5; slot += 1) {
        const route = runRoute(sectorId, slot);
        expect(route[0]).toEqual([LEISURE[sectorId][slot].x, LEISURE[sectorId][slot].y]);
        expect(route[route.length - 1]).toEqual([STATIONS[sectorId][slot].x, STATIONS[sectorId][slot].y]);
      }
    }
  });

  it("a câmera de foco enquadra cada área sem sair do palco", () => {
    expect(cameraFor(null)).toEqual({ x: 0, y: 0, s: 1 });
    for (const zone of ZONE_ORDER) {
      const camera = cameraFor(zone);
      expect(camera.s).toBeGreaterThan(1);
      expect(camera.s).toBeLessThanOrEqual(2.6);
      expect(ZONES[zone].rooms.length).toBeGreaterThan(0);
    }
  });

  it("zoom manual preserva o ponto sob o cursor e respeita os limites", () => {
    const start = { x: 0, y: 0, s: 1 };
    const point = { x: 1920, y: 1080 };
    const zoomed = zoomCameraAt(start, point, 2);
    expect(zoomed).toEqual({ x: -1920, y: -1080, s: 2 });
    expect((point.x - zoomed.x) / zoomed.s).toBe(point.x);
    expect((point.y - zoomed.y) / zoomed.s).toBe(point.y);
    expect(zoomCameraAt(zoomed, point, .1)).toEqual({ x: 0, y: 0, s: MIN_MAP_ZOOM });
    expect(zoomCameraAt(start, point, 99).s).toBe(MAX_MAP_ZOOM);
  });

  it("arrasto não permite perder completamente a base e publica controles visíveis", () => {
    const constrained = constrainCamera({ x: 99_999, y: -99_999, s: 2 });
    expect(constrained.x).toBeLessThanOrEqual(720);
    expect(constrained.y).toBeGreaterThanOrEqual(2160 - 2160 * constrained.s - 720);
    const html = renderMap(to(seed(FULL), "WARMUP", "DIAGNOSTIC"));
    expect(html).toContain('aria-label="Controles de navegação do mapa"');
    expect(html).toContain("Rodinha: zoom");
    expect(html).toContain("Visão geral");
  });
});

/* ───────────────────────────── tripulação no mapa ───────────────────────────── */

describe("tripulação no mapa", () => {
  it("0, 1, 5 e 7 participantes → 0, 1, 5 e 5 astronautas; +2 fora de quadro", () => {
    const state = to(seed({ life_support: 0, energy: 1, biohabitat: 5, communications: 7 }), "WARMUP", "DIAGNOSTIC");
    expect(placedCrew(state, "life_support", false)).toHaveLength(0);
    expect(placedCrew(state, "energy", false)).toHaveLength(1);
    expect(placedCrew(state, "biohabitat", false)).toHaveLength(5);
    expect(placedCrew(state, "communications", false)).toHaveLength(5);
    expect(zoneView(state, "communications").offFrame).toBe(2);
    expect(zoneView(state, "biohabitat").offFrame).toBe(0);
    expect(zoneView(state, "life_support").status).toBe("vazio");
  });

  it("28 cadastrados → 20 sprites, com a liderança sempre no posto 0", () => {
    const state = to(seed(FULL), "WARMUP", "DIAGNOSTIC");
    const crew = allPlacedCrew(state);
    expect(crew).toHaveLength(20);
    for (const sectorId of SECTOR_IDS) {
      const sector = crew.filter((member) => member.sectorId === sectorId);
      expect(sector[0].member.isLeader).toBe(true);
      expect(sector[0].sprite).toMatch(/mapa_posto_lider\.svg$/);
      expect(sector.filter((member) => member.member.isLeader)).toHaveLength(1);
    }
    const html = renderMap(state);
    expect(html.match(/class="astro"/g)).toHaveLength(20);
    expect(html.match(/data-leader="true"/g)).toHaveLength(4);
    expect(html.match(/class="offframe-tag"/g)).toHaveLength(4);
    expect(html.match(/>\+2 Fora de quadro</g)).toHaveLength(4);
  });

  it("antes da onda a tripulação está no lazer; depois, nos postos", () => {
    const setup = seed({ life_support: 5, energy: 5, biohabitat: 5, communications: 5 });
    expect(allPlacedCrew(setup).every((member) => member.atLeisure)).toBe(true);
    const diagnostic = to(setup, "WARMUP", "DIAGNOSTIC");
    const crew = allPlacedCrew(diagnostic);
    expect(crew.every((member) => !member.atLeisure)).toBe(true);
    expect(crew.every((member) => member.x === STATIONS[member.sectorId][member.slot].x)).toBe(true);
  });

  it("cada pessoa mantém o rosto após remoção e transferência de liderança", () => {
    let state = to(seed({ life_support: 5, energy: 5, biohabitat: 3, communications: 2 }), "WARMUP", "DIAGNOSTIC");
    const faces = (current: SessionState) => Object.fromEntries(allPlacedCrew(current).map((member) => [member.member.participant.id, member.member.identity!.code]));
    const before = faces(state);
    state = run(state, { type: "REMOVE_PARTICIPANT", actor: admin, participantId: "energy-p3", reason: "teste", nowMs: clock++ });
    const afterRemoval = faces(state);
    expect(afterRemoval["energy-p3"]).toBeUndefined();
    for (const [participantId, code] of Object.entries(afterRemoval)) expect(code).toBe(before[participantId]);
    state = run(state, { type: "TRANSFER_LEADER", actor: admin, sectorId: "biohabitat", participantId: "biohabitat-p2", newDeviceId: "novo", reason: "teste", nowMs: clock++ });
    const afterTransfer = faces(state);
    for (const [participantId, code] of Object.entries(afterTransfer)) expect(code).toBe(before[participantId]);
    const bio = placedCrew(state, "biohabitat", false);
    expect(bio[0].member.participant.id).toBe("biohabitat-p2");
    expect(bio[0].sprite).toMatch(/_lider\.svg$/);
  });
});

/* ───────────────────────────── eventos: uma vez só ───────────────────────────── */

describe("efeitos de eventos no mapa", () => {
  it("anima cada evento uma única vez, nunca o que já existia, e não repete após recarregar", () => {
    const store = new Store();
    let state = to(seed({ life_support: 5, energy: 5, biohabitat: 5, communications: 7 }), "WARMUP", "DIAGNOSTIC");
    const tracker = new MapEventTracker(state, store);
    expect(tracker.track(state, clock)).toEqual([]);
    state = answer(state, "energy", "energy-p2", "a1", true, 1);
    const effects = tracker.track(state, clock);
    expect(effects).toHaveLength(1);
    expect(effects[0]).toMatchObject({ kind: "answer", sectorId: "energy", result: "correct", offFrame: false });
    expect(tracker.track(state, clock)).toEqual([]);
    const reloaded = new MapEventTracker(state, store);
    expect(reloaded.track(state, clock)).toEqual([]);
    expect(JSON.parse(store.getItem("hv:map:seen:mapa-teste")!).length).toBeGreaterThan(0);
  });

  it("a onda precursora não é mais efeito de evento: entrar no diagnóstico (pulando ou não) não repete a onda", () => {
    const store = new Store();
    let state = to(seed({ life_support: 5 }), "WARMUP");
    const tracker = new MapEventTracker(state, store);
    state = to(state, "DIAGNOSTIC");
    expect(tracker.track(state, clock).map((effect) => effect.kind)).toEqual([]);
  });

  it("ignora eventos antigos (fora da janela de 20 s)", () => {
    let state = to(seed({ energy: 2 }), "WARMUP", "DIAGNOSTIC");
    const tracker = new MapEventTracker(state, null);
    state = answer(state, "energy", "energy-p1", "velho", true, 1);
    expect(tracker.track(state, clock + 60_000)).toEqual([]);
  });

  it("distingue acerto, erro, erro repetido e tempo esgotado", () => {
    let state = to(seed({ life_support: 3 }), "WARMUP", "DIAGNOSTIC");
    const tracker = new MapEventTracker(state, null);
    state = answer(state, "life_support", "life_support-p1", "c1", true, 1);
    state = answer(state, "life_support", "life_support-p2", "w1", false, 1);
    state = answer(state, "life_support", "life_support-p2", "w2", false, 2);
    state = answer(state, "life_support", "life_support-p3", "timeout-r1-q1-life_support-p3", false, 3);
    const results = tracker.track(state, clock).map((effect) => (effect as Extract<MapEffect, { kind: "answer" }>).result);
    expect(results).toEqual(["correct", "wrong", "repeat", "timeout"]);
  });

  it("participante 7 respondendo: nome real e ação coletiva de um astronauta visível", () => {
    let state = to(seed({ communications: 7 }), "WARMUP", "DIAGNOSTIC");
    const tracker = new MapEventTracker(state, null);
    state = answer(state, "communications", "communications-p7", "p7", true, 1);
    const [effect] = tracker.track(state, clock) as Array<Extract<MapEffect, { kind: "answer" }>>;
    expect(effect.participantName).toBe("Tripulante communications 7");
    expect(effect.offFrame).toBe(true);
    expect(effect.actorSlot).toBeGreaterThanOrEqual(0);
    expect(effect.actorSlot).toBeLessThan(5);
  });

  it("duração finita para todo efeito", () => {
    for (const value of Object.values(EFFECT_MS)) expect(value).toBeGreaterThan(0);
  });

  it("diário em português, sem nomes técnicos de evento", () => {
    let state = to(seed({ energy: 2 }), "WARMUP", "DIAGNOSTIC");
    state = answer(state, "energy", "energy-p1", "x1", false, 1);
    const text = recentLog(state, 6).map((line) => line.text).join(" | ");
    expect(text).toContain("Reparo falhou");
    expect(text).not.toMatch(/[A-Z]{3,}_[A-Z]+/);
  });
});

/* ───────────────────────────── tempestade, Phi, pausa e modos ───────────────────────────── */

describe("estados de cena", () => {
  it("tempestade: prevista antes da onda, emergência depois, frente na estabilização", () => {
    expect(stormStage("SETUP")).toBe("prevista");
    expect(stormStage("WARMUP")).toBe("prevista");
    expect(stormStage("DIAGNOSTIC")).toBe("emergencia");
    expect(stormStage("PHI_CONTACT")).toBe("emergencia");
    expect(stormStage("STABILIZATION")).toBe("frente");
    expect(stormStage("RESULTS")).toBe("desfecho");
  });

  it("Phi: detecção, aproximação, votação, Hipátia e os dois ramos", () => {
    const base = to(seed({ life_support: 1, energy: 1, biohabitat: 1, communications: 1 }), "WARMUP", "DIAGNOSTIC");
    expect(phiStage(base)).toBe("nenhum");
    const contact = to(base, "!contact");
    expect(phiStage(contact)).toBe("aproximacao");
    const voting = to(contact, "VOTING");
    expect(phiStage(voting)).toBe("votacao");
    let welcomed = voting;
    for (const sectorId of ["life_support", "energy", "biohabitat"] as SectorId[]) welcomed = run(welcomed, { type: "CAST_VOTE", actor: team(sectorId), decision: "WELCOME", nowMs: clock++ });
    welcomed = run(welcomed, { type: "CAST_VOTE", actor: team("communications"), decision: "DENY", nowMs: clock++ });
    welcomed = run(welcomed, { type: "RESOLVE_VOTE", actor: admin, nowMs: clock++ });
    expect(phiStage(welcomed)).toBe("acolhido");
    expect(zoneView(welcomed, "enfermaria").status).toBe("quarentena");
    const html = renderMap(welcomed);
    expect(html).toContain("phi/phi-conceito.svg");
    expect(html).toContain("QUARENTENA ATIVA");
    expect(html).toContain('data-door="doca-n" data-state="selada"');
    expect(html).not.toContain("shield-dome");

    welcomed = to(welcomed, "STABILIZATION");
    welcomed = run(welcomed, { type: "SUBMIT_RESPONSE", actor: team("energy"), attemptId: "phi-analysis", missionId: "EVENT:ENERGY-PHI", participantId: "energy-p1", answer: 1, correct: true, attemptNumber: 1, nowMs: clock++ });
    welcomed = run(welcomed, { type: "SUBMIT_RESPONSE", actor: team("energy"), attemptId: "phi-coupling", missionId: "EVENT:ENERGY-SHIELD", participantId: "energy-p1", answer: 1, correct: true, attemptNumber: 1, nowMs: clock++ });
    expect(renderMap(welcomed)).toContain("shield-dome");
  });

  it("escudo: pronto antes da onda, indisponível depois (cúpula só com escudo > 0)", () => {
    const setup = seed({ energy: 1 });
    expect(renderMap(setup)).toContain("ESCUDO PRONTO");
    const diagnostic = to(setup, "WARMUP", "DIAGNOSTIC");
    const html = renderMap(diagnostic);
    expect(html).toContain("ESCUDO INDISPONÍVEL");
    expect(html).not.toContain("shield-dome");
  });

  it("votação mostra só “voto registrado”, sem revelar a escolha", () => {
    let state = to(seed({ life_support: 1, energy: 1, biohabitat: 1, communications: 1 }), "WARMUP", "DIAGNOSTIC", "!contact", "VOTING");
    state = run(state, { type: "CAST_VOTE", actor: team("energy"), decision: "DENY", nowMs: clock++ });
    const html = renderMap(state);
    expect(html.match(/class="vote-lamp vote-lamp--on"/g)).toHaveLength(1);
    expect(html.match(/class="vote-lamp"/g)).toHaveLength(3);
    expect(html).not.toMatch(/DENY|WELCOME|negar|acolher/i);
  });

  it("pausa pedagógica: moldura calma, nada foi perdido, classe que congela as animações", () => {
    const state = run(to(seed({ energy: 2 }), "WARMUP", "DIAGNOSTIC"), { type: "PAUSE_GLOBAL", actor: admin, reason: "Mediação", nowMs: clock++ });
    const html = renderMap(state);
    expect(html).toContain("Pausa Pedagógica");
    expect(html).toContain("Nada foi perdido");
    expect(html).toContain("is-paused");
  });

  it("modo econômico vem da preferência salva", () => {
    const state = to(seed({ energy: 2 }), "WARMUP", "DIAGNOSTIC");
    expect(renderMap(state)).not.toContain("is-economy");
    expect(renderMap(state, { "hv:tv:economico": "1" })).toContain("is-economy");
  });

  it("lista textual acessível com as 12 áreas, situação e equipe", () => {
    const html = renderMap(to(seed(FULL), "WARMUP", "DIAGNOSTIC"));
    const list = html.slice(html.indexOf('aria-label="Áreas da Base Horizonte"'));
    expect(list.match(/<li>/g)).toHaveLength(12);
    expect(list).toContain("7 de 7 tripulantes · +2 fora de quadro");
  });

  it("limiares de alerta iguais aos do relatório e do alarme; escudo nunca é “crítico”", () => {
    expect(resourceCritical("oxygen", 25)).toBe(true);
    expect(resourceCritical("oxygen", 26)).toBe(false);
    expect(resourceCritical("contamination", 75)).toBe(true);
    expect(resourceCritical("contamination", 74)).toBe(false);
    expect(resourceCritical("shield", 0)).toBe(false);
  });

  it("hangar: evacuação só como visual derivado do relatório", () => {
    let state = to(seed({ energy: 1, life_support: 1, biohabitat: 1, communications: 1 }), "WARMUP", "DIAGNOSTIC", "!contact", "VOTING");
    for (const sectorId of ["life_support", "energy", "biohabitat"] as SectorId[]) state = run(state, { type: "CAST_VOTE", actor: team(sectorId), decision: "WELCOME", nowMs: clock++ });
    state = run(state, { type: "CAST_VOTE", actor: team("communications"), decision: "DENY", nowMs: clock++ });
    state = run(state, { type: "RESOLVE_VOTE", actor: admin, nowMs: clock++ });
    expect(zoneView(state, "hangar").task).not.toMatch(/evacuação/);
    state = to(state, "STABILIZATION");
    state = run(state, { type: "SUBMIT_RESPONSE", actor: team("energy"), attemptId: "hangar-phi-analysis", missionId: "EVENT:ENERGY-PHI", participantId: "energy-p1", answer: 1, correct: true, attemptNumber: 1, nowMs: clock++ });
    state = run(state, { type: "SUBMIT_RESPONSE", actor: team("energy"), attemptId: "hangar-phi-coupling", missionId: "EVENT:ENERGY-SHIELD", participantId: "energy-p1", answer: 1, correct: true, attemptNumber: 1, nowMs: clock++ });
    const results = to(state, "INTEGRATION", "APPRECIATION", "RESULTS");
    expect(zoneView(results, "hangar").task).toBe("Frota pronta · evacuação desnecessária");
    const critical = run(results, { type: "ADJUST_RESOURCE", actor: admin, resource: "oxygen", delta: -90, reason: "teste", nowMs: clock++ });
    expect(zoneView(critical, "hangar").task).toBe("Preparando evacuação");
    expect(renderMap(critical)).toContain("hangar-outcome--evacuacao");
  });

  it("setor crítico com integridade ≤ 25 e restaurado com diagnóstico concluído", () => {
    const state = to(seed({ energy: 2, life_support: 2 }), "WARMUP", "DIAGNOSTIC");
    const critical = structuredClone(state);
    critical.sectors.energy.integrity = 25;
    expect(zoneView(critical, "energy").status).toBe("critico");
    const restored = run(state, { type: "MARK_DIAGNOSTIC_COMPLETE", actor: admin, sectorId: "life_support", nowMs: clock++ });
    expect(zoneView(restored, "life_support").status).toBe("restaurado");
  });
});
