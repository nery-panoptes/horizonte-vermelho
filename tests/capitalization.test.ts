import { describe, expect, it } from "vitest";
import bank from "../dados/banco_questoes_v2.json";
import { OPENING_BEATS, OPENING_SCENES, OPENING_SUMMARY } from "../src/app/opening";
import { PHI_TRANSMISSION } from "../src/audio/phiSpeech";
import { CUES, ONESHOT_IDS } from "../src/audio/cues";

function expectCapitalized(text: string, source: string): void {
  const visibleStart = text.trimStart().replace(/^[\u005B({“"']+/u, "");
  if (visibleStart.startsWith("aₙ") || visibleStart.startsWith("a_n")) return; // Fórmula matemática.
  expect(/^[a-záéíóúâêôãõç]/u.test(visibleStart), `${source}: “${text}”`).toBe(false);
}

describe("capitalização dos textos apresentados ao público", () => {
  it("mantém legendas sonoras iniciadas por maiúscula", () => {
    for (const id of ONESHOT_IDS) {
      const caption = CUES[id].caption;
      if (caption) expectCapitalized(caption, `Legenda ${id}`);
    }
  });

  it("mantém a abertura e a transmissão de Phi iniciadas por maiúscula", () => {
    for (const scene of OPENING_SCENES) {
      expectCapitalized(scene.title, `Título ${scene.id}`);
      expectCapitalized(scene.narration, `Narração ${scene.id}`);
      expectCapitalized(scene.phone, `Celular ${scene.id}`);
      scene.readouts.forEach((text, index) => expectCapitalized(text, `Leitura ${scene.id}[${index}]`));
    }
    OPENING_SUMMARY.forEach((text, index) => expectCapitalized(text, `Resumo[${index}]`));
    OPENING_BEATS.forEach((beat) => expectCapitalized(beat.caption, `Legenda da abertura ${beat.id}`));
    PHI_TRANSMISSION.forEach((message) => expectCapitalized(message.text, `Phi ${message.id}`));
  });

  it("mantém enunciados, explicações e pistas textuais iniciados por maiúscula", () => {
    for (const question of bank.questions) {
      expectCapitalized(question.prompt, `Enunciado ${question.id}`);
      // Explicações matemáticas podem começar diretamente por um número ou uma fórmula.
      expectCapitalized(question.explanation, `Explicação ${question.id}`);
      question.hints.forEach((hint, index) => expectCapitalized(hint, `Pista ${question.id}[${index}]`));
    }
  });
});
