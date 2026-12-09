import type { AudioChannel } from "./types";

/**
 * Catálogo de todos os sons finais.
 *
 * - Arquivos em public/audio/, gerados por ferramentas/audio/gerar_sons.py.
 * - Receitas "synth" tocadas em Web Audio por synth.ts, sem arquivo.
 * - A fala de Phi vem de phiSpeech.ts e não aparece aqui como cue.
 *
 * Origem e licença de cada arquivo: CREDITOS_ASSETS.md.
 */

export interface AssetOrigin {
  kind: "original" | "cc0";
  title?: string;
  author?: string;
  page?: string;
  license: string;
  notes: string;
}

export interface AssetDef {
  id: AssetId;
  url: string;
  /** Duração nominal. Nos laços, define o ponto de emenda. */
  seconds: number;
  loop: boolean;
  origin: AssetOrigin;
}

const ORIGINAL = (notes: string): AssetOrigin => ({ kind: "original", license: "Original do projeto (síntese própria)", notes });

export const ASSET_IDS = [
  "amb_base",
  "amb_life_support",
  "amb_energy",
  "amb_biohabitat",
  "amb_comms",
  "amb_contamination",
  "radar_loop",
  "shield_hum",
  "storm_wind",
  "precursor_wave",
  "power_down",
  "reboot_partial",
  "quarantine_seal",
  "storm_approach",
  "impact_external",
  "shield_charge",
  "electric_fail",
] as const;
export type AssetId = (typeof ASSET_IDS)[number];

export const ASSETS: Record<AssetId, AssetDef> = {
  amb_base: { id: "amb_base", url: "/audio/amb_base.m4a", seconds: 12, loop: true, origin: ORIGINAL("Zumbido grave de 55 Hz com harmônicos e ar filtrado.") },
  amb_life_support: { id: "amb_life_support", url: "/audio/amb_life_support.m4a", seconds: 8, loop: true, origin: ORIGINAL("Ventilação com respiração mecânica lenta.") },
  amb_energy: { id: "amb_energy", url: "/audio/amb_energy.m4a", seconds: 8, loop: true, origin: ORIGINAL("Zumbido de 62,5 Hz e bolhas do núcleo.") },
  amb_biohabitat: { id: "amb_biohabitat", url: "/audio/amb_biohabitat.m4a", seconds: 8, loop: true, origin: ORIGINAL("Gotejamento e bomba d'água suave.") },
  amb_comms: { id: "amb_comms", url: "/audio/amb_comms.m4a", seconds: 8, loop: true, origin: ORIGINAL("Estática leve e relés.") },
  amb_contamination: { id: "amb_contamination", url: "/audio/amb_contamination.m4a", seconds: 6, loop: true, origin: ORIGINAL("Depurador de ar pulsante e leito grave atento.") },
  radar_loop: { id: "radar_loop", url: "/audio/radar_loop.m4a", seconds: 2, loop: true, origin: ORIGINAL("Ping de 600 Hz a cada 2 s, com cauda.") },
  shield_hum: { id: "shield_hum", url: "/audio/shield_hum.m4a", seconds: 4, loop: true, origin: ORIGINAL("Zumbido estável do Escudo Helios.") },
  storm_wind: {
    id: "storm_wind", url: "/audio/storm_wind.m4a", seconds: 20, loop: true,
    origin: { kind: "cc0", title: "wind1", author: "Luke.RUSTLTD", page: "https://opengameart.org/content/wind1", license: "CC0 1.0", notes: "Trecho de 10 a 33 s, passa-baixas em 750 Hz (vento ouvido através do casco), emenda cruzada de 2,5 s." },
  },
  precursor_wave: { id: "precursor_wave", url: "/audio/precursor_wave.m4a", seconds: 3.2, loop: false, origin: ORIGINAL("Clarão de ruído com queda de agudos, pancada grave e interferência.") },
  power_down: { id: "power_down", url: "/audio/power_down.m4a", seconds: 2.6, loop: false, origin: ORIGINAL("Varredura descendente e quatro baques, uma sala por vez.") },
  reboot_partial: { id: "reboot_partial", url: "/audio/reboot_partial.m4a", seconds: 1.9, loop: false, origin: ORIGINAL("Três subidas curtas e um zumbido estável.") },
  quarantine_seal: { id: "quarantine_seal", url: "/audio/quarantine_seal.m4a", seconds: 2.4, loop: false, origin: ORIGINAL("Sopro pneumático, vedação e trava da eclusa.") },
  storm_approach: {
    id: "storm_approach", url: "/audio/storm_approach.m4a", seconds: 6, loop: false,
    origin: { kind: "cc0", title: "wind1", author: "Luke.RUSTLTD", page: "https://opengameart.org/content/wind1", license: "CC0 1.0", notes: "Trecho de 40 a 46 s com filtro que abre e crescendo, somado a um ronco grave original." },
  },
  impact_external: {
    id: "impact_external", url: "/audio/impact_external.m4a", seconds: 4.6, loop: false,
    origin: { kind: "cc0", title: "Muffled Distant Explosion", author: "NenadSimic", page: "https://opengameart.org/content/muffled-distant-explosion", license: "CC0 1.0", notes: "Mono, passa-baixas em 900 Hz, pico em −4 dBFS, cauda de 0,6 s." },
  },
  shield_charge: {
    id: "shield_charge", url: "/audio/shield_charge.m4a", seconds: 1.72, loop: false,
    origin: { kind: "cc0", title: "Space Ship Shield Sounds (arquivo 4)", author: "bart", page: "https://opengameart.org/content/space-ship-shield-sounds", license: "CC0 1.0", notes: "Mono, normalizado em −6 dBFS, rampas de entrada e saída." },
  },
  electric_fail: {
    id: "electric_fail", url: "/audio/electric_fail.m4a", seconds: 1.19, loop: false,
    origin: { kind: "cc0", title: "Electric Buzz", author: "themightyglider", page: "https://opengameart.org/content/electric-buzz", license: "CC0 1.0", notes: "Mono, faixa de 120 Hz a 7 kHz, pico em −9 dBFS." },
  },
};

