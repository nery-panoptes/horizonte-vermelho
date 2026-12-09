import { existsSync } from "node:fs";
import { resolve } from "node:path";
import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it } from "vitest";
import { MISSION_BRAND_ASSET, MissionBrand } from "../src/components/MissionBrand";
import { MissionFlag } from "../src/features/display/map/art/StaticBase";

describe("identidade oficial da Missão Horizonte Vermelho", () => {
  it("mantém o arquivo oficial disponível no pacote público", () => {
    expect(MISSION_BRAND_ASSET).toBe("/brand/horizonte-vermelho-emblema-oficial.png");
    expect(existsSync(resolve(process.cwd(), "public", MISSION_BRAND_ASSET.slice(1)))).toBe(true);
  });

  it("expõe nome acessível e versão decorativa sem redundância", () => {
    const named = renderToStaticMarkup(<MissionBrand variant="emblem" />);
    const decorative = renderToStaticMarkup(<MissionBrand decorative />);
    expect(named).toContain("Emblema oficial da Missão Horizonte Vermelho");
    expect(named).toContain("mission-brand--emblem");
    expect(decorative).toContain('aria-hidden="true"');
  });

  it("aplica a marca na bandeira da base", () => {
    const markup = renderToStaticMarkup(<svg><MissionFlag /></svg>);
    expect(markup).toContain("mission-flag");
    expect(markup).toContain(MISSION_BRAND_ASSET);
  });
});
