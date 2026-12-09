import { memoryLocal, memorySession, setPath } from "./helpers/browserShim";
import { createHash } from "node:crypto";
import { existsSync, readFileSync } from "node:fs";
import { join } from "node:path";
import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it } from "vitest";
import { SessionProvider } from "../src/app/SessionContext";
import { activeNarrativeEvent, eventResponder, narrativeEventQuestion } from "../src/app/narrativeEvents";
import { selectQuestion } from "../src/app/questions";
import { MathText } from "../src/components/MathText";
import { applyCommand, createInitialSession, hasCompletedRound, SECTOR_IDS, type AdminActor, type GameCommand, type Phase, type SectorId, type SessionState, type TeamActor } from "../src/domain";
import { TeamPage } from "../src/features/team/TeamPage";
import { FIXED_LEADER_IDENTITY, responseEffect, SECTOR_BANK, sectorCrew, sectorResource } from "../src/features/team/terminal/crew";
import { CREW_BANK } from "../src/features/team/terminal/crewBank";
import { throughOpening } from "./helpers/opening";

const ROOT = join(__dirname, "..");
const BANK_DIR = join(ROOT, "..", "03_ARTE_2D", "identidade", "propostas_claude", "banco_astronautas");
const DEVICE = "aparelho-lider";
const admin: AdminActor = { kind: "admin", uid: "local-admin" };
const team = (sectorId: SectorId, deviceId = DEVICE): TeamActor => ({ kind: "team", sectorId, deviceId });

let clock = 1_000;
const run = (state: SessionState, command: GameCommand) => applyCommand(state, command);

function seed(counts: Partial<Record<SectorId, number>> = {}, sessionId = "terminal-teste"): SessionState {
  let state = createInitialSession(sessionId, admin.uid);
  for (const sectorId of SECTOR_IDS) {
    const total = counts[sectorId] ?? 5;
    for (let index = 1; index <= total; index += 1) {
      const participantId = `${sectorId}-p${index}`;
      state = run(state, index === 1
        ? { type: "REGISTER_LEADER", actor: team(sectorId), participantId, name: `Líder ${sectorId}`, nowMs: clock++ }
        : { type: "ADD_PARTICIPANT", actor: team(sectorId), participantId, name: `Tripulante ${index}`, nowMs: clock++ });
    }
  }
  return state;
}

function to(state: SessionState, ...phases: Phase[]): SessionState {
  let next = state;
  for (const phase of phases) {
    next = phase === "PHI_CONTACT"
      ? run(next, { type: "TRIGGER_CONTACT", actor: admin, force: true, nowMs: clock++ })
      : phase === "DIAGNOSTIC" && next.phase === "WARMUP" ? throughOpening(next, admin, 10 * 60_000, clock++)
      : run(next, { type: "ENTER_PHASE", actor: admin, phase, durationMs: 10 * 60_000, nowMs: clock++ });
  }
  return next;
}

const toDiagnostic = (state: SessionState) => to(state, "WARMUP", "DIAGNOSTIC");

function render(state: SessionState, sectorId: SectorId, deviceId = DEVICE, extra: Record<string, string> = {}): string {
  memoryLocal.clear();
  memorySession.clear();
  memoryLocal.setItem(`hv:session:${state.id}`, JSON.stringify(state));
  for (const [key, value] of Object.entries(extra)) memoryLocal.setItem(key, value);
  memorySession.setItem("hv:device-id", deviceId);
  setPath(`/team/${state.id}/${sectorId}`);
  return renderToStaticMarkup(<SessionProvider><TeamPage sectorId={sectorId} /></SessionProvider>);
}

function md5(path: string): string {
  return createHash("md5").update(readFileSync(path)).digest("hex");
}

