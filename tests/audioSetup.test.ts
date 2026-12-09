import { existsSync, readFileSync, statSync } from "node:fs";
import { resolve } from "node:path";
import { describe, expect, it } from "vitest";
import { commandId, CommandDeduper, createBroadcastTransport, parseMessage, type AudioLinkMessage } from "../src/audio/audioLink";
import { ASSETS, ASSET_IDS, CHANNEL_TEST_CUE, CUES, LOOP_IDS, ONESHOT_IDS, SYNTH_RECIPES, assetsUsedBy } from "../src/audio/cues";
import { DEFAULT_MIX, defaultMixFor, loadMix, mixStorageKey, saveMix, sanitizeMix, sliderToGain } from "../src/audio/preferences";
import { AUDIO_CHANNELS } from "../src/audio/types";
import { MemoryStorage } from "./helpers/fakeAudio";

const root = resolve(__dirname, "..");

describe("preferências de volume", () => {
  it("o celular começa mudo; a TV e a rota de audição não", () => {
    expect(defaultMixFor("team").muted).toBe(true);
    expect(loadMix(new MemoryStorage(), "team").muted).toBe(true);
    expect(loadMix(null, "team").muted).toBe(true);
    expect(defaultMixFor("display").muted).toBe(false);
  });

  it("os volumes persistem no aparelho, por papel", () => {
    const storage = new MemoryStorage();
    const mix = { ...DEFAULT_MIX, master: 0.5, ambience: 0.2, phi: 0, phiMode: "reduced" as const };
    saveMix(storage, "display", mix);
    expect(loadMix(storage, "display")).toEqual(mix);
    expect(loadMix(storage, "team").master).toBe(DEFAULT_MIX.master);
    expect(storage.getItem(mixStorageKey("display"))).toContain("\"master\":0.5");
  });

  it("valores corrompidos voltam ao padrão sem quebrar", () => {
    const storage = new MemoryStorage();
    storage.setItem(mixStorageKey("display"), "{not json");
    expect(loadMix(storage, "display")).toEqual(DEFAULT_MIX);
    expect(sanitizeMix({ master: 7, effects: -2, alarms: "x", muted: "sim", phiMode: "alto" }, DEFAULT_MIX)).toEqual({ ...DEFAULT_MIX, master: 1, effects: 0 });
  });

  it("armazenamento que falha não derruba a oficina", () => {
    const broken = { getItem: () => { throw new Error("blocked"); }, setItem: () => { throw new Error("quota"); } };
    expect(loadMix(broken, "display")).toEqual(DEFAULT_MIX);
    expect(() => saveMix(broken, "display", DEFAULT_MIX)).not.toThrow();
  });

  it("curva perceptiva do controle", () => {
    expect(sliderToGain(0)).toBe(0);
    expect(sliderToGain(1)).toBe(1);
    expect(sliderToGain(0.5)).toBeCloseTo(0.25);
    expect(sliderToGain(3)).toBe(1);
  });
});

describe("canal administrador ↔ TV", () => {
  function pair() {
    const listeners: Array<{ onmessage: ((event: MessageEvent) => void) | null }> = [];
    const factory = () => {
      const channel = {
        onmessage: null as ((event: MessageEvent) => void) | null,
        postMessage(message: unknown) {
          listeners.filter((other) => other !== channel).forEach((other) => other.onmessage?.({ data: structuredClone(message) } as MessageEvent));
        },
        close() { listeners.splice(listeners.indexOf(channel), 1); },
      };
      listeners.push(channel);
      return channel;
    };
    return { admin: createBroadcastTransport("s1", factory), tv: createBroadcastTransport("s1", factory) };
  }

  it("comandos chegam à TV e o status volta ao administrador", () => {
    const { admin, tv } = pair();
    const atTv: AudioLinkMessage[] = [];
    const atAdmin: AudioLinkMessage[] = [];
    tv.subscribe((message) => atTv.push(message));
    admin.subscribe((message) => atAdmin.push(message));
    admin.send({ kind: "command", id: "c1", type: "stop-all" });
    tv.send({ kind: "status", status: "running", silentByChoice: false, mix: DEFAULT_MIX, paused: false, halted: true, finished: false, missingAssets: 0, sentAtMs: 1 });
    expect(atTv).toEqual([{ kind: "command", id: "c1", type: "stop-all" }]);
    expect(atAdmin[0]).toMatchObject({ kind: "status", halted: true });
  });

  it("cada comando é aplicado uma única vez", () => {
    const deduper = new CommandDeduper();
    expect(deduper.accept("c1")).toBe(true);
    expect(deduper.accept("c1")).toBe(false);
    expect(commandId()).not.toBe(commandId());
  });

  it("mensagens inválidas são descartadas", () => {
    expect(parseMessage(null)).toBeNull();
    expect(parseMessage({ kind: "command", type: "stop-all" })).toBeNull();
    expect(parseMessage({ kind: "command", id: "x", type: "test", channel: "sirene" })).toBeNull();
    expect(parseMessage({ kind: "command", id: "x", type: "apagar-tudo" })).toBeNull();
    expect(parseMessage({ kind: "command", id: "x", type: "set-mix", mix: { master: 9 } })).toMatchObject({ mix: { master: 1 } });
    expect(parseMessage({ kind: "status", status: "hackeado" })).toMatchObject({ status: "locked" });
  });

  it("sem BroadcastChannel o painel não quebra", () => {
    const transport = createBroadcastTransport("s1", () => { throw new Error("unsupported"); });
    expect(() => transport.send({ kind: "command", id: "x", type: "request-status" })).not.toThrow();
    transport.close();
  });
});

