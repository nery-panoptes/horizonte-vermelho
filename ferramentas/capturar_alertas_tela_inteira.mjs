#!/usr/bin/env node
/**
 * Captura a galeria dos alertas cinematográficos da TV usando o mapa e o domínio reais.
 *
 * Uso:
 *   node ferramentas/capturar_alertas_tela_inteira.mjs http://localhost:4173 /caminho/saida
 */
import { mkdirSync, writeFileSync } from "node:fs";
import { resolve } from "node:path";
import { launch, sleep } from "../tests/e2e/lib/cdp.mjs";
import { seedSession } from "../tests/e2e/lib/mapa_seed.mjs";

const BASE = (process.argv[2] || "http://localhost:4173").replace(/\/$/, "");
const OUT = resolve(process.argv[3] || "../07_TESTES_E_ENSAIOS/galeria_alertas_tela_inteira");
mkdirSync(OUT, { recursive: true });

const COMMON = ["EVENT:COMMS-RADAR", "EVENT:COMMS-TRANSLATE"];
const WELCOME = [
  "EVENT:BIO-SCAN",
  "EVENT:LIFE-QUARANTINE",
  "EVENT:BIO-NEUTRALIZE",
  "EVENT:ENERGY-PHI",
  "EVENT:ENERGY-SHIELD",
  "EVENT:LIFE-FILTER",
];
const DENY = [
  "EVENT:BIO-IMPACT",
  "EVENT:LIFE-BREACH",
  "EVENT:ENERGY-REROUTE",
  "EVENT:BIO-DECON",
  "EVENT:LIFE-OXYGEN",
  "EVENT:ENERGY-SHIELD-DENY",
];

const alerts = [
  { file: "01_diagnosticos_concluidos.png", label: "Diagnósticos concluídos", seedPhase: "CONTACT_ARMED", phase: "DIAGNOSTIC", diagnosticsReady: true },
  { file: "02_radar_nave_nao_identificada.png", label: "Radar detecta nave não identificada", seedPhase: "CONTACT_ARMED", phase: "CONTACT_ARMED" },
  { file: "03_mensagem_desconhecida.png", label: "Mensagem desconhecida recebida", seedPhase: "PHI_CONTACT", phase: "PHI_CONTACT", completed: COMMON.slice(0, 1) },
  { file: "04_leitura_publica_phi.png", label: "Setor roxo lê o comunicado de Phi", seedPhase: "PHI_CONTACT", phase: "PHI_CONTACT", completed: COMMON },
  { file: "05_votacao_aberta.png", label: "Votação dos setores aberta", seedPhase: "VOTING", phase: "VOTING", completed: COMMON },
  { file: "06_protocolo_hipatia.png", label: "Protocolo Hipátia ativado", seedPhase: "HIPATIA", phase: "HIPATIA", completed: COMMON },
  { file: "07_contaminacao_extraterrestre.png", label: "Contaminação extraterrestre detectada", seedPhase: "PHI_WELCOMED", phase: "PHI_WELCOMED", branch: "phi_welcomed", completed: COMMON },
  { file: "08_suporte_sela_doca.png", label: "Suporte à Vida sela a doca", seedPhase: "STABILIZATION", phase: "STABILIZATION", branch: "phi_welcomed", completed: [...COMMON, ...WELCOME.slice(0, 1)] },
  { file: "09_biohabitat_neutraliza_ambiente.png", label: "Biohabitat neutraliza o ambiente", seedPhase: "STABILIZATION", phase: "STABILIZATION", branch: "phi_welcomed", completed: [...COMMON, ...WELCOME.slice(0, 2)] },
  { file: "10_energia_decodifica_phi.png", label: "Energia decodifica o módulo de Phi", seedPhase: "STABILIZATION", phase: "STABILIZATION", branch: "phi_welcomed", completed: [...COMMON, ...WELCOME.slice(0, 3)] },
  { file: "11_energia_conecta_helios.png", label: "Energia conecta o módulo ao Helios", seedPhase: "STABILIZATION", phase: "STABILIZATION", branch: "phi_welcomed", completed: [...COMMON, ...WELCOME.slice(0, 4)] },
  { file: "12_suporte_limpa_dutos.png", label: "Suporte à Vida limpa os dutos", seedPhase: "STABILIZATION", phase: "STABILIZATION", branch: "phi_welcomed", completed: [...COMMON, ...WELCOME.slice(0, 5)] },
  { file: "13_biohabitat_analisa_residuos.png", label: "Biohabitat analisa resíduos externos", seedPhase: "PHI_DENIED", phase: "PHI_DENIED", branch: "phi_denied", completed: COMMON },
  { file: "14_suporte_contem_atmosfera.png", label: "Suporte à Vida contém a perda de atmosfera", seedPhase: "PHI_DENIED", phase: "STABILIZATION", branch: "phi_denied", completed: [...COMMON, ...DENY.slice(0, 1)] },
  { file: "15_energia_redireciona_rede.png", label: "Energia redireciona a rede", seedPhase: "PHI_DENIED", phase: "STABILIZATION", branch: "phi_denied", completed: [...COMMON, ...DENY.slice(0, 2)] },
  { file: "16_biohabitat_descontamina_doca.png", label: "Biohabitat descontamina a doca", seedPhase: "PHI_DENIED", phase: "STABILIZATION", branch: "phi_denied", completed: [...COMMON, ...DENY.slice(0, 3)] },
  { file: "17_suporte_recupera_oxigenio.png", label: "Suporte à Vida recupera o oxigênio", seedPhase: "PHI_DENIED", phase: "STABILIZATION", branch: "phi_denied", completed: [...COMMON, ...DENY.slice(0, 4)] },
  { file: "18_energia_reativa_escudo.png", label: "Energia reativa o Escudo Helios", seedPhase: "PHI_DENIED", phase: "STABILIZATION", branch: "phi_denied", completed: [...COMMON, ...DENY.slice(0, 5)] },
];

