#!/usr/bin/env node
/** Ensaio focado nas transições visuais do prólogo dirigido, sobre o domínio real. */
import { mkdirSync, writeFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import { launch, sleep } from "./lib/cdp.mjs";
import { liveCommands, seedSession } from "./lib/mapa_seed.mjs";

const BASE = (process.argv[2] || "http://localhost:5174").replace(/\/$/, "");
const OUT = join(dirname(fileURLToPath(import.meta.url)), "../../../07_TESTES_E_ENSAIOS/capturas_abertura_dirigida");
mkdirSync(OUT, { recursive: true });
const SID = `abertura-dirigida-${Date.now().toString(36)}`;
const results = [];
const check = (name, ok, detail = null) => {
  results.push({ name, ok: Boolean(ok), detail });
  console.log(`${ok ? "✓" : "✗"} ${name}${detail === null ? "" : ` · ${JSON.stringify(detail)}`}`);
};

const browser = await launch(OUT, { port: 9821 });
const tv = browser.page;
async function waitFor(expression, timeoutMs = 10_000) {
  const limit = Date.now() + timeoutMs;
  while (Date.now() < limit) {
    const value = await tv.eval(expression);
    if (value) return value;
    await sleep(50);
  }
  return null;
}
const live = (commands) => tv.eval(`(${liveCommands.toString()})(${JSON.stringify(SID)}, ${JSON.stringify(commands)})`);
const advance = (elapsedMs) => live([{ type: "SET_OPENING_SCENE", actor: "admin", runId: "@atual", elapsedMs }]);
const held = (scene) => waitFor(`document.querySelector('.opening-console')?.dataset.scene === ${JSON.stringify(scene)}`, 9_000);

try {
  await tv.viewport(1920, 1080, 1);
  await tv.goto(`${BASE}/`, 300);
  await tv.eval(`(${seedSession.toString()})(${JSON.stringify({ sid: SID, phase: "WARMUP", counts: { life_support: 2, energy: 2, biohabitat: 2, communications: 2 } })})`);
  await tv.goto(`${BASE}/display/${SID}`, 800);
  await tv.eval(`([...document.querySelectorAll('button')].find((b) => /ativar áudio e entrar em tela cheia/i.test(b.textContent))?.click(), true)`);
  check("Áudio da TV é liberado pelo gesto local", await waitFor("window.__hvAudio?.snapshot().status === 'running'", 12_000));

  await live([{ type: "START_DIRECTED_OPENING", actor: "admin" }]);
  check("TV abre a primeira cena sobre o mapa", await waitFor("document.querySelector('.opening-console')?.dataset.scene === 'normalidade'"));

  await advance(9_000);
  check("Cena 2 congela depois de uma transição", await held("prevista"));
  await advance(19_500);
  check("Alerta visual da anomalia aparece", await waitFor("!!document.querySelector('.opening-alert-frame')", 5_000));
  check("Cena 3 congela para a leitura", await held("anomalia"));

  await advance(30_000);
  check("Onda precursora atravessa o mapa", await waitFor("!!document.querySelector('.opening-precursor')", 2_000));
  check("Clarão do impacto aparece", await waitFor("!!document.querySelector('.opening-flash')", 6_000));
  await tv.shot("01_onda_e_impacto.png");
  check("Cena 4 congela depois do clarão", await held("impacto"));

  await advance(42_000);
  let maxFailed = 0;
  let sawSparks = false;
  const cascadeLimit = Date.now() + 7_000;
  while (Date.now() < cascadeLimit) {
    maxFailed = Math.max(maxFailed, await tv.eval("document.querySelectorAll('.opening-cascade').length"));
    sawSparks ||= Boolean(await tv.eval("!!document.querySelector('.layer-opening .sparks')"));
    if (maxFailed >= 4 && sawSparks) break;
    await sleep(50);
  }
  check("Quatro setores apagam em cascata", maxFailed >= 4, { maxFailed });
  check("Faíscas aparecem durante a pane", sawSparks);
  await waitFor("[...window.__hvAudio.playedKeys].some((key) => key.endsWith(':falha'))", 2_000);
  const openingAudioKeys = await tv.eval("[...window.__hvAudio.playedKeys].filter((key) => key.includes(':abertura:'))");
  check("Alarmes, impacto e pane foram enviados ao motor de áudio", openingAudioKeys.length >= 4, openingAudioKeys);
  await tv.shot("02_falha_em_cascata.png");
  check("Religamento parcial encerra a pane visual", await held("cascata"));

  await advance(45_500); check("Cena 6: Escudo indisponível", await held("escudo"));
  await advance(53_500); check("Cena 7: Frente principal a caminho", await held("calculo"));
  await advance(62_500); check("Cena 8: Contagem regressiva", await held("contagem"));

  await advance(78_000);
  let maxRunning = 0;
  const runLimit = Date.now() + 8_000;
  while (Date.now() < runLimit) {
    maxRunning = Math.max(maxRunning, await tv.eval("document.querySelectorAll('.astro--run').length"));
    if (maxRunning > 0) break;
    await sleep(50);
  }
  check("Astronautas correm para os postos", maxRunning > 0, { maxRunning });
  await tv.shot("03_corrida_aos_postos.png");
  check("Cena 9 congela com a tripulação nos postos", await held("corrida"));
  check("Cards entram com transição em vez de corte seco", await tv.eval("getComputedStyle(document.querySelector('.opening-console__content')).animationName === 'opening-card-enter'"));
  check("Nenhum erro de JavaScript", browser.errors.length === 0, browser.errors.slice(0, 5));
} catch (error) {
  check("Ensaio termina sem exceção", false, String(error?.stack || error));
} finally {
  browser.chrome.kill();
  const passed = results.filter((item) => item.ok).length;
  writeFileSync(join(OUT, "resultado_ensaio.json"), JSON.stringify({ quando: new Date().toISOString(), base: BASE, sessionId: SID, aprovados: passed, total: results.length, resultados: results }, null, 2));
  console.log(`\n${passed}/${results.length} verificações aprovadas`);
  process.exitCode = passed === results.length ? 0 : 1;
}