describe("leitura pública do contato com Phi", () => {
  it("mantém a mensagem no terminal roxo e orienta os outros setores a aguardar", () => {
    const base = seed({ communications: 2, life_support: 2 });
    const participantId = base.sectors.communications.leaderParticipantId!;
    const record = (attemptId: string, missionId: string, phase: Phase) => ({
      attemptId, missionId, phase, sectorId: "communications" as const, participantId,
      answer: 1, correct: true, attemptNumber: 1, submittedAtMs: clock++, integrityDelta: 3, timeDeltaMs: 0,
    });
    const state: SessionState = { ...base, phase: "PHI_CONTACT", responses: {
      radar: record("radar", "EVENT:COMMS-RADAR", "CONTACT_ARMED"),
      translation: record("translation", "EVENT:COMMS-TRANSLATE", "PHI_CONTACT"),
    } };
    const communications = render(state, "communications");
    expect(communications).toContain("Leia a mensagem de Phi em voz alta");
    expect(communications).toContain("Solicito abrigo em seu compartimento de entrada");
    expect(communications).toContain("Não vote ainda");
    const lifeSupport = render(state, "life_support");
    expect(lifeSupport).toContain("Acompanhe a leitura do setor roxo");
  });
});

/* ───────────────────────────── identidades ───────────────────────────── */

