import { describe, expect, it } from "vitest";
import { PHI_PAUSES_MS, PHI_SCALE_HZ, PHI_TRANSMISSION, planPhiSpeech, visibleCharsAt, visibleText } from "../src/audio/phiSpeech";

const sample = PHI_TRANSMISSION[1];

describe("fala sintetizada de Phi", () => {
  it("o plano é determinístico: mesma mensagem, mesma curva e mesmo ritmo", () => {
    expect(planPhiSpeech(sample.text, sample.id)).toEqual(planPhiSpeech(sample.text, sample.id));
  });

  it("mensagens diferentes ganham curvas diferentes", () => {
    const contours = new Set(PHI_TRANSMISSION.map((message) => planPhiSpeech(message.text, message.id).contour));
    expect(contours.size).toBeGreaterThan(1);
    const a = planPhiSpeech(sample.text, "id-a").beeps.map((beep) => beep.freq);
    const b = planPhiSpeech(sample.text, "id-b").beeps.map((beep) => beep.freq);
    expect(a).not.toEqual(b);
  });

  it("um bipe para cada grupo de 2 ou 3 caracteres", () => {
    for (const message of PHI_TRANSMISSION) {
      const plan = planPhiSpeech(message.text, message.id);
      for (const beep of plan.beeps) {
        const size = beep.end - beep.start;
        expect(size).toBeGreaterThanOrEqual(1);
        expect(size).toBeLessThanOrEqual(3);
        // Grupo de 1 só acontece no fim de uma palavra.
        if (size === 1) expect(/[\s.,;:!?…]|^$/.test([...message.text][beep.end] ?? "")).toBe(true);
      }
      const letters = [...message.text].filter((char) => !/[\s.,;:!?…]/.test(char)).length;
      expect(plan.beeps.length).toBeGreaterThanOrEqual(Math.ceil(letters / 3));
      expect(plan.beeps.length).toBeLessThanOrEqual(Math.ceil(letters / 2) + message.text.split(/\s+/).length);
    }
  });

  it("bipes de 45 a 70 ms, intervalos de 25 a 40 ms dentro da palavra", () => {
    const plan = planPhiSpeech(sample.text, sample.id);
    const chars = [...sample.text];
    plan.beeps.forEach((beep, index) => {
      expect(beep.durMs).toBeGreaterThanOrEqual(45);
      expect(beep.durMs).toBeLessThanOrEqual(70);
      const next = plan.beeps[index + 1];
      if (next && next.start === beep.end) {
        const gap = next.atMs - (beep.atMs + beep.durMs);
        expect(gap).toBeGreaterThanOrEqual(25);
        expect(gap).toBeLessThanOrEqual(40);
      }
      expect(chars.slice(beep.start, beep.end).join("")).not.toMatch(/\s/);
    });
  });

  it("a pontuação controla as pausas", () => {
    const comma = planPhiSpeech("ab, cd", "p");
    const period = planPhiSpeech("ab. cd", "p");
    const ellipsis = planPhiSpeech("ab... cd", "p");
    const gap = (plan: ReturnType<typeof planPhiSpeech>) => plan.beeps[1].atMs - (plan.beeps[0].atMs + plan.beeps[0].durMs);
    expect(gap(comma)).toBeGreaterThanOrEqual(PHI_PAUSES_MS.comma);
    expect(gap(period)).toBeGreaterThanOrEqual(PHI_PAUSES_MS.period);
    expect(gap(ellipsis)).toBeGreaterThanOrEqual(PHI_PAUSES_MS.ellipsis);
    expect(gap(period)).toBeGreaterThan(gap(comma));
    expect(gap(ellipsis)).toBeGreaterThan(gap(period));
  });

  it("timbre delicado: registro de 523 a 880 Hz e sinais fora do Quindar", () => {
    for (const message of PHI_TRANSMISSION) {
      const plan = planPhiSpeech(message.text, message.id);
      for (const beep of plan.beeps) {
        expect(beep.freq).toBeGreaterThanOrEqual(520);
        expect(beep.freq).toBeLessThanOrEqual(880);
        expect(PHI_SCALE_HZ.some((freq) => Math.abs(freq - beep.freq) < 0.01)).toBe(true);
      }
      [...plan.open, ...plan.close].forEach((note) => {
        expect(note.freq).toBeGreaterThanOrEqual(520);
        expect(Math.abs(note.freq - 2525)).toBeGreaterThan(500);
      });
    }
  });

  it("a curva fica dentro de ±3 semitons em torno do centro, mais um pequeno desvio", () => {
    const plan = planPhiSpeech(sample.text, sample.id);
    const semitones = plan.beeps.map((beep) => 12 * Math.log2(beep.freq / 523.25));
    expect(Math.min(...semitones)).toBeGreaterThanOrEqual(0);
    expect(Math.max(...semitones)).toBeLessThanOrEqual(9 + 1e-12);
  });

  it("o texto é revelado em sincronia com os bipes e termina inteiro", () => {
    const plan = planPhiSpeech(sample.text, sample.id);
    expect(visibleCharsAt(plan, 0)).toBe(0);
    let last = 0;
    for (const step of plan.reveal) {
      expect(step.visible).toBeGreaterThanOrEqual(last);
      last = Math.max(last, step.visible);
    }
    for (const beep of plan.beeps) expect(visibleCharsAt(plan, beep.atMs)).toBeGreaterThanOrEqual(beep.end);
    expect(visibleText(plan, plan.totalMs)).toBe(sample.text);
  });

  it("movimento reduzido: texto inteiro de imediato e um único motivo curto", () => {
    const plan = planPhiSpeech(sample.text, sample.id, { reduced: true });
    expect(plan.beeps).toHaveLength(0);
    expect(plan.open).toHaveLength(3);
    expect(plan.totalMs).toBeLessThanOrEqual(500);
    expect(visibleText(plan, 0)).toBe(sample.text);
  });

  it("as mensagens são o texto canônico do tradutor, sem frase inventada", () => {
    expect(PHI_TRANSMISSION.map((message) => message.text)).toEqual([
      "TRADUÇÃO PARCIAL ESTABELECIDA",
      "Identificação aproximada: Phi. Nave Épsilon-21. Meu enlace foi destruído pelo início da tempestade.",
      "Combustível crítico. Proteção externa falhando. Não sobreviverei à frente principal.",
      "Solicito abrigo em seu compartimento de entrada.",
      "Minha biologia não é igual à sua. Não posso garantir compatibilidade.",
      "Possuo tecnologia capaz de reparar parte dos seus sistemas e ampliar o tempo de proteção.",
    ]);
  });

  it("numa transmissão, as mensagens saem sem abertura e fechamento próprios", () => {
    const framed = planPhiSpeech(sample.text, sample.id);
    const bare = planPhiSpeech(sample.text, sample.id, { frame: false });
    expect(framed.open).toHaveLength(2);
    expect(framed.close).toHaveLength(2);
    expect(bare.open).toHaveLength(0);
    expect(bare.close).toHaveLength(0);
    expect(bare.beeps.map((beep) => beep.freq)).toEqual(framed.beeps.map((beep) => beep.freq));
    expect(bare.totalMs).toBeLessThan(framed.totalMs);
    expect(visibleText(bare, bare.totalMs)).toBe(sample.text);
  });
});
