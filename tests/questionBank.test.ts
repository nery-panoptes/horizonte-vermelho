import { describe, expect, it } from "vitest";
import bank from "../dados/banco_questoes_v2.json";
import { evaluateAnswer, type Question } from "../src/app/questions";
import { auditBank, auditQuestion, type AuditableQuestion } from "../src/app/questionAudit";

const questions = bank.questions as unknown as Question[];
const byId = (id: string) => {
  const question = questions.find((item) => item.id === id);
  if (!question) throw new Error(`Questão ausente: ${id}`);
  return question;
};

describe("Questões D20 · somente inteiros", () => {
  const expected = { "SV-D20": 112, "EN-D20": 405, "BI-D20": 288, "CO-D20": 972 } as const;

  it("usa apenas razões, termos e respostas inteiros", () => {
    for (const [id, answer] of Object.entries(expected)) {
      const question = byId(id);
      expect(question.responseType).toBe("number");
      expect(question.answer.value).toBe(answer);
      expect(question.answer.tolerance).toBe(0);
      expect(question.prompt).not.toContain("/");
      expect(Number.isInteger(question.answer.value)).toBe(true);
      expect(evaluateAnswer(question, String(answer))).toBe(true);
    }
  });

  it("mantém reconstrução e variação total com respostas inteiras", () => {
    expect(byId("EN-D04").prompt).toContain("16, 32, 64");
    expect(byId("EN-D04").answer.value).toBe(8);
    expect(evaluateAnswer(byId("EN-D04"), "8")).toBe(true);
    expect(byId("EN-D18").answer.value).toBe(-66);
    expect(evaluateAnswer(byId("EN-D18"), "-66")).toBe(true);
  });
});

describe("nenhum resíduo de ponto flutuante", () => {
  it("nenhuma resposta, saída ou texto do banco contém cauda binária", () => {
    const serialized = JSON.stringify(bank);
    expect(serialized).not.toMatch(/0\.9999999|8\.999999|2\.999999|\.0000000[1-9]/);
    expect(serialized).not.toMatch(/\d\.\d{7,}/);
    for (const question of questions) {
      if (typeof question.answer.value === "number") expect(Number.isFinite(question.answer.value)).toBe(true);
    }
  });

  it("respostas inteiras são aceitas pelo valor inteiro em todas as questões numéricas", () => {
    for (const question of questions.filter((item) => item.responseType === "number")) {
      const value = question.answer.value as number;
      expect(evaluateAnswer(question, String(value).replace(".", ","))).toBe(true);
    }
  });

  it("aceita pelo sinal correto todas as respostas negativas do banco", () => {
    const negatives = questions.filter((question) => question.responseType === "number" && Number(question.answer.value) < 0);
    expect(negatives.map((question) => question.id)).toEqual([
      "SV-D08", "SV-D18", "EN-D08", "EN-D18", "BI-D08", "BI-D18", "CO-D08", "CO-D18", "SV-A2", "SV-B2",
    ]);
    for (const question of negatives) {
      expect(evaluateAnswer(question, String(question.answer.value))).toBe(true);
      expect(evaluateAnswer(question, String(Math.abs(Number(question.answer.value))))).toBe(false);
    }
  });
});

describe("modelos visíveis no enunciado", () => {
  it("EN-A4 mostra aₙ = 2 · 3^(n − 1) e aceita 18", () => {
    const question = byId("EN-A4");
    expect(question.prompt).toContain("aₙ = 2 · 3^(n − 1)");
    expect(question.formulaSpoken).toContain("2 vezes 3 elevado a");
    expect(evaluateAnswer(question, "18")).toBe(true);
    expect(evaluateAnswer(question, "12")).toBe(false);
  });

  it("CO-A4 mostra aₙ = 2 · 3^(n − 1) e aceita 162", () => {
    const question = byId("CO-A4");
    expect(question.prompt).toContain("aₙ = 2 · 3^(n − 1)");
    expect(question.formulaSpoken).toContain("2 vezes 3 elevado a");
    expect(evaluateAnswer(question, "162")).toBe(true);
    expect(evaluateAnswer(question, "81")).toBe(false);
  });

  it("as oito questões de saída para o Escudo Helios mostram o modelo antes da explicação", () => {
    const outputs = questions.filter((question) => question.topic === "branch_nth");
    expect(outputs.map((question) => question.id).sort()).toEqual(["BI-A4", "BI-B4", "CO-A4", "CO-B4", "EN-A4", "EN-B4", "SV-A4", "SV-B4"]);
    for (const question of outputs) {
      expect(question.prompt).toMatch(/aₙ = [^,]+n − 1/);
      expect(question.formulaSpoken).toMatch(/^Leitura do modelo: a índice n é igual a/);
    }
  });

  it("a auditoria identifica enunciado que cita modelo ausente", () => {
    const hidden: AuditableQuestion = {
      id: "TESTE-1", responseType: "number", prompt: "O tradutor dobra os blocos. Usando o modelo, calcule o 4º termo.",
      answer: { value: 40, tolerance: 0 }, explanation: "O modelo era 5·2^(n-1).", hints: ["a", "b"],
    };
    expect(auditQuestion(hidden)).toEqual(["TESTE-1: o enunciado cita um modelo ou dados que não aparecem na tela"]);
    expect(auditQuestion({ ...hidden, prompt: "Usando o modelo aₙ = 5 · 2^(n − 1), calcule o 4º termo." })).toEqual([]);
    expect(auditQuestion({ ...hidden, prompt: "Considere a sequência 5, 10, 20. Calcule o 4º termo." })).toEqual([]);
    expect(auditQuestion({ ...hidden, prompt: "De acordo com a fórmula, calcule o 4º termo." })).toHaveLength(1);
    expect(auditQuestion({ ...hidden, prompt: "Usando os dados acima, calcule o 4º termo." })).toHaveLength(1);
  });

  it("a auditoria identifica resíduo binário e tolerância zero em cálculo decimal", () => {
    const noisy: AuditableQuestion = {
      id: "TESTE-2", responseType: "number", prompt: "Multiplique 243 por 1/3 cinco vezes.",
      answer: { value: 0.9999999999999997, tolerance: 0 }, explanation: "243·0.3333333333333333^5=0.9999999999999997.", hints: ["a", "b"],
    };
    const issues = auditQuestion(noisy);
    expect(issues.some((issue) => issue.includes("answer.value"))).toBe(true);
    expect(issues.some((issue) => issue.includes("explanation"))).toBe(true);
    expect(issues.some((issue) => issue.includes("tolerância 0"))).toBe(true);
  });
});

