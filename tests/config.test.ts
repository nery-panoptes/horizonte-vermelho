import { describe, expect, it } from "vitest";
import { PHASE_DURATIONS_MS, WORKSHOP_TIMELINE_MINUTES, WORKSHOP_TOTAL_MINUTES } from "../src/app/config";

describe("cronograma da oficina", () => {
  it("preserva os 105 minutos acordados", () => {
    expect(WORKSHOP_TOTAL_MINUTES).toBe(105);
  });

  it("mantém a orientação de duração, mas deixa o credenciamento sem cronômetro", () => {
    expect(WORKSHOP_TIMELINE_MINUTES.SETUP).toBe(18);
    expect(WORKSHOP_TIMELINE_MINUTES.WARMUP).toBe(12);
    expect(WORKSHOP_TIMELINE_MINUTES.STABILIZATION).toBe(18);
    expect(WORKSHOP_TIMELINE_MINUTES.INTEGRATION).toBe(20);
    expect(WORKSHOP_TIMELINE_MINUTES.APPRECIATION).toBe(6);
    expect(WORKSHOP_TIMELINE_MINUTES.RESULTS).toBe(12);
    expect(PHASE_DURATIONS_MS.WARMUP).toBe(0);
    expect(PHASE_DURATIONS_MS.FORMALIZATION).toBeUndefined();
  });
});
