#!/usr/bin/env node
import { mkdirSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import { launch, sleep } from "./lib/cdp.mjs";

const BASE = (process.argv[2] || "http://localhost:5174").replace(/\/$/, "");
const OUT = join(process.cwd(), "tmp", "ensaio_navegacao_mapa");
mkdirSync(OUT, { recursive: true });
const SID = `map-nav-${Date.now().toString(36)}`;
const PORT = 9400 + Math.floor(Math.random() * 300);
const results = [];
const check = (name, ok, detail = null) => {
  results.push({ name, ok: Boolean(ok), detail });
  console.log(`${ok ? "✓" : "✗"} ${name}${detail === null ? "" : ` · ${JSON.stringify(detail)}`}`);
};
const stationBrowser = await launch(OUT, { port: PORT });
const controlBrowser = await launch(OUT, { port: PORT + 1 });
const station = stationBrowser.page;
const control = controlBrowser.page;
const clickText = (page, text) => page.eval(`(() => { const button = [...document.querySelectorAll("button")].find((item) => item.textContent.trim() === ${JSON.stringify(text)}); if (!button || button.disabled) return false; button.click(); return true; })()`);
async function waitFor(page, expression, timeoutMs = 10_000) {
  const limit = Date.now() + timeoutMs;
  while (Date.now() < limit) {
    const value = await page.eval(expression);
    if (value) return value;
    await sleep(150);
  }
  return null;
}

try {
  await station.viewport(1920, 1080, 1);
  await station.goto(`${BASE}/station/${SID}`, 2_000);
  await waitFor(station, "!!document.querySelector('.station-pairing') && !!document.querySelector('.tv-stage')", 12_000);
  check("Estação abre o pareamento", await clickText(station, "Gerar QR do Controle"));
  const code = await waitFor(station, "document.querySelector('.station-pairing__code')?.textContent.trim() || null");
  await control.viewport(390, 844, 1);
  await control.goto(`${BASE}/control/${SID}#p=${code}`, 2_000);
  check("Controle solicita pareamento", await waitFor(station, "!!document.querySelector('.station-pairing__request')"));
  check("Estação confirma o Controle", await clickText(station, "Confirmar aparelho"));
  await waitFor(station, "!document.querySelector('.station-pairing')");
  await clickText(station, "Ativar áudio e entrar em tela cheia");
  check("Mapa fica livre para interação", await waitFor(station, "!!document.querySelector('.hv-map') && !document.querySelector('.station-pairing') && !document.querySelector('.audio-gate')"));

  const initial = await station.eval("document.querySelector('.map-navigation output')?.textContent.trim()");
  check("Mapa começa em 100%", initial === "100%", initial);

  await station.send("Input.dispatchMouseEvent", { type: "mouseWheel", x: 960, y: 540, deltaX: 0, deltaY: -520 });
  await sleep(300);
  const afterWheel = await station.eval("({ zoom: document.querySelector('.map-navigation output')?.textContent.trim(), transform: document.querySelector('.cam')?.style.transform })");
  check("Rodinha aumenta o zoom", parseInt(afterWheel.zoom, 10) > 100, afterWheel);

  await station.mouse("mouseMoved", 960, 540);
  await station.mouse("mousePressed", 960, 540);
  await station.mouse("mouseMoved", 1120, 620);
  await station.mouse("mouseReleased", 1120, 620);
  await sleep(250);
  const afterDrag = await station.eval("({ transform: document.querySelector('.cam')?.style.transform, focused: !!document.querySelector('.focus-panel') })");
  check("Segurar e arrastar desloca o mapa", afterDrag.transform !== afterWheel.transform, { before: afterWheel.transform, after: afterDrag.transform });
  check("Arrasto não abre uma sala por acidente", !afterDrag.focused);

  check("Botão Visão geral responde", await clickText(station, "Visão geral"));
  const reset = await waitFor(station, "document.querySelector('.map-navigation output')?.textContent.trim() === '100%' && document.querySelector('.cam')?.style.transform.includes('translate(0px, 0px) scale(1)')");
  check("Visão geral restaura 100% e a posição inicial", reset);
  check("Botão de zoom também funciona", await station.eval("document.querySelector('button[aria-label=\"Aumentar zoom\"]')?.click(); true") && await waitFor(station, "parseInt(document.querySelector('.map-navigation output')?.textContent, 10) > 100"));
  await station.shot("navegacao_mapa.png");
  const errors = [...stationBrowser.errors, ...controlBrowser.errors];
  check("Navegação não gera erro de JavaScript", errors.length === 0, errors.slice(0, 5));
} catch (error) {
  check("Ensaio termina sem exceção", false, String(error?.stack || error));
} finally {
  stationBrowser.chrome.kill();
  controlBrowser.chrome.kill();
  const passed = results.filter((item) => item.ok).length;
  writeFileSync(join(OUT, "resultado.json"), JSON.stringify({ base: BASE, sessionId: SID, passed, total: results.length, results }, null, 2));
  console.log(`\n${passed}/${results.length} verificações aprovadas`);
  process.exitCode = passed === results.length ? 0 : 1;
}