export const SYNTH_RECIPES = [
  "answer_correct",
  "answer_wrong",
  "hint",
  "mission_complete",
  "clock_start",
  "radar_online",
  "epsilon_detect",
  "phi_open",
  "phi_translation",
  "phi_close",
  "vote_open",
  "vote_click",
  "vote_close",
  "hipatia_tie",
  "refusal",
  "alarm_short",
  "pause_chime",
  "outcome_full",
  "outcome_critical",
  "outcome_evacuation",
  "outcome_loss",
] as const;
export type SynthRecipe = (typeof SYNTH_RECIPES)[number];

export type CueSource = { type: "synth"; recipe: SynthRecipe } | { type: "file"; asset: AssetId };

export interface CueDef {
  id: string;
  label: string;
  channel: AudioChannel;
  kind: "oneshot" | "loop";
  /** Sons narrativos sempre têm legenda na TV. */
  narrative: boolean;
  caption: string | null;
  source: CueSource;
  /** Ajuste linear de nível dentro do canal. */
  gain: number;
  /** Abaixa a ambiência enquanto toca (6 a 9 dB). */
  duck?: boolean;
  /** Evento da delegação que o som atende. */
  event: string;
}

const synth = (recipe: SynthRecipe): CueSource => ({ type: "synth", recipe });
const file = (asset: AssetId): CueSource => ({ type: "file", asset });