describe("integridade do banco", () => {
  it("mantém 142 questões válidas, com IDs únicos e auditoria limpa", () => {
    expect(questions).toHaveLength(142);
    expect(bank.metadata.count).toBe(142);
    expect(new Set(questions.map((question) => question.id)).size).toBe(142);
    expect(auditBank(questions as unknown as AuditableQuestion[])).toEqual([]);
  });

  it("preserva as saídas das duas ramificações", () => {
    const order = ["life_support", "energy", "biohabitat", "communications"];
    const outputs = (phase: string) => (bank.questions as Array<{ phase: string; sector: string; outputValue: number | null }>)
      .filter((question) => question.phase === phase && question.outputValue !== null)
      .sort((a, b) => order.indexOf(a.sector) - order.indexOf(b.sector))
      .map((question) => question.outputValue);
    expect(outputs("branch_welcome")).toEqual([6, 18, 54, 162]);
    expect(outputs("branch_deny")).toEqual([17, 29, 41, 53]);
  });

  it("usa apenas números inteiros ou múltipla escolha", () => {
    expect(new Set(questions.map((question) => question.responseType))).toEqual(new Set(["number", "choice"]));
    for (const question of questions.filter((item) => item.responseType === "number")) {
      expect(Number.isInteger(question.answer.value)).toBe(true);
      expect(question.answer.tolerance).toBe(0);
    }
  });

  it("elimina o nível 1 das missões setoriais e amplia os tipos de raciocínio", () => {
    const diagnostics = questions.filter((question) => question.phase === "diagnostic");
    expect(diagnostics.filter((question) => question.difficulty === 1)).toEqual([]);
    expect(new Set(diagnostics.map((question) => question.topic)).size).toBeGreaterThanOrEqual(18);
    expect(diagnostics.some((question) => question.topic === "two_stage_correction")).toBe(true);
    expect(diagnostics.some((question) => question.topic === "integrated_comparison")).toBe(true);
  });

  it("concede 30 segundos extras às questões de raciocínio multietapas", () => {
    const extendedTopics = new Set([
      "pa_two_missing", "pg_two_missing", "pg_gain", "compare_models", "pa_threshold", "pg_threshold",
      "pa_inverse", "pa_total_variation", "two_stage_correction", "integrated_comparison",
      "shared_cycle", "shared_capacity", "shared_safe_cycles",
    ]);
    const extended = questions.filter((question) => extendedTopics.has(question.topic));
    expect(extended).toHaveLength(43);
    expect(extended.every((question) => question.timeSeconds === 150)).toBe(true);
    expect(byId("SV-D06").timeSeconds).toBe(150);
    expect(byId("SV-D07").timeSeconds).toBe(150);
  });

  it("não contém respostas abertas dependentes de mediação", () => {
    expect(questions.filter((question) => question.responseType === "mediator")).toEqual([]);
    for (const id of ["AQ-001", "AQ-009", "AQ-012", "SV-D16", "EN-D16", "BI-D16", "CO-D16", "IN-007", "IN-008"]) {
      const question = byId(id);
      expect(question.responseType).toBe("choice");
      expect(question.options).toContain(question.answer.value);
    }
  });

  it("contextualiza todas as 116 questões setoriais com sistemas do setor", () => {
    const vocabulary: Record<string, RegExp> = {
      life_support: /suporte à vida|purificador|oxigênio|filtro|cartucho|pressão|pureza|quarentena/i,
      energy: /energia|solar|bateria|conversor|célula|eficiência|microrrede|módulo|esterilização/i,
      biohabitat: /biohabitat|bandeja|água|alga|esporo|marcador|muda|neutralizador|contaminação/i,
      communications: /comunicação|navegação|antena|sinal|pacote|erro|código|telemetria|tradutor|radar/i,
    };
    const sectorQuestions = questions.filter((question) => question.sector !== "all");
    expect(sectorQuestions).toHaveLength(116);
    for (const question of sectorQuestions) expect(question.prompt).toMatch(vocabulary[question.sector]);
  });
});
