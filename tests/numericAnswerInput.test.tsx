import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it } from "vitest";
import { isCompleteIntegerDraft, normalizeIntegerDraft, NumericAnswerInput, toggleIntegerSign } from "../src/features/team/terminal/NumericAnswerInput";

describe("entrada numérica dos terminais móveis", () => {
  it("normaliza e alterna o sinal negativo sem depender do teclado do celular", () => {
    expect(normalizeIntegerDraft("−6")).toBe("-6");
    expect(normalizeIntegerDraft(" - 15 ")).toBe("-15");
    expect(toggleIntegerSign("6")).toBe("-6");
    expect(toggleIntegerSign("-6")).toBe("6");
    expect(toggleIntegerSign("")).toBe("-");
  });

  it("só libera o envio quando há um inteiro completo", () => {
    expect(isCompleteIntegerDraft("-")).toBe(false);
    expect(isCompleteIntegerDraft("-6")).toBe(true);
    expect(isCompleteIntegerDraft("12")).toBe(true);
    expect(isCompleteIntegerDraft("")).toBe(false);
  });

  it("mantém o teclado numérico e oferece uma tecla de menos acessível", () => {
    const html = renderToStaticMarkup(<NumericAnswerInput value="6" onChange={() => undefined} ariaLabel="Resposta numérica" />);
    expect(html).toContain('inputMode="numeric"');
    expect(html).toContain('pattern="-?[0-9]*"');
    expect(html).toContain('aria-label="Usar resposta negativa"');
    expect(html).toContain("−");
  });
});
