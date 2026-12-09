import type { SynthRecipe } from "./cues";

/**
 * Receitas originais em Web Audio. Nenhum sample.
 *
 * - Interface: tons consonantes curtos (acerto sobe, erro desce suave, pista é um sino).
 * - Votação e Phi usam intervalos próprios, longe dos tons Quindar (2525 Hz).
 * - Alarme: dois tons entre 400 e 900 Hz, no máximo três repetições.
 * - Pausa: duas notas descendentes em seno, cerca de 600 ms, sem dissonância.
 */

export interface ScheduledSound {
  sources: AudioScheduledSourceNode[];
  nodes: AudioNode[];
  endTime: number;
}

interface NoteOptions {
  freq: number;
  freqEnd?: number;
  type?: OscillatorType;
  start: number;
  dur: number;
  gain: number;
  attack?: number;
}

function note(ctx: BaseAudioContext, out: AudioNode, sound: ScheduledSound, options: NoteOptions): void {
  const { freq, freqEnd, type = "sine", start, dur, gain, attack = 0.008 } = options;
  const osc = ctx.createOscillator();
  const env = ctx.createGain();
  osc.type = type;
  osc.frequency.setValueAtTime(freq, start);
  if (freqEnd && freqEnd !== freq) osc.frequency.exponentialRampToValueAtTime(freqEnd, start + dur);
  env.gain.setValueAtTime(0.0001, start);
  env.gain.linearRampToValueAtTime(gain, start + Math.min(attack, dur / 2));
  env.gain.exponentialRampToValueAtTime(0.0001, start + dur);
  osc.connect(env);
  env.connect(out);
  osc.start(start);
  osc.stop(start + dur + 0.03);
  sound.sources.push(osc);
  sound.nodes.push(env);
  sound.endTime = Math.max(sound.endTime, start + dur + 0.03);
}

/** Nota com um pouco de triângulo por cima do seno, para dar corpo sem aspereza. */
function soft(ctx: BaseAudioContext, out: AudioNode, sound: ScheduledSound, freq: number, start: number, dur: number, gain: number, freqEnd?: number): void {
  note(ctx, out, sound, { freq, freqEnd, start, dur, gain });
  note(ctx, out, sound, { freq, freqEnd, start, dur, gain: gain * 0.25, type: "triangle" });
}

function bell(ctx: BaseAudioContext, out: AudioNode, sound: ScheduledSound, freq: number, start: number, dur: number, gain: number): void {
  note(ctx, out, sound, { freq, start, dur, gain, attack: 0.003 });
  note(ctx, out, sound, { freq: freq * 2.76, start, dur: dur * 0.45, gain: gain * 0.22, attack: 0.002 });
  note(ctx, out, sound, { freq: freq * 5.4, start, dur: dur * 0.2, gain: gain * 0.08, attack: 0.001 });
}

function chord(ctx: BaseAudioContext, out: AudioNode, sound: ScheduledSound, freqs: number[], start: number, dur: number, gain: number, spread = 0.07, attack = 0.25): void {
  freqs.forEach((freq, index) => {
    note(ctx, out, sound, { freq, start: start + index * spread, dur, gain: gain / Math.sqrt(freqs.length), attack });
  });
}