async function prepareAlert(cfg) {
  const D = await import("/src/domain/index.ts");
  const sectors = {
    "EVENT:COMMS-RADAR": "communications",
    "EVENT:COMMS-TRANSLATE": "communications",
    "EVENT:BIO-SCAN": "biohabitat",
    "EVENT:LIFE-QUARANTINE": "life_support",
    "EVENT:BIO-NEUTRALIZE": "biohabitat",
    "EVENT:ENERGY-PHI": "energy",
    "EVENT:ENERGY-SHIELD": "energy",
    "EVENT:LIFE-FILTER": "life_support",
    "EVENT:BIO-IMPACT": "biohabitat",
    "EVENT:LIFE-BREACH": "life_support",
    "EVENT:ENERGY-REROUTE": "energy",
    "EVENT:BIO-DECON": "biohabitat",
    "EVENT:LIFE-OXYGEN": "life_support",
    "EVENT:ENERGY-SHIELD-DENY": "energy",
  };
  const key = `hv:session:${cfg.sid}`;
  const state = JSON.parse(localStorage.getItem(key));
  state.phase = cfg.phase;
  if (cfg.branch) state.branch = cfg.branch;
  if (cfg.diagnosticsReady) {
    for (const sectorId of D.SECTOR_IDS) state.sectors[sectorId].diagnosticComplete = true;
  }
  state.responses = {};
  for (const [index, missionId] of (cfg.completed || []).entries()) {
    const sectorId = sectors[missionId];
    state.responses[`galeria-${index}`] = {
      attemptId: `galeria-${index}`,
      missionId,
      phase: state.phase,
      sectorId,
      participantId: `${sectorId}-p1`,
      answer: 1,
      correct: true,
      attemptNumber: 1,
      submittedAtMs: Date.now() - 5_000,
      integrityDelta: 0,
      timeDeltaMs: 0,
    };
  }
  state.clock = {
    ...state.clock,
    status: ["DIAGNOSTIC", "CONTACT_ARMED", "PHI_CONTACT", "VOTING", "HIPATIA"].includes(state.phase) ? "paused" : "running",
    startedAtMs: Date.now(),
  };
  state.version += 1;
  localStorage.setItem(key, JSON.stringify(state));
  return { phase: state.phase, branch: state.branch };
}

const { chrome, page, errors } = await launch(OUT);
const FULL = { life_support: 2, energy: 2, biohabitat: 2, communications: 2 };
const manifest = [];

try {
  await page.viewport(1920, 1080, 1);
  for (let index = 0; index < alerts.length; index += 1) {
    const cfg = alerts[index];
    const sid = `galeria-alerta-${index + 1}`;
    await page.goto(`${BASE}/`, 100);
    await page.eval(`(${seedSession.toString()})(${JSON.stringify({ sid, phase: cfg.seedPhase, counts: FULL })})`);
    await page.eval(`(${prepareAlert.toString()})(${JSON.stringify({ ...cfg, sid })})`);
    await page.goto(`${BASE}/display/${sid}`, 180);
    await page.eval(`([...document.querySelectorAll('button')].find((button) => /somente com legendas|sem áudio/i.test(button.textContent || ''))?.click(), true)`);
    let opacity = "0";
    for (let attempt = 0; attempt < 20 && Number(opacity) < 0.92; attempt += 1) {
      await sleep(120);
      opacity = await page.eval(`getComputedStyle(document.querySelector('.story-spotlight')).opacity`);
    }
    const title = await page.eval(`document.querySelector('.story-spotlight h2')?.textContent?.trim() || null`);
    if (!title || Number(opacity) < 0.7) throw new Error(`Alerta ${cfg.file} não apareceu corretamente: título=${title}, opacidade=${opacity}`);
    await page.shot(cfg.file);
    manifest.push({ ...cfg, title, opacity });
    console.log(`✓ ${String(index + 1).padStart(2, "0")} · ${title}`);
  }
  if (errors.length) throw new Error(`Erros no navegador: ${errors.join(" | ")}`);
  writeFileSync(resolve(OUT, "manifesto_alertas.json"), `${JSON.stringify(manifest, null, 2)}\n`);
  console.log(`\nGaleria capturada em ${OUT}`);
} finally {
  chrome.kill();
}
