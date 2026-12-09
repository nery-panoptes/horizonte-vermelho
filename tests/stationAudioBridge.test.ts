import { afterEach, describe, expect, it, vi } from "vitest";
import { executeStationAudio, registerStationAudioHandler } from "../src/audio/stationAudioBridge";
import { DEFAULT_MIX } from "../src/audio/preferences";
import type { DisplayAudioStatus } from "../src/audio/audioLink";

const status: DisplayAudioStatus = {
  kind: "status",
  status: "running",
  silentByChoice: false,
  mix: DEFAULT_MIX,
  paused: false,
  halted: false,
  finished: false,
  missingAssets: 0,
  sentAtMs: 1,
};

let unregister: (() => void) | null = null;
afterEach(() => {
  unregister?.();
  unregister = null;
  vi.useRealTimers();
});

describe("ponte do áudio da Estação", () => {
  it("executa no motor montado e devolve seu estado", async () => {
    const handler = vi.fn().mockResolvedValue(status);
    unregister = registerStationAudioHandler(handler);
    await expect(executeStationAudio({ type: "request-status", id: "audio-1" }, 50)).resolves.toBe(status);
    expect(handler).toHaveBeenCalledOnce();
  });

  it("espera o motor da TV montar sem perder o comando", async () => {
    const pending = executeStationAudio({ type: "stop-all", id: "audio-2" }, 100);
    const handler = vi.fn().mockResolvedValue({ ...status, halted: true });
    await new Promise((resolve) => setTimeout(resolve, 5));
    unregister = registerStationAudioHandler(handler);
    await expect(pending).resolves.toMatchObject({ halted: true });
    expect(handler).toHaveBeenCalledWith({ type: "stop-all", id: "audio-2" });
  });

  it("falha de forma legível quando a TV não liberou o áudio", async () => {
    await expect(executeStationAudio({ type: "release", id: "audio-3" }, 5)).rejects.toThrow("motor de áudio da Estação");
  });

  it("desmontar um motor antigo não remove um motor mais novo", async () => {
    const old = registerStationAudioHandler(() => ({ ...status, sentAtMs: 1 }));
    const latest = vi.fn().mockResolvedValue({ ...status, sentAtMs: 2 });
    unregister = registerStationAudioHandler(latest);
    old();
    await expect(executeStationAudio({ type: "request-status", id: "audio-4" }, 20)).resolves.toMatchObject({ sentAtMs: 2 });
  });
});