export function renderRecipe(ctx: BaseAudioContext, out: AudioNode, recipe: SynthRecipe, when: number): ScheduledSound {
  const sound: ScheduledSound = { sources: [], nodes: [], endTime: when };
  const t = when;
  switch (recipe) {
    case "answer_correct":
      soft(ctx, out, sound, 587.33, t, 0.13, 0.22);
      soft(ctx, out, sound, 880, t + 0.15, 0.2, 0.22);
      break;
    case "answer_wrong":
      note(ctx, out, sound, { freq: 466.16, start: t, dur: 0.17, gain: 0.16 });
      note(ctx, out, sound, { freq: 392, start: t + 0.19, dur: 0.26, gain: 0.14 });
      break;
    case "hint":
      bell(ctx, out, sound, 1046.5, t, 0.7, 0.16);
      break;
    case "mission_complete":
      soft(ctx, out, sound, 523.25, t, 0.5, 0.16);
      soft(ctx, out, sound, 659.25, t + 0.09, 0.45, 0.15);
      soft(ctx, out, sound, 783.99, t + 0.18, 0.6, 0.15);
      break;
    case "clock_start":
      note(ctx, out, sound, { freq: 1000, start: t, dur: 0.04, gain: 0.14, attack: 0.002 });
      note(ctx, out, sound, { freq: 1000, start: t + 0.5, dur: 0.04, gain: 0.14, attack: 0.002 });
      soft(ctx, out, sound, 440, t + 1.0, 0.45, 0.18, 660);
      break;
    case "radar_online":
      note(ctx, out, sound, { freq: 600, start: t, dur: 1.1, gain: 0.2, attack: 0.004 });
      note(ctx, out, sound, { freq: 900, start: t + 0.12, dur: 0.6, gain: 0.08, attack: 0.004 });
      break;
    case "epsilon_detect":
      for (let i = 0; i < 3; i += 1) note(ctx, out, sound, { freq: 1760, start: t + i * 0.18, dur: 0.07, gain: 0.2, attack: 0.003 });
      note(ctx, out, sound, { freq: 1318.5, start: t + 0.6, dur: 0.35, gain: 0.15 });
      break;
    case "phi_open":
      note(ctx, out, sound, { freq: 1320, start: t, dur: 0.09, gain: 0.24, attack: 0.006 });
      note(ctx, out, sound, { freq: 1480, start: t + 0.11, dur: 0.12, gain: 0.24, attack: 0.006 });
      break;
    case "phi_close":
      note(ctx, out, sound, { freq: 1480, start: t, dur: 0.09, gain: 0.24, attack: 0.006 });
      note(ctx, out, sound, { freq: 1320, start: t + 0.11, dur: 0.14, gain: 0.24, attack: 0.006 });
      break;
    case "phi_translation":
      // Arpejo lídio ascendente (C, E, F#, A, C): estranho, mas consonante.
      [523.25, 659.25, 739.99, 880, 1046.5].forEach((freq, index) => soft(ctx, out, sound, freq, t + index * 0.07, 0.5 - index * 0.05, 0.17));
      break;
    case "vote_open":
      soft(ctx, out, sound, 659.25, t, 0.18, 0.18);
      soft(ctx, out, sound, 987.77, t + 0.21, 0.28, 0.18);
      break;
    case "vote_click":
      note(ctx, out, sound, { freq: 1500, start: t, dur: 0.03, gain: 0.2, attack: 0.001 });
      note(ctx, out, sound, { freq: 750, start: t + 0.005, dur: 0.05, gain: 0.08, attack: 0.001 });
      break;
    case "vote_close":
      soft(ctx, out, sound, 987.77, t, 0.18, 0.18);
      soft(ctx, out, sound, 659.25, t + 0.21, 0.32, 0.18);
      break;
    case "hipatia_tie":
      // Sinal neutro: dois tons iguais e uma terça maior acima. Sem pulsação de alarme.
      soft(ctx, out, sound, 587.33, t, 0.2, 0.15);
      soft(ctx, out, sound, 587.33, t + 0.3, 0.2, 0.15);
      soft(ctx, out, sound, 739.99, t + 0.6, 0.5, 0.15);
      break;
    case "refusal":
      note(ctx, out, sound, { freq: 1480, start: t, dur: 0.09, gain: 0.1 });
      note(ctx, out, sound, { freq: 1320, start: t + 0.11, dur: 0.14, gain: 0.1 });
      soft(ctx, out, sound, 329.63, t + 0.45, 0.4, 0.16);
      soft(ctx, out, sound, 246.94, t + 0.88, 0.7, 0.15);
      break;
    case "alarm_short":
      for (let i = 0; i < 3; i += 1) {
        const start = t + i * 0.52;
        note(ctx, out, sound, { freq: 440, start, dur: 0.2, gain: 0.25, type: "triangle", attack: 0.01 });
        note(ctx, out, sound, { freq: 659.25, start: start + 0.22, dur: 0.2, gain: 0.25, type: "triangle", attack: 0.01 });
      }
      break;
    case "pause_chime":
      note(ctx, out, sound, { freq: 783.99, start: t, dur: 0.32, gain: 0.16, attack: 0.02 });
      note(ctx, out, sound, { freq: 587.33, start: t + 0.28, dur: 0.42, gain: 0.15, attack: 0.02 });
      break;
    case "outcome_full":
      chord(ctx, out, sound, [261.63, 329.63, 392, 523.25], t, 2.6, 0.32);
      break;
    case "outcome_critical":
      chord(ctx, out, sound, [220, 293.66, 329.63], t, 2.6, 0.28);
      break;
    case "outcome_evacuation":
      note(ctx, out, sound, { freq: 80, freqEnd: 240, start: t, dur: 2.2, gain: 0.18, type: "triangle", attack: 0.6 });
      soft(ctx, out, sound, 523.25, t + 1.6, 0.4, 0.15);
      soft(ctx, out, sound, 659.25, t + 1.95, 0.6, 0.15);
      break;
    case "outcome_loss":
      chord(ctx, out, sound, [110, 164.81, 220], t, 3.2, 0.26, 0.15, 0.6);
      break;
  }
  return sound;
}
