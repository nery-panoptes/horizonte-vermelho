import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it } from "vitest";
import { choiceMathLabel, MathText } from "../src/components/MathText";

describe("tipografia matemática do terminal", () => {
  it("transforma o acento circunflexo em expoente sem alterar o conteúdo matemático", () => {
    const html = renderToStaticMarkup(<MathText text="a_n = 5·2^(n-1) e 2·5^n" />);
    expect(html).not.toContain("^");
    expect(html).toContain("<sub>n</sub>");
    expect(html).toContain("<sup>n − 1</sup>");
    expect(html).toContain("<sup>n</sup>");
  });

  it("remove da exibição o prefixo repetido da alternativa, mas não mexe no valor original", () => {
    const raw = "A: 5·2^(n-1)";
    expect(choiceMathLabel(raw, 0)).toBe("5·2^(n-1)");
    expect(raw).toBe("A: 5·2^(n-1)");
  });
});
