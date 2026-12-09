import { existsSync, readFileSync } from "node:fs";
import { resolve } from "node:path";

const required = [
  "VITE_FIREBASE_API_KEY",
  "VITE_FIREBASE_AUTH_DOMAIN",
  "VITE_FIREBASE_DATABASE_URL",
  "VITE_FIREBASE_PROJECT_ID",
  "VITE_FIREBASE_APP_ID",
];

const failures = [];
const warnings = [];
for (const key of required) {
  if (!process.env[key]?.trim()) failures.push(`variável ausente: ${key}`);
}
if (process.env.VITE_DATA_MODE !== "firebase") failures.push("VITE_DATA_MODE precisa ser firebase");

for (const file of ["firebase.json", "database.rules.json", "dist/index.html", "dist/sw.js"]) {
  if (!existsSync(resolve(file))) failures.push(`arquivo ausente: ${file}`);
}

if (existsSync("dist/index.html")) {
  const html = readFileSync("dist/index.html", "utf8");
  if (!html.includes("/assets/")) warnings.push("dist/index.html não referencia o bundle esperado em /assets/");
}
if (existsSync("database.rules.json")) {
  const rules = readFileSync("database.rules.json", "utf8");
  if (!rules.includes('".read": false') || !rules.includes('".write": false')) failures.push("as regras não começam fechadas por padrão");
}

console.log("\nHorizonte Vermelho · pré-voo Firebase\n");
if (warnings.length) warnings.forEach((item) => console.log(`AVISO  ${item}`));
if (failures.length) {
  failures.forEach((item) => console.error(`FALHA  ${item}`));
  console.error("\nPré-voo reprovado. Corrija os itens antes de publicar.");
  process.exit(1);
}
console.log("APROVADO  configuração, regras e build de produção estão presentes.");
console.log("Próximo passo: testar uma sessão real em quatro celulares antes do deploy definitivo.\n");