describe("identidades do banco aprovado no terminal", () => {
  it("fixa as identidades aprovadas nos líderes de Energia e Comunicação", () => {
    const state = seed({ energy: 5, communications: 5 });
    const energyLeader = sectorCrew(state, "energy").find((member) => member.isLeader);
    const communicationsLeader = sectorCrew(state, "communications").find((member) => member.isLeader);
    expect(FIXED_LEADER_IDENTITY).toEqual({ energy: "energia-03", communications: "com-03" });
    expect(energyLeader?.identity?.code).toBe("energia-03");
    expect(communicationsLeader?.identity?.code).toBe("com-03");
    expect(energyLeader?.portraitUrl).toBe("/crew/energia-03/retrato_lider.svg");
    expect(communicationsLeader?.portraitUrl).toBe("/crew/com-03/retrato_lider.svg");
  });

  it("mantém a identidade aprovada no posto quando a liderança é transferida", () => {
    let state = seed({ energy: 5, communications: 5 });
    state = run(state, { type: "TRANSFER_LEADER", actor: admin, sectorId: "energy", participantId: "energy-p4", newDeviceId: DEVICE, reason: "teste", nowMs: clock++ });
    state = run(state, { type: "TRANSFER_LEADER", actor: admin, sectorId: "communications", participantId: "communications-p2", newDeviceId: DEVICE, reason: "teste", nowMs: clock++ });
    const energy = sectorCrew(state, "energy");
    const communications = sectorCrew(state, "communications");
    expect(energy.find((member) => member.isLeader)?.identity?.code).toBe("energia-03");
    expect(communications.find((member) => member.isLeader)?.identity?.code).toBe("com-03");
    expect(new Set(energy.filter((member) => member.visible).map((member) => member.identity?.code)).size).toBe(5);
    expect(new Set(communications.filter((member) => member.visible).map((member) => member.identity?.code)).size).toBe(5);
  });

  it.skipIf(!existsSync(join(BANK_DIR, "banco_astronautas.json")))("usa as 20 identidades do manifesto aprovado, cinco por setor, com os mesmos textos alternativos", () => {
    const manifest = JSON.parse(readFileSync(join(BANK_DIR, "banco_astronautas.json"), "utf8")) as { identidades: Array<{ codigo: string; alt: string; alt_lider: string }> };
    expect(CREW_BANK).toHaveLength(20);
    for (const bank of Object.values(SECTOR_BANK)) expect(CREW_BANK.filter((identity) => identity.bank === bank)).toHaveLength(5);
    for (const identity of CREW_BANK) {
      const approved = manifest.identidades.find((item) => item.codigo === identity.code);
      expect(approved?.alt).toBe(identity.alt);
      expect(approved?.alt_lider).toBe(identity.altLeader);
    }
  });

  it.skipIf(!existsSync(join(BANK_DIR, "assets")))("copia para public/crew os retratos aprovados sem alteração", () => {
    for (const identity of CREW_BANK) {
      for (const file of ["retrato.svg", "retrato_lider.svg"]) {
        const copied = join(ROOT, "public", "crew", identity.code, file);
        expect(existsSync(copied), copied).toBe(true);
        expect(md5(copied)).toBe(md5(join(BANK_DIR, "assets", identity.code, file)));
        expect(readFileSync(copied, "utf8")).not.toContain("<text");
      }
    }
  });

  it("dá a cada pessoa visível uma identidade do próprio setor, sem repetir; 6º e 7º ficam fora de quadro", () => {
    const state = seed({ life_support: 7, energy: 7, biohabitat: 7, communications: 7 });
    for (const sectorId of SECTOR_IDS) {
      const crew = sectorCrew(state, sectorId);
      expect(crew).toHaveLength(7);
      const visible = crew.filter((member) => member.visible);
      expect(visible).toHaveLength(5);
      expect(new Set(visible.map((member) => member.identity!.code)).size).toBe(5);
      for (const member of visible) expect(member.identity!.code.startsWith(`${SECTOR_BANK[sectorId]}-`)).toBe(true);
      expect(crew.filter((member) => !member.visible).map((member) => member.order)).toEqual([6, 7]);
      expect(crew.filter((member) => !member.visible).every((member) => member.identity === null)).toBe(true);
      const leader = crew.find((member) => member.isLeader)!;
      expect(leader.visible).toBe(true);
      expect(leader.portraitUrl).toBe(`/crew/${leader.identity!.code}/retrato_lider.svg`);
    }
  });

  it("é determinística e persiste depois de recarregar (mesmo estado salvo, mesmas identidades)", () => {
    const state = seed({ energy: 4 });
    const reloaded = JSON.parse(JSON.stringify(state)) as SessionState;
    expect(sectorCrew(reloaded, "energy").map((member) => member.identity?.code)).toEqual(sectorCrew(state, "energy").map((member) => member.identity?.code));
    const before = sectorCrew(state, "energy").map((member) => member.identity?.code);
    let grown = state;
    for (let index = 5; index <= 7; index += 1) grown = run(grown, { type: "ADD_PARTICIPANT", actor: team("energy"), participantId: `energy-p${index}`, name: `Novo ${index}`, nowMs: clock++ });
    expect(sectorCrew(grown, "energy").slice(0, 4).map((member) => member.identity?.code)).toEqual(before);
  });

  it("remover um participante não troca as identidades visuais dos demais", () => {
    let state = seed({ energy: 5 });
    const before = new Map(sectorCrew(state, "energy").map((member) => [member.participant.id, member.identity?.code]));
    state = run(state, { type: "REMOVE_PARTICIPANT", actor: admin, participantId: "energy-p3", reason: "ausência", nowMs: clock++ });
    const after = sectorCrew(state, "energy");
    expect(after).toHaveLength(4);
    for (const member of after) expect(member.identity?.code).toBe(before.get(member.participant.id));
  });

  it("mantém a liderança visível mesmo quando ela passa ao 6º cadastrado", () => {
    let state = seed({ biohabitat: 7 });
    const stableBefore = new Map(sectorCrew(state, "biohabitat").slice(0, 4).map((member) => [member.participant.id, member.identity?.code]));
    state = run(state, { type: "TRANSFER_LEADER", actor: admin, sectorId: "biohabitat", participantId: "biohabitat-p6", newDeviceId: DEVICE, reason: "teste", nowMs: clock++ });
    const crew = sectorCrew(state, "biohabitat");
    const sixth = crew.find((member) => member.order === 6)!;
    expect(sixth.isLeader).toBe(true);
    expect(sixth.visible).toBe(true);
    expect(sixth.identity).not.toBeNull();
    expect(crew.filter((member) => member.visible)).toHaveLength(5);
    for (const member of crew.filter((item) => stableBefore.has(item.participant.id))) {
      expect(member.identity?.code).toBe(stableBefore.get(member.participant.id));
    }
  });
});

/* ───────────────────────────── efeitos lidos do domínio ───────────────────────────── */