const ONESHOTS = {
  precursor_wave: { label: "Onda precursora", channel: "effects", narrative: true, caption: "[Onda precursora atinge a base]", source: file("precursor_wave"), gain: 0.9, duck: true, event: "Onda precursora" },
  power_down: { label: "Queda de energia em cascata", channel: "effects", narrative: true, caption: "[Queda de energia em cascata]", source: file("power_down"), gain: 0.85, duck: true, event: "Queda de energia" },
  electric_fail: { label: "Falha elétrica", channel: "effects", narrative: true, caption: "[Falha elétrica nos painéis]", source: file("electric_fail"), gain: 0.7, event: "Queda de energia" },
  reboot_partial: { label: "Reinicialização parcial", channel: "effects", narrative: true, caption: "[Reinicialização parcial dos sistemas]", source: file("reboot_partial"), gain: 0.75, event: "Queda de energia" },
  clock_start: { label: "Início do cronômetro", channel: "effects", narrative: true, caption: "[Cronômetro da missão iniciado]", source: synth("clock_start"), gain: 1, event: "Início do cronômetro" },
  answer_correct: { label: "Acerto", channel: "effects", narrative: true, caption: "[Resposta validada]", source: synth("answer_correct"), gain: 1, event: "Acerto" },
  answer_wrong: { label: "Erro", channel: "effects", narrative: true, caption: "[Resposta a recalcular]", source: synth("answer_wrong"), gain: 1, event: "Erro" },
  hint: { label: "Pista", channel: "effects", narrative: true, caption: "[Pista disponível]", source: synth("hint"), gain: 1, event: "Pista" },
  mission_complete: { label: "Missão concluída", channel: "effects", narrative: true, caption: "[Missão concluída]", source: synth("mission_complete"), gain: 1, event: "Conclusão" },
  radar_online: { label: "Radar restaurado", channel: "effects", narrative: true, caption: "[Radar restaurado]", source: synth("radar_online"), gain: 1, event: "Radar" },
  epsilon_detect: { label: "Detecção da Épsilon-21", channel: "alarms", narrative: true, caption: "[Radar detecta a nave Épsilon-21]", source: synth("epsilon_detect"), gain: 1, duck: true, event: "Detecção da Épsilon-21" },
  phi_open: { label: "Abertura da transmissão de Phi", channel: "phi", narrative: true, caption: "[Phi transmite]", source: synth("phi_open"), gain: 1, duck: true, event: "Contato de Phi" },
  phi_translation: { label: "Tradução estabelecida", channel: "phi", narrative: true, caption: "[Tradução parcial estabelecida]", source: synth("phi_translation"), gain: 1, duck: true, event: "Tradução" },
  phi_close: { label: "Fechamento da transmissão de Phi", channel: "phi", narrative: true, caption: "[Transmissão encerrada]", source: synth("phi_close"), gain: 1, event: "Transmissão" },
  vote_open: { label: "Votação aberta", channel: "effects", narrative: true, caption: "[Votação aberta]", source: synth("vote_open"), gain: 1, event: "Votação" },
  vote_click: { label: "Voto registrado", channel: "effects", narrative: true, caption: "[Voto registrado]", source: synth("vote_click"), gain: 1, event: "Votação" },
  vote_close: { label: "Votação encerrada", channel: "effects", narrative: true, caption: "[Votação encerrada]", source: synth("vote_close"), gain: 1, event: "Votação" },
  hipatia_tie: { label: "Empate e Protocolo Hipátia", channel: "effects", narrative: true, caption: "[Empate · Protocolo Hipátia]", source: synth("hipatia_tie"), gain: 1, event: "Empate e Hipátia" },
  quarantine_seal: { label: "Quarentena", channel: "effects", narrative: true, caption: "[Phi entra na quarentena · eclusa vedada]", source: file("quarantine_seal"), gain: 0.85, event: "Quarentena" },
  alarm_short: { label: "Alarme curto", channel: "alarms", narrative: true, caption: "[Alarme]", source: synth("alarm_short"), gain: 1, duck: true, event: "Contaminação e danos" },
  refusal: { label: "Recusa", channel: "effects", narrative: true, caption: "[Entrada negada · Phi se afasta]", source: synth("refusal"), gain: 1, event: "Recusa" },
  impact_external: { label: "Impacto externo", channel: "effects", narrative: true, caption: "[Impacto externo]", source: file("impact_external"), gain: 0.9, duck: true, event: "Impacto externo" },
  shield_charge: { label: "Escudo Helios carregando", channel: "effects", narrative: true, caption: "[Escudo Helios carregando]", source: file("shield_charge"), gain: 0.8, event: "Escudo Helios" },
  storm_approach: { label: "Tempestade se aproxima", channel: "effects", narrative: true, caption: "[A frente principal da tempestade se aproxima]", source: file("storm_approach"), gain: 0.9, duck: true, event: "Tempestade" },
  pause_chime: { label: "Aviso de pausa pedagógica", channel: "effects", narrative: true, caption: "[Pausa pedagógica]", source: synth("pause_chime"), gain: 1, event: "Pausa Pedagógica" },
  outcome_full: { label: "Desfecho: sobrevivência plena", channel: "effects", narrative: true, caption: "[Desfecho: sobrevivência plena]", source: synth("outcome_full"), gain: 1, event: "Desfechos" },
  outcome_critical: { label: "Desfecho: sobrevivência crítica", channel: "effects", narrative: true, caption: "[Desfecho: sobrevivência crítica]", source: synth("outcome_critical"), gain: 1, event: "Desfechos" },
  outcome_evacuation: { label: "Desfecho: evacuação", channel: "effects", narrative: true, caption: "[Desfecho: evacuação]", source: synth("outcome_evacuation"), gain: 1, event: "Desfechos" },
  outcome_loss: { label: "Desfecho: perda da base", channel: "effects", narrative: true, caption: "[Desfecho: perda da base]", source: synth("outcome_loss"), gain: 1, event: "Desfechos" },
} as const satisfies Record<string, Omit<CueDef, "id" | "kind">>;

