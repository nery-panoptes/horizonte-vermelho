import { AUDIO_CHANNELS, type AudioMix, type AudioRole, type PhiMode } from "./types";

/** Armazenamento mínimo, para os testes injetarem um objeto em memória. */
export interface KeyValueStorage {
  getItem(key: string): string | null;
  setItem(key: string, value: string): void;
}

export const DEFAULT_MIX: AudioMix = {
  master: 0.8,
  ambience: 0.7,
  effects: 0.8,
  alarms: 0.75,
  phi: 0.85,
  muted: false,
  phiMode: "normal",
};

/** O celular do líder começa mudo. Só toca se a pessoa ativar o som do terminal. */
export function defaultMixFor(role: AudioRole): AudioMix {
  return role === "team" ? { ...DEFAULT_MIX, muted: true } : { ...DEFAULT_MIX };
}

export function mixStorageKey(role: AudioRole): string {
  return `hv:audio:mix:${role}`;
}

function level(value: unknown, fallback: number): number {
  return typeof value === "number" && Number.isFinite(value) ? Math.max(0, Math.min(1, value)) : fallback;
}

const PHI_MODES: PhiMode[] = ["normal", "reduced", "off"];

/** Aceita só valores válidos; qualquer campo corrompido volta ao padrão. */
export function sanitizeMix(raw: unknown, fallback: AudioMix): AudioMix {
  if (!raw || typeof raw !== "object") return { ...fallback };
  const source = raw as Record<string, unknown>;
  const mix: AudioMix = { ...fallback };
  mix.master = level(source.master, fallback.master);
  for (const channel of AUDIO_CHANNELS) mix[channel] = level(source[channel], fallback[channel]);
  mix.muted = typeof source.muted === "boolean" ? source.muted : fallback.muted;
  mix.phiMode = PHI_MODES.includes(source.phiMode as PhiMode) ? (source.phiMode as PhiMode) : fallback.phiMode;
  return mix;
}

export function loadMix(storage: KeyValueStorage | null, role: AudioRole): AudioMix {
  const fallback = defaultMixFor(role);
  if (!storage) return fallback;
  try {
    const stored = storage.getItem(mixStorageKey(role));
    return stored ? sanitizeMix(JSON.parse(stored), fallback) : fallback;
  } catch {
    return fallback;
  }
}

export function saveMix(storage: KeyValueStorage | null, role: AudioRole, mix: AudioMix): void {
  if (!storage) return;
  try {
    storage.setItem(mixStorageKey(role), JSON.stringify(sanitizeMix(mix, defaultMixFor(role))));
  } catch {
    // Sem espaço ou modo privado: a mixagem vale só nesta sessão.
  }
}

/** localStorage quando existe; null em node ou quando o navegador bloqueia o acesso. */
export function browserStorage(): KeyValueStorage | null {
  try {
    return typeof localStorage === "undefined" ? null : localStorage;
  } catch {
    return null;
  }
}

/** Curva perceptiva: o controle em 50% soa perto da metade do volume. */
export function sliderToGain(value: number): number {
  const safe = Math.max(0, Math.min(1, value));
  return safe * safe;
}
