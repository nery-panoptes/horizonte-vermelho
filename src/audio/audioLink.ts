import { sanitizeMix, DEFAULT_MIX } from "./preferences";
import { AUDIO_CHANNELS, type AudioChannel, type AudioMix, type EngineStatus } from "./types";

/**
 * Canal entre o painel do administrador e a TV, separado do estado do jogo.
 *
 * - O administrador manda mixagem, teste de canal e parada geral. A TV aplica e guarda a
 *   mixagem no próprio aparelho, porque é ela que toca.
 * - A TV responde com o estado do áudio (bloqueado, ativo, suspenso) a cada mudança e a cada 3 s.
 * - Cada comando tem id próprio; a TV ignora repetições.
 *
 * Nesta versão o transporte é BroadcastChannel, igual à sincronização local do protótipo:
 * funciona entre abas do mesmo navegador. A interface `AudioTransport` permite trocar por um
 * transporte remoto quando a sincronização entre aparelhos for autorizada.
 */

export type AdminAudioCommand =
  | { kind: "command"; id: string; type: "set-mix"; mix: AudioMix }
  | { kind: "command"; id: string; type: "test"; channel: AudioChannel }
  | { kind: "command"; id: string; type: "stop-all" }
  | { kind: "command"; id: string; type: "release" }
  | { kind: "command"; id: string; type: "request-status" };

export interface DisplayAudioStatus {
  kind: "status";
  status: EngineStatus;
  /** A TV escolheu continuar sem áudio. */
  silentByChoice: boolean;
  mix: AudioMix;
  paused: boolean;
  halted: boolean;
  finished: boolean;
  missingAssets: number;
  sentAtMs: number;
}

export type AudioLinkMessage = AdminAudioCommand | DisplayAudioStatus;

export interface AudioTransport {
  send(message: AudioLinkMessage): void;
  subscribe(handler: (message: AudioLinkMessage) => void): () => void;
  close(): void;
}

export const STATUS_HEARTBEAT_MS = 3_000;
export const STATUS_STALE_MS = 8_000;

interface ChannelLike {
  postMessage(message: unknown): void;
  close(): void;
  onmessage: ((event: MessageEvent) => void) | null;
}

export function createBroadcastTransport(sessionId: string, factory?: (name: string) => ChannelLike): AudioTransport {
  const make = factory ?? ((name: string) => new BroadcastChannel(name) as unknown as ChannelLike);
  let channel: ChannelLike | null = null;
  try {
    channel = make(`hv:audio:${sessionId}`);
  } catch {
    channel = null;
  }
  const handlers = new Set<(message: AudioLinkMessage) => void>();
  if (channel) {
    channel.onmessage = (event: MessageEvent) => {
      const message = parseMessage(event.data);
      if (message) handlers.forEach((handler) => handler(message));
    };
  }
  return {
    send: (message) => channel?.postMessage(message),
    subscribe: (handler) => {
      handlers.add(handler);
      return () => handlers.delete(handler);
    },
    close: () => {
      handlers.clear();
      channel?.close();
      channel = null;
    },
  };
}

/** Valida mensagens recebidas; qualquer coisa estranha é descartada. */
export function parseMessage(raw: unknown): AudioLinkMessage | null {
  if (!raw || typeof raw !== "object") return null;
  const data = raw as Record<string, unknown>;
  if (data.kind === "status") {
    return {
      kind: "status",
      status: (["locked", "loading", "running", "suspended", "unsupported"] as EngineStatus[]).includes(data.status as EngineStatus) ? (data.status as EngineStatus) : "locked",
      silentByChoice: data.silentByChoice === true,
      mix: sanitizeMix(data.mix, DEFAULT_MIX),
      paused: data.paused === true,
      halted: data.halted === true,
      finished: data.finished === true,
      missingAssets: typeof data.missingAssets === "number" ? data.missingAssets : 0,
      sentAtMs: typeof data.sentAtMs === "number" ? data.sentAtMs : 0,
    };
  }
  if (data.kind !== "command" || typeof data.id !== "string") return null;
  switch (data.type) {
    case "set-mix":
      return { kind: "command", id: data.id, type: "set-mix", mix: sanitizeMix(data.mix, DEFAULT_MIX) };
    case "test":
      return AUDIO_CHANNELS.includes(data.channel as AudioChannel) ? { kind: "command", id: data.id, type: "test", channel: data.channel as AudioChannel } : null;
    case "stop-all":
    case "release":
    case "request-status":
      return { kind: "command", id: data.id, type: data.type };
    default:
      return null;
  }
}

/** Aceita cada id de comando uma única vez. */
export class CommandDeduper {
  private readonly seen = new Set<string>();

  accept(id: string): boolean {
    if (this.seen.has(id)) return false;
    this.seen.add(id);
    if (this.seen.size > 500) this.seen.delete(this.seen.values().next().value as string);
    return true;
  }
}

let counter = 0;
export function commandId(prefix = "cmd"): string {
  counter += 1;
  const random = typeof crypto !== "undefined" && "randomUUID" in crypto ? crypto.randomUUID() : `${Date.now()}-${Math.random()}`;
  return `${prefix}-${counter}-${random}`;
}
