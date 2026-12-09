/** Canais de mixagem. O volume mestre fica acima de todos. */
export const AUDIO_CHANNELS = ["ambience", "effects", "alarms", "phi"] as const;
export type AudioChannel = (typeof AUDIO_CHANNELS)[number];

export const CHANNEL_LABELS: Record<AudioChannel, string> = {
  ambience: "Ambiência",
  effects: "Efeitos",
  alarms: "Alarmes",
  phi: "Phi",
};

/** normal: bipes sincronizados. reduced: só um motivo curto por mensagem. off: só texto. */
export type PhiMode = "normal" | "reduced" | "off";

export interface AudioMix {
  master: number;
  ambience: number;
  effects: number;
  alarms: number;
  phi: number;
  muted: boolean;
  phiMode: PhiMode;
}

/** Onde o motor toca. A TV é a fonte principal; o celular começa mudo. */
export type AudioRole = "display" | "team" | "lab";

/**
 * - locked: ainda sem o gesto que libera o áudio.
 * - loading: contexto criado, arquivos sendo decodificados.
 * - running: tocando normalmente.
 * - suspended: o navegador suspendeu o contexto (aba oculta, política de autoplay).
 * - unsupported: o navegador não tem Web Audio. O jogo segue sem som.
 */
export type EngineStatus = "locked" | "loading" | "running" | "suspended" | "unsupported";

export interface EngineSnapshot {
  status: EngineStatus;
  paused: boolean;
  halted: boolean;
  finished: boolean;
  loadedAssets: number;
  missingAssets: string[];
  activeLoops: string[];
  activeSounds: number;
  speaking: boolean;
}
