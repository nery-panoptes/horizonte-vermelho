import { readFileSync, writeFileSync } from "node:fs";
import { resolve } from "node:path";
import { describe, expect, it } from "vitest";
import { DATABASE_RULES_FILE, databaseRulesJson } from "../src/firebase/databaseRules";

const file = resolve(__dirname, "..", DATABASE_RULES_FILE);

describe("regras do Realtime Database", () => {
  it("o arquivo gravado é exatamente o que o gerador produz", () => {
    const generated = databaseRulesJson();
    // `npm run rules:generate` regrava o arquivo; o teste comum só compara.
    if (process.env.WRITE_DATABASE_RULES === "1") writeFileSync(file, generated);
    expect(readFileSync(file, "utf8")).toBe(generated);
  });

  it("nada é público e a sessão inteira só é lida pela Estação", () => {
    const rules = JSON.parse(databaseRulesJson()).rules;
    expect(rules[".read"]).toBe(false);
    expect(rules[".write"]).toBe(false);
    expect(rules.sessions[".read"]).toBeUndefined();
    expect(rules.sessions.$sid[".read"]).toContain("station/lease/ownerUid");
    expect(rules.sessions.$sid.pairing[".read"]).toBeUndefined();
    expect(rules.sessions.$sid.pairing.code[".read"]).toBeUndefined();
  });
});
