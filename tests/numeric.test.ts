import { describe, expect, it } from "vitest";
import { cleanNumber, DECIMAL_TOLERANCE, formatNumber, formatPowerBase, fraction, fractionPower, hasFloatNoise, multiplyFraction, numbersMatch, parseNumericAnswer, toNumber } from "../src/app/numeric";

describe("normalização numérica central", () => {
  it("remove resíduos binários sem alterar decimais legítimos", () => {
    expect(cleanNumber(0.9999999999999997)).toBe(1);
    expect(cleanNumber(8.999999999999998)).toBe(9);
    expect(cleanNumber(2.999999999999999)).toBe(3);
    expect(cleanNumber(0.1 + 0.2)).toBe(0.3);
    expect(cleanNumber(0.25)).toBe(0.25);
    expect(cleanNumber(-6)).toBe(-6);
    expect(hasFloatNoise(0.9999999999999997)).toBe(true);
    expect(hasFloatNoise(1)).toBe(false);
    expect(hasFloatNoise(0.5)).toBe(false);
  });

  it("calcula potências de razão fracionária de forma exata", () => {
    const third = fraction(1, 3);
    expect(toNumber(multiplyFraction(243, fractionPower(third, 5)))).toBe(1);
    expect(toNumber(multiplyFraction(243, fractionPower(third, 4)))).toBe(3);
    expect(fraction(2, -4)).toEqual({ num: -1, den: 2 });
  });

  it("apresenta números em português, com frações legíveis", () => {
    expect(formatNumber(fraction(1, 3))).toBe("1/3");
    expect(formatNumber(fraction(4, 2))).toBe("2");
    expect(formatNumber(0.5)).toBe("0,5");
    expect(formatNumber(0.9999999999999997)).toBe("1");
    expect(formatPowerBase(fraction(1, 2))).toBe("(1/2)");
    expect(formatPowerBase(3)).toBe("3");
    expect(formatPowerBase(-5)).toBe("(-5)");
  });

  it("interpreta respostas digitadas no terminal", () => {
    expect(parseNumericAnswer("1")).toBe(1);
    expect(parseNumericAnswer(" 1 ")).toBe(1);
    expect(parseNumericAnswer("1,0")).toBe(1);
    expect(parseNumericAnswer("1.0")).toBe(1);
    expect(parseNumericAnswer("−6")).toBe(-6);
    expect(parseNumericAnswer("-6")).toBe(-6);
    expect(parseNumericAnswer("1/3")).toBeCloseTo(1 / 3, 15);
    expect(parseNumericAnswer("")).toBeNull();
    expect(parseNumericAnswer("abc")).toBeNull();
    expect(parseNumericAnswer("1.000,5")).toBeNull();
    expect(parseNumericAnswer("1/0")).toBeNull();
    expect(parseNumericAnswer("1/2/3")).toBeNull();
  });

  it("absorve só o erro binário, nunca uma aproximação humana", () => {
    expect(numbersMatch(1, 0.9999999999999997)).toBe(true);
    expect(numbersMatch(0.9999999999999998, 1)).toBe(true);
    expect(numbersMatch(0.99, 1)).toBe(false);
    expect(numbersMatch(1.01, 1, DECIMAL_TOLERANCE)).toBe(false);
    expect(numbersMatch(0.999, 1, DECIMAL_TOLERANCE)).toBe(false);
    expect(numbersMatch(Number.NaN, 1)).toBe(false);
  });
});