const LOOPS = {
  loop_base: { label: "Base estável", channel: "ambience", narrative: false, caption: null, source: file("amb_base"), gain: 1, event: "Base estável" },
  loop_life_support: { label: "Ambiente: Suporte à Vida", channel: "ambience", narrative: false, caption: null, source: file("amb_life_support"), gain: 0.9, event: "Ambiente dos setores" },
  loop_energy: { label: "Ambiente: Energia", channel: "ambience", narrative: false, caption: null, source: file("amb_energy"), gain: 0.9, event: "Ambiente dos setores" },
  loop_biohabitat: { label: "Ambiente: Biohabitat", channel: "ambience", narrative: false, caption: null, source: file("amb_biohabitat"), gain: 1.3, event: "Ambiente dos setores" },
  loop_comms: { label: "Ambiente: Comunicação e Navegação", channel: "ambience", narrative: false, caption: null, source: file("amb_comms"), gain: 1.6, event: "Ambiente dos setores" },
  loop_storm: { label: "Vento da tempestade", channel: "ambience", narrative: false, caption: null, source: file("storm_wind"), gain: 1, event: "Tempestade" },
  loop_contamination: { label: "Contaminação na quarentena", channel: "ambience", narrative: false, caption: null, source: file("amb_contamination"), gain: 0.9, event: "Contaminação" },
  loop_radar: { label: "Varredura do radar", channel: "effects", narrative: false, caption: null, source: file("radar_loop"), gain: 0.35, event: "Radar" },
  loop_shield: { label: "Escudo Helios ativo", channel: "ambience", narrative: false, caption: null, source: file("shield_hum"), gain: 0.9, event: "Escudo Helios" },
} as const satisfies Record<string, Omit<CueDef, "id" | "kind">>;

export type OneshotId = keyof typeof ONESHOTS;
export type LoopId = keyof typeof LOOPS;
export type CueId = OneshotId | LoopId;

export const CUES: Record<CueId, CueDef> = Object.fromEntries([
  ...Object.entries(ONESHOTS).map(([id, def]) => [id, { ...def, id, kind: "oneshot" } as CueDef]),
  ...Object.entries(LOOPS).map(([id, def]) => [id, { ...def, id, kind: "loop" } as CueDef]),
]) as Record<CueId, CueDef>;

export const ONESHOT_IDS = Object.keys(ONESHOTS) as OneshotId[];
export const LOOP_IDS = Object.keys(LOOPS) as LoopId[];

/** Som de teste de cada canal no painel administrativo. */
export const CHANNEL_TEST_CUE: Record<AudioChannel, CueId> = {
  ambience: "loop_base",
  effects: "answer_correct",
  alarms: "alarm_short",
  phi: "phi_open",
};

/**
 * Ganho de cada canal, calibrado no Chrome com a mixagem padrão (mestre 80%):
 * ambiência perto de −35 dBFS RMS, efeitos com picos perto de −12 dBFS,
 * alarmes perto de −10 dBFS e a fala de Phi com picos perto de −15 dBFS.
 * Um limitador no mestre impede saturação com todos os controles no máximo.
 */
export const CHANNEL_TRIM: Record<AudioChannel, number> = {
  ambience: 1,
  effects: 2,
  alarms: 2.4,
  phi: 1,
};

/** Quanto a ambiência abaixa quando Phi fala ou um alarme toca (cerca de −8 dB). */
export const DUCK_LEVEL = 0.4;

export function assetsUsedBy(ids: readonly CueId[] = [...ONESHOT_IDS, ...LOOP_IDS]): AssetId[] {
  const used = new Set<AssetId>();
  ids.forEach((id) => {
    const source = CUES[id].source;
    if (source.type === "file") used.add(source.asset);
  });
  return [...used];
}
