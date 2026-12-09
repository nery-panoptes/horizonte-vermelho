import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it } from "vitest";
import { activeNarrativeEvent, narrativeQueue } from "../src/app/narrativeEvents";
import { createInitialSession, SECTOR_IDS, type ResponseRecord, type SessionState } from "../src/domain";
import { FinaleOverlay } from "../src/features/display/FinaleOverlay";
import { NarrativeEventOverlay } from "../src/features/display/map/Hud";

function response(id: string, sectorId: ResponseRecord["sectorId"], phase: ResponseRecord["phase"]): ResponseRecord {
  return { attemptId: id, missionId: id, phase, sectorId, participantId: `p-${sectorId}`, answer: 1, correct: true, attemptNumber: 1, submittedAtMs: 1, integrityDelta: 3, timeDeltaMs: 0 };
}

describe("eventos narrativos setoriais", () => {
  it("distribui exatamente duas responsabilidades exclusivas para cada setor", () => {
    const state = { ...createInitialSession("narrativa", "admin"), branch: "phi_welcomed" as const };
    const counts = Object.fromEntries(SECTOR_IDS.map((sectorId) => [sectorId, narrativeQueue(state).filter((event) => event.sectorId === sectorId).length]));
    expect(counts).toEqual({ life_support: 2, energy: 2, biohabitat: 2, communications: 2 });
  });

  it("exige aquisição e depois tradução de Comunicação", () => {
    const state = { ...createInitialSession("narrativa", "admin"), phase: "CONTACT_ARMED" as const };
    expect(activeNarrativeEvent(state)?.id).toBe("EVENT:COMMS-RADAR");
    const radarHtml = renderToStaticMarkup(<NarrativeEventOverlay state={state} />);
    expect(radarHtml).toContain("NAVE NÃO IDENTIFICADA DETECTADA");
    expect(radarHtml).toContain("Comunicação e Navegação está calculando a trajetória");
    const translated = { ...state, phase: "PHI_CONTACT" as const, responses: { radar: response("EVENT:COMMS-RADAR", "communications", "CONTACT_ARMED") } };
    expect(activeNarrativeEvent(translated)?.id).toBe("EVENT:COMMS-TRANSLATE");
    expect(renderToStaticMarkup(<NarrativeEventOverlay state={translated} />)).toContain("MENSAGEM DESCONHECIDA RECEBIDA");
  });

  it("transforma a tradução concluída em ordem de leitura pública na TV", () => {
    const state = { ...createInitialSession("narrativa", "admin"), phase: "PHI_CONTACT" as const, responses: {
      radar: response("EVENT:COMMS-RADAR", "communications", "CONTACT_ARMED"),
      translate: response("EVENT:COMMS-TRANSLATE", "communications", "PHI_CONTACT"),
    } };
    const html = renderToStaticMarkup(<NarrativeEventOverlay state={state} />);
    expect(html).toContain("leia a mensagem de Phi em voz alta");
    expect(html).toContain("A votação permanece fechada");
  });

  it("acolhimento começa pelo alerta biológico e percorre os outros departamentos", () => {
    const state = { ...createInitialSession("narrativa", "admin"), phase: "PHI_WELCOMED" as const, branch: "phi_welcomed" as const };
    expect(activeNarrativeEvent(state)?.id).toBe("EVENT:BIO-SCAN");
    expect(renderToStaticMarkup(<NarrativeEventOverlay state={state} />)).toContain("CONTAMINAÇÃO EXTRATERRESTRE DETECTADA");
    const stabilization: SessionState = { ...state, phase: "STABILIZATION", responses: { scan: response("EVENT:BIO-SCAN", "biohabitat", "PHI_WELCOMED") } };
    expect(activeNarrativeEvent(stabilization)?.id).toBe("EVENT:LIFE-QUARANTINE");
    expect(renderToStaticMarkup(<NarrativeEventOverlay state={stabilization} />)).toContain("SUPORTE À VIDA ESTÁ SELANDO A DOCA");
  });

  it("só entrega a tecnologia à Energia depois da contenção e mantém dois desafios exclusivos consecutivos", () => {
    const base = { ...createInitialSession("phi-tech", "admin"), phase: "STABILIZATION" as const, branch: "phi_welcomed" as const };
    const contained: SessionState = { ...base, responses: {
      scan: response("EVENT:BIO-SCAN", "biohabitat", "PHI_WELCOMED"),
      quarantine: response("EVENT:LIFE-QUARANTINE", "life_support", "STABILIZATION"),
      neutralize: response("EVENT:BIO-NEUTRALIZE", "biohabitat", "STABILIZATION"),
    } };
    expect(activeNarrativeEvent(contained)?.id).toBe("EVENT:ENERGY-PHI");

    const decoded: SessionState = { ...contained, responses: { ...contained.responses, technology: response("EVENT:ENERGY-PHI", "energy", "STABILIZATION") } };
    expect(activeNarrativeEvent(decoded)?.id).toBe("EVENT:ENERGY-SHIELD");
  });
});

describe("cinemática de desfecho", () => {
  it("mostra parabéns quando o escudo resiste", () => {
    const state = createInitialSession("final", "admin");
    state.phase = "RESULTS";
    state.resources.shield = 20;
    expect(renderToStaticMarkup(<FinaleOverlay state={state} />)).toContain("ESCUDO HELIOS RESISTIU");
  });

  it("mostra sinal perdido quando o escudo não foi restaurado", () => {
    const state = createInitialSession("final", "admin");
    state.phase = "RESULTS";
    expect(renderToStaticMarkup(<FinaleOverlay state={state} />)).toContain("SINAL PERDIDO");
  });
});