describe("catálogo e arquivos finais", () => {
  it("cada arquivo do catálogo existe em public/audio e está no cache offline", () => {
    const sw = readFileSync(resolve(root, "public/sw.js"), "utf8");
    for (const id of ASSET_IDS) {
      const path = resolve(root, "public", ASSETS[id].url.slice(1));
      expect(existsSync(path), path).toBe(true);
      expect(sw).toContain(`"${ASSETS[id].url}"`);
    }
    expect(sw).toContain("horizonte-vermelho-shell-v2");
  });

  it("todo arquivo é usado por algum cue e todo cue de arquivo aponta para um arquivo", () => {
    expect(assetsUsedBy().sort()).toEqual([...ASSET_IDS].sort());
  });

  it("o tamanho total dos sons fica abaixo de 1,5 MB", () => {
    const total = ASSET_IDS.reduce((sum, id) => sum + statSync(resolve(root, "public", ASSETS[id].url.slice(1))).size, 0);
    expect(total).toBeLessThan(1.5 * 1024 * 1024);
  });

  it("só síntese original e CC0: nada de chuva, sirene, CC BY-SA ou GPL", () => {
    for (const id of ASSET_IDS) {
      const origin = ASSETS[id].origin;
      expect(["original", "cc0"]).toContain(origin.kind);
      if (origin.kind === "cc0") {
        expect(origin.license).toBe("CC0 1.0");
        expect(origin.page).toMatch(/^https:\/\/opengameart\.org\/content\//);
        expect(origin.author).toBeTruthy();
      }
      const text = JSON.stringify(origin).toLowerCase();
      for (const forbidden of ["rain", "chuva", "siren", "sirene", "by-sa", "gpl", "klaxon", "chatter", "zelda"]) expect(text).not.toContain(forbidden);
    }
  });

  it("os créditos listam cada arquivo CC0", () => {
    const credits = readFileSync(resolve(root, "CREDITOS_ASSETS.md"), "utf8");
    for (const id of ASSET_IDS) {
      expect(credits).toContain(`${id}.m4a`);
      const origin = ASSETS[id].origin;
      if (origin.kind === "cc0") {
        expect(credits).toContain(origin.author!);
        expect(credits).toContain(origin.page!);
      }
    }
  });

  it("canais completos e um teste por canal", () => {
    for (const channel of AUDIO_CHANNELS) expect(CUES[CHANNEL_TEST_CUE[channel]]).toBeDefined();
    expect(LOOP_IDS.length + ONESHOT_IDS.length).toBe(Object.keys(CUES).length);
    const used = new Set(Object.values(CUES).flatMap((cue) => cue.source.type === "synth" ? [cue.source.recipe] : []));
    expect([...used].sort()).toEqual([...SYNTH_RECIPES].sort());
  });

  it("os eventos mínimos da delegação têm som", () => {
    const required = [
      "precursor_wave", "power_down", "clock_start",
      "loop_base", "loop_life_support", "loop_energy", "loop_biohabitat", "loop_comms",
      "answer_correct", "answer_wrong", "hint", "mission_complete",
      "loop_radar", "radar_online", "epsilon_detect",
      "phi_open", "phi_translation", "phi_close",
      "vote_open", "vote_click", "vote_close", "hipatia_tie",
      "quarantine_seal", "loop_contamination", "alarm_short",
      "refusal", "impact_external",
      "shield_charge", "loop_shield",
      "storm_approach", "loop_storm",
      "outcome_full", "outcome_critical", "outcome_evacuation", "outcome_loss",
      "pause_chime",
    ];
    for (const id of required) expect(CUES[id as keyof typeof CUES], id).toBeDefined();
  });
});
