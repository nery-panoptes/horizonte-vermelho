import { OPENING_BEATS, OPENING_VISUAL, openingScene } from "../app/opening";
import { openingElapsedMs, openingRun, SECTOR_IDS, type SectorId, type SessionState } from "../domain";
import type { LoopId } from "./cues";
import type { CueEvent } from "./director";
import type { KeyValueStorage } from "./preferences";

/**
 * Sons da abertura, presos ao instante da abertura (relógio da sessão) e não ao relógio da TV.
 *
 * - Cada batida tem chave `sessão:abertura:execução:batida`; reiniciar a abertura cria outra
 *   execução e as batidas voltam a valer, uma única vez.
 * - O que já passou quando a TV abriu (recarga, reconexão) entra como visto e não toca.
 * - Na pausa o instante congela, então nenhuma batida nova sai; ao retomar, a cena continua
 *   do ponto preservado e os sons interrompidos pela pausa não se repetem.
 * - Uma batida perdida há mais de `lateMs` (aba em segundo plano) é marcada como vista em
 *   silêncio, para não disparar uma rajada de sons ao voltar.
 */
export class OpeningCueTracker {
  private readonly seen = new Set<string>();
  private readonly storage: KeyValueStorage | null;
  private readonly storageKey: string;
  private readonly lateMs: number;

  constructor(initial: SessionState, options: { nowMs: number; storage?: KeyValueStorage | null; lateMs?: number }) {
    this.storage = options.storage ?? null;
    this.storageKey = `hv:audio:abertura:${initial.id}`;
    this.lateMs = options.lateMs ?? 3_000;
    this.restore();
    const run = openingRun(initial);
    const elapsed = openingElapsedMs(initial, options.nowMs);
    if (run && elapsed !== null) OPENING_BEATS.forEach((beat) => { if (beat.atMs <= elapsed) this.seen.add(beatKey(initial.id, run.runId, beat.id)); });
    this.persist();
  }

  private restore(): void {
    if (!this.storage) return;
    try {
      const stored = JSON.parse(this.storage.getItem(this.storageKey) || "[]");
      if (Array.isArray(stored)) stored.forEach((key) => typeof key === "string" && this.seen.add(key));
    } catch {
      // Lista corrompida: a linha de base basta.
    }
  }

  private persist(): void {
    if (!this.storage) return;
    try {
      this.storage.setItem(this.storageKey, JSON.stringify([...this.seen].slice(-120)));
    } catch {
      // Sem armazenamento: vale enquanto a TV estiver aberta.
    }
  }

  /** Batidas novas até o instante atual da abertura. */
  track(state: SessionState, nowMs: number): CueEvent[] {
    const run = openingRun(state);
    const elapsed = openingElapsedMs(state, nowMs);
    if (!run || elapsed === null || state.clock.status === "paused") return [];
    const out: CueEvent[] = [];
    let changed = false;
    let directedDelayMs = 0;
    const directedScene = state.openingTimelineMs !== null && state.openingTimelineMs !== undefined ? openingScene(elapsed) : null;
    for (const beat of OPENING_BEATS) {
      if (beat.atMs > elapsed) continue;
      const key = beatKey(state.id, run.runId, beat.id);
      if (this.seen.has(key)) continue;
      this.seen.add(key);
      changed = true;
      if (directedScene) {
        // Um salto deliberado não deve despejar sons de cenas anteriores. Dentro da cena atual,
        // suas batidas são encadeadas com respiro curto para preservar o efeito dramático.
        if (beat.atMs < directedScene.startMs || beat.atMs >= directedScene.endMs) continue;
        out.push({ key, cueId: beat.cueId, caption: beat.caption, delayMs: directedDelayMs, eventType: "OPENING_BEAT", atMs: nowMs });
        directedDelayMs += 900;
        continue;
      }
      if (elapsed - beat.atMs > this.lateMs) continue;
      out.push({ key, cueId: beat.cueId, caption: beat.caption, delayMs: 0, eventType: "OPENING_BEAT", atMs: nowMs });
    }
    if (changed) this.persist();
    return out;
  }
}

function beatKey(sessionId: string, runId: string, beatId: string): string {
  return `${sessionId}:abertura:${runId}:${beatId}`;
}

const SECTOR_LOOPS: Record<SectorId, LoopId> = {
  life_support: "loop_life_support",
  energy: "loop_energy",
  biohabitat: "loop_biohabitat",
  communications: "loop_comms",
};

/**
 * Ambiência da abertura: base calma antes do impacto; só o vento enquanto a energia está fora;
 * depois do religamento parcial, a ambiência de emergência dos setores ocupados.
 */
export function openingLoops(state: SessionState, elapsedMs: number, focus: SectorId | null): Partial<Record<LoopId, number>> {
  if (elapsedMs < OPENING_VISUAL.impact) return { loop_base: 1 };
  if (elapsedMs < OPENING_VISUAL.reboot) return { loop_storm: 0.25 };
  const loops: Partial<Record<LoopId, number>> = { loop_base: 0.55, loop_storm: 0.25 };
  for (const sectorId of SECTOR_IDS) {
    const occupied = state.sectors[sectorId].participantIds.some((id) => state.participants[id]?.active);
    if (!occupied && focus !== sectorId) continue;
    loops[SECTOR_LOOPS[sectorId]] = focus === null ? 0.3 : focus === sectorId ? 0.85 : 0.15;
  }
  return loops;
}

/** Faixa de ambiência da abertura (muda só três vezes; evita reavaliar a cada quadro). */
export function openingLoopBand(elapsedMs: number | null): "fora" | "calma" | "apagao" | "emergencia" {
  if (elapsedMs === null) return "fora";
  if (elapsedMs < OPENING_VISUAL.impact) return "calma";
  if (elapsedMs < OPENING_VISUAL.reboot) return "apagao";
  return "emergencia";
}