describe("efeitos de penalidade e benefício", () => {
  it("o recurso exibido em cada carcaça é o mesmo que o domínio altera, nos dois ramos", () => {
    for (const branchPath of [[], ["welcome"]] as const) {
      let state = toDiagnostic(seed());
      if (branchPath.length) {
        state = to(state, "PHI_CONTACT", "VOTING");
        for (const sectorId of SECTOR_IDS) state = run(state, { type: "CAST_VOTE", actor: team(sectorId), decision: "WELCOME", nowMs: clock++ });
        state = run(state, { type: "RESOLVE_VOTE", actor: admin, nowMs: clock++ });
        state = to(state, "STABILIZATION");
      }
      for (const sectorId of SECTOR_IDS) {
        const attemptId = `mirror-${sectorId}-${branchPath.length}`;
        const next = run(state, { type: "SUBMIT_RESPONSE", actor: team(sectorId), attemptId, missionId: "X", participantId: `${sectorId}-p2`, answer: "1", correct: true, attemptNumber: 1, nowMs: clock++ });
        expect(responseEffect(next, attemptId)!.resource).toBe(sectorResource(state, sectorId));
      }
    }
  });

  it("lê do domínio os valores aplicados a acerto, primeiro erro, erro repetido e tempo esgotado", () => {
    let state = toDiagnostic(seed());
    const submit = (attemptId: string, correct: boolean, attemptNumber: number, answer: unknown = "9") => {
      state = run(state, { type: "SUBMIT_RESPONSE", actor: team("life_support"), attemptId, missionId: "SV-X", participantId: "life_support-p3", answer, correct, attemptNumber, nowMs: clock++ });
      return responseEffect(state, attemptId)!;
    };
    expect(submit("e1", false, 1)).toMatchObject({ correct: false, integrityDelta: -3, timeDeltaMs: -15_000, resource: "oxygen" });
    expect(submit("e2", false, 2)).toMatchObject({ integrityDelta: -5, timeDeltaMs: -30_000 });
    expect(submit("e3", false, 3, null)).toMatchObject({ integrityDelta: -5, timeDeltaMs: -30_000 });
    expect(submit("ok", true, 4)).toMatchObject({ correct: true, integrityDelta: 3, timeDeltaMs: 0 });
  });
});

/* ───────────────────────────── terminal renderizado ───────────────────────────── */

const INSTRUMENTS: Record<SectorId, { bank: string; model: string; must: string[] }> = {
  life_support: { bank: "vida", model: "SV-2", must: ["inst--vida", "inst__svg--dial", "inst__filter--a", "inst__filter--b", "inst__wave"] },
  energy: { bank: "energia", model: "EN-4", must: ["inst--energia", "inst__bars", "inst__fuse", "inst__guard", "ISOLAR"] },
  biohabitat: { bank: "bio", model: "BH-3", must: ["inst--bio", "inst__svg--capsule", "LEITOR DE AMOSTRAS", "inst__lamps"] },
  communications: { bank: "com", model: "CN-1", must: ["inst--com", "inst__radar", "inst__freq", "inst__svg--knob", "term__antenna"] },
};

