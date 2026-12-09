import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it, vi } from "vitest";
import { ControlRecoverySteps } from "../src/features/control/ControlPage";
import { StationRecoveryActions } from "../src/features/station/StationPage";

describe("recuperação do Controle administrativo", () => {
  it("orienta o celular que perdeu a identidade sem mandar reiniciar a sessão", () => {
    const html = renderToStaticMarkup(<ControlRecoverySteps />);

    expect(html).toContain("aba Privada");
    expect(html).toContain("Recuperar acesso do Controle");
    expect(html).toContain("Leia o QR novo");
    expect(html).toContain("A sessão, as equipes, as respostas e os cronômetros não serão apagados");
  });

  it("expõe a recuperação no Mac e pede confirmação antes de revogar o aparelho antigo", () => {
    const onRequest = vi.fn();
    const html = renderToStaticMarkup(
      <StationRecoveryActions
        confirming={false}
        busy={false}
        onRequest={onRequest}
        onCancel={vi.fn()}
        onConfirm={vi.fn()}
      />,
    );

    expect(html).toContain("Perdeu o acesso no celular?");
    expect(html).toContain("Recuperar acesso do Controle");
    expect(html).toContain("modo Privado");
    expect(html).not.toContain("Desconectar antigo e gerar QR");
  });

  it("informa que a sessão será preservada antes de gerar o novo QR", () => {
    const html = renderToStaticMarkup(
      <StationRecoveryActions
        confirming
        busy={false}
        onRequest={vi.fn()}
        onCancel={vi.fn()}
        onConfirm={vi.fn()}
      />,
    );

    expect(html).toContain("A sessão será preservada");
    expect(html).toContain("Somente o celular administrativo anterior será desconectado");
    expect(html).toContain("um QR novo aparecerá neste Mac");
    expect(html).toContain("Desconectar antigo e gerar QR");
  });
});