describe("terminais dos líderes", () => {
  const diagnostic = toDiagnostic(seed({ life_support: 7, energy: 5, biohabitat: 1, communications: 7 }));

  it.each(SECTOR_IDS)("%s recebe carcaça, placa e instrumentos próprios, sem os de outro setor", (sectorId) => {
    const html = render(diagnostic, sectorId);
    const spec = INSTRUMENTS[sectorId];
    expect(html).toContain(`class="term term--${spec.bank} `);
    expect(html).toContain(`${spec.model} · `);
    for (const marker of spec.must) expect(html).toContain(marker);
    for (const other of SECTOR_IDS.filter((item) => item !== sectorId)) expect(html).not.toContain(`inst--${INSTRUMENTS[other].bank}"`);
    expect(html.match(/<h1/g)).toHaveLength(1);
    expect(html).toMatch(/role="meter" aria-label="[^"]+ da base" aria-valuemin="0" aria-valuemax="100" aria-valuenow="\d+"/);
  });

  it("mostra o retrato aprovado tratado como prontuário, com nome, código e marca de liderança", () => {
    const html = render(diagnostic, "communications");
    const leader = sectorCrew(diagnostic, "communications").find((member) => member.isLeader)!;
    expect(html).toContain(`src="/crew/${leader.identity!.code}/retrato_lider.svg"`);
    expect(html).toContain("crt-photo__reticle");
    expect(html).toContain("crt-photo__fx");
    expect(html).toContain("Líder communications");
    expect(html).toContain("◆ Líder");
    expect(html).toContain(leader.identity!.code.toUpperCase());
    expect(html).toContain("7/7");
    // a pilha de cartões e o espaço reservado antigos não voltam
    expect(html).not.toContain("ARTE DO ASTRONAUTA");
    expect(html).not.toContain('class="panel');
    expect(html).not.toContain("leader-badge");
  });

  it("líder, retrato, nome, setor e tripulação são os mesmos depois de recarregar", () => {
    const first = render(diagnostic, "life_support");
    const second = render(JSON.parse(JSON.stringify(diagnostic)) as SessionState, "life_support");
    expect(second).toBe(first);
  });

  it("cadastro aceita de 1 a 7 pessoas dentro do aparelho do setor", () => {
    const html = render(to(createInitialSession("cadastro", admin.uid), "WARMUP"), "energy");
    expect(html).toContain("term term--energia");
    expect(html).toContain("Cadastre sua equipe");
    expect(html).toContain('min="1" max="7"');
    expect(html.match(/name-slots/g)).toHaveLength(1);
    expect(html.match(/<input required=""/g)).toHaveLength(4);
  });

  it.each([1, 5, 7])("equipe com %i pessoa(s): todas no seletor de missão e na contagem", (count) => {
    const state = toDiagnostic(seed({ biohabitat: count }));
    const html = render(state, "biohabitat");
    expect(html.match(/<option /g)).toHaveLength(count);
    expect(html).toContain(`${count}/7`);
    if (count === 7) {
      expect(html).toContain(">6. Tripulante 6 · pendente<");
      expect(html).toContain(">7. Tripulante 7 · pendente<");
    }
  });

  it("6º e 7º recebem missão e conseguem responder", () => {
    let state = toDiagnostic(seed({ communications: 7 }));
    for (const index of [6, 7]) {
      const participantId = `communications-p${index}`;
      const question = selectQuestion(state, "communications", participantId);
      expect(question).not.toBeNull();
      state = run(state, { type: "SUBMIT_RESPONSE", actor: team("communications"), attemptId: `p${index}`, missionId: question!.id, participantId, answer: String(question!.answer.value), correct: true, attemptNumber: 1, nowMs: clock++ });
      expect(hasCompletedRound(state, participantId, "DIAGNOSTIC")).toBe(true);
    }
  });

  it("missão pendente indica quem responde e mostra o enunciado e a resposta", () => {
    const html = render(diagnostic, "energy");
    const question = selectQuestion(diagnostic, "energy", "energy-p1")!;
    expect(html).toContain("Responde agora");
    expect(html).toContain("Líder energy");
    expect(html).toContain("a resposta é de <strong>Líder energy</strong>");
    expect(html).toContain("Pendente");
    expect(html).toContain("Enviar resposta");
    expect(html).toContain('role="timer"');
    expect(html).toContain(question.prompt.replaceAll("&", "&amp;").replaceAll("<", "&lt;").replaceAll(">", "&gt;").replaceAll('"', "&quot;"));
  });

  it("questão numérica oferece sinal negativo sem trocar o teclado do iPhone", () => {
    const html = render(diagnostic, "life_support");
    expect(html).toContain('inputMode="numeric"');
    expect(html).toContain('pattern="-?[0-9]*"');
    expect(html).toContain('aria-label="Usar resposta negativa"');
    expect(html).not.toContain('inputMode="decimal"');
  });

  it("resposta incorreta mostra a penalidade com explicação visual e textual", () => {
    const question = selectQuestion(diagnostic, "life_support", "life_support-p1")!;
    const state = run(diagnostic, { type: "SUBMIT_RESPONSE", actor: team("life_support"), attemptId: "erro-1", missionId: question.id, participantId: "life_support-p1", answer: "0", correct: false, attemptNumber: 1, nowMs: clock++ });
    const html = render(state, "life_support");
    expect(html).toContain("Recalcule com a equipe");
    expect(html).toContain("Penalidade aplicada");
    expect(html).toContain("Integridade do setor −3 · agora 97%");
    expect(html).toContain("Oxigênio −3");
    expect(html).toContain("Tempo da etapa −15 s");
    expect(html).toContain("Em revisão · Tentativa 2");
    expect(html).toContain("Tentar novamente · Tentativa 2");
    expect(html).toContain("feedback--bad");
    expect(html).toContain(question.hints[0]);
  });

  it("resposta correta conclui a missão e mostra o benefício", () => {
    const question = selectQuestion(diagnostic, "energy", "energy-p1")!;
    const state = run(diagnostic, { type: "SUBMIT_RESPONSE", actor: team("energy"), attemptId: "ok-1", missionId: question.id, participantId: "energy-p1", answer: String(question.answer.value), correct: true, attemptNumber: 1, nowMs: clock++ });
    const html = render(state, "energy");
    expect(html).toContain("Missão concluída");
    expect(html).toContain("Benefício aplicado");
    expect(html).toContain("Integridade do setor +3");
    expect(html).toContain("Energia +3");
    expect(html).toContain("feedback--ok");
    expect(html).toContain("mission-status--pendente");
    expect(html).toContain("1 de 4 questões encerradas");
    expect(html).toContain(renderToStaticMarkup(<MathText text={question.explanation} />));
  });

  it("tempo esgotado aparece como tal, com a penalidade registrada", () => {
    const question = selectQuestion(diagnostic, "biohabitat", "biohabitat-p1")!;
    const state = run(diagnostic, { type: "SUBMIT_RESPONSE", actor: team("biohabitat"), attemptId: "timeout-x", missionId: question.id, participantId: "biohabitat-p1", answer: null, correct: false, attemptNumber: 3, nowMs: clock++ });
    const html = render(state, "biohabitat");
    expect(html).toContain("Tempo esgotado");
    expect(html).toContain("Integridade do setor −5");
    expect(html).toContain("Tempo da etapa −30 s");
  });

  it("votação: tecla contextual, duas opções com estado anunciado e voto salvo", () => {
    let state = to(diagnostic, "PHI_CONTACT", "VOTING");
    let html = render(state, "communications");
    expect(html).toContain("Autorizar a entrada de Phi?");
    expect(html).toContain(">Voto<");
    expect(html.match(/aria-pressed="false"/g)!.length).toBeGreaterThanOrEqual(2);
    expect(html).toContain("Nenhum voto registrado");
    state = run(state, { type: "CAST_VOTE", actor: team("communications"), decision: "WELCOME", nowMs: clock++ });
    html = render(state, "communications");
    expect(html).toMatch(/class="vkey vkey--yes" aria-pressed="true"/);
    expect(html).toContain("Voto salvo: autorizar acoplamento");
  });

  it("Protocolo Hipátia aparece com tecla própria", () => {
    let state = to(diagnostic, "PHI_CONTACT", "VOTING");
    const decisions = { life_support: "WELCOME", energy: "WELCOME", biohabitat: "DENY", communications: "DENY" } as const;
    for (const sectorId of SECTOR_IDS) state = run(state, { type: "CAST_VOTE", actor: team(sectorId), decision: decisions[sectorId], nowMs: clock++ });
    state = run(state, { type: "RESOLVE_VOTE", actor: admin, nowMs: clock++ });
    expect(state.phase).toBe("HIPATIA");
    const html = render(state, "biohabitat");
    expect(html).toContain("Protocolo Hipátia ativado");
    expect(html).toContain(">Hipátia<");
  });

  it("contato com Phi e encerramento usam os textos existentes", () => {
    expect(render(to(diagnostic, "PHI_CONTACT"), "energy")).toContain("Transmissão externa");
    let state = to(diagnostic, "PHI_CONTACT", "VOTING");
    for (const sectorId of SECTOR_IDS) state = run(state, { type: "CAST_VOTE", actor: team(sectorId), decision: "DENY", nowMs: clock++ });
    state = run(state, { type: "RESOLVE_VOTE", actor: admin, nowMs: clock++ });
    state = to(state, "STABILIZATION", "INTEGRATION", "APPRECIATION", "RESULTS", "FINISHED");
    const html = render(state, "energy");
    expect(html).toContain("Missão encerrada");
    expect(html).toContain("A oficina terminou");
  });

  it("não revela a explicação da próxima missão quando o mesmo setor tem eventos narrativos consecutivos", () => {
    let state = to(diagnostic, "PHI_CONTACT", "VOTING");
    for (const sectorId of SECTOR_IDS) state = run(state, { type: "CAST_VOTE", actor: team(sectorId), decision: "WELCOME", nowMs: clock++ });
    state = run(state, { type: "RESOLVE_VOTE", actor: admin, nowMs: clock++ });

    const scan = activeNarrativeEvent(state)!;
    const scanResponder = eventResponder(state, scan)!;
    state = run(state, { type: "SUBMIT_RESPONSE", actor: team("biohabitat"), attemptId: "bio-scan-ok", missionId: scan.id, participantId: scanResponder, answer: "1", correct: true, attemptNumber: 1, nowMs: clock++ });
    state = to(state, "STABILIZATION");

    const quarantine = activeNarrativeEvent(state)!;
    const quarantineResponder = eventResponder(state, quarantine)!;
    state = run(state, { type: "SUBMIT_RESPONSE", actor: team("life_support"), attemptId: "quarantine-ok", missionId: quarantine.id, participantId: quarantineResponder, answer: "1", correct: true, attemptNumber: 1, nowMs: clock++ });

    const neutralize = activeNarrativeEvent(state)!;
    expect(neutralize.id).toBe("EVENT:BIO-NEUTRALIZE");
    const nextQuestion = narrativeEventQuestion(state, neutralize);
    const html = render(state, "biohabitat");
    expect(html).toContain("Neutralização biológica");
    expect(html).toContain(nextQuestion.prompt);
    expect(html).not.toContain(nextQuestion.explanation);
    expect(html).not.toContain("Contaminação em queda. Phi permanece não hostil e isolado.");
  });

  it("Pausa Pedagógica é um diálogo calmo no visor, sem aparência de erro, e congela os controles", () => {
    const state = run(diagnostic, { type: "PAUSE_GLOBAL", actor: admin, reason: "Mediação explica a razão da PG.", nowMs: clock++ });
    const html = render(state, "life_support");
    expect(html).toContain('role="dialog" aria-modal="true" aria-labelledby="pausa-titulo"');
    expect(html).toContain("Pausa Pedagógica");
    expect(html).toContain("Aguarde a mediação");
    expect(html).toContain("Mediação explica a razão da PG.");
    expect(html).toContain("Respostas em andamento foram preservadas");
    expect(html).toContain('class="crt__content" inert=""');
    expect(html).toContain('class="term__keys-wrap" inert=""');
    const dialog = html.slice(html.indexOf('class="crt-pause"'), html.indexOf('class="crt__fx"'));
    expect(dialog).not.toMatch(/erro|falha|travad|alerta/i);
    expect(html).not.toContain("pause-overlay");
  });

  it("estrutura acessível: abas, painel, cronômetros e chave de contraste", () => {
    const html = render(diagnostic, "biohabitat", DEVICE, { "hv:terminal:contraste": "alto" });
    expect(html).toContain('role="tablist" aria-label="Páginas do terminal"');
    expect(html.match(/role="tab"/g)).toHaveLength(4);
    expect(html).toContain('role="tab" class="term__key" aria-label="Missão" aria-selected="true" aria-controls="terminal-pagina" tabindex="0"');
    expect(html).toContain('aria-label="Equipe, 1 integrante"');
    expect(html.match(/tabindex="-1"/g)!.length).toBeGreaterThanOrEqual(3);
    expect(html).toContain('role="tabpanel" aria-labelledby="tecla-missao"');
    expect(html).toContain('data-contraste="alto"');
    expect(html).toMatch(/aria-pressed="true" aria-label="Alto contraste"><span class="term__switch-lever" aria-hidden="true"><\/span><span>Contraste<strong>ALTO/);
  });

  it("o celular começa mudo", () => {
    const html = render(diagnostic, "energy");
    expect(html).toContain("Som<strong>MUDO</strong>");
    expect(html).toContain('aria-label="Som do terminal: desligado"');
  });

  it("outro aparelho vê o terminal protegido; transferência pede vínculo", () => {
    expect(render(diagnostic, "energy", "outro-aparelho")).toContain("Setor já reivindicado");
    const prepared = run(diagnostic, { type: "PREPARE_DEVICE_TRANSFER", actor: admin, sectorId: "energy", participantId: "energy-p2", reason: "bateria", nowMs: clock++ });
    const html = render(prepared, "energy", "aparelho-novo");
    expect(html).toContain("Novo terminal aguardando vínculo");
    expect(html).toContain("Ativar este aparelho");
  });
});
