#!/usr/bin/env node
/**
 * Ensaio destrutivo apenas para uma sessão inédita no Firebase de produção.
 * Simula Estação, Controle, quatro terminais setoriais e uma tentativa duplicada.
 */
import { mkdirSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import { launch, sleep } from "./lib/cdp.mjs";

const BASE = (process.argv[2] || "https://horizonte-vermelho-grupo-9.web.app").replace(/\/$/, "");
const OUT = "/Users/inovacao/Documents/OFICINA ALGEBRA P ENSINO/07_TESTES_E_ENSAIOS/ensaio_producao_firebase_2026-12-07";
const SID = `producao-${Date.now().toString(36)}`;
const reusableProfiles = (process.env.HV_E2E_PROFILES || "").split(",").map((item) => item.trim()).filter(Boolean);
const sectors = [
  ["life_support", "Suporte à Vida", 1],
  ["energy", "Energia", 2],
  ["biohabitat", "Biohabitat", 5],
  ["communications", "Comunicação e Navegação", 7],
];
mkdirSync(OUT, { recursive: true });

const results = [];
const check = (name, ok, detail = null) => {
  results.push({ name, ok: Boolean(ok), detail });
  console.log(`${ok ? "✓" : "✗"} ${name}${detail === null ? "" : ` · ${typeof detail === "string" ? detail : JSON.stringify(detail)}`}`);
};
const browsers = [];
const start = async (port) => {
  const browser = await launch(OUT, { port, profileDir: reusableProfiles[browsers.length] });
  browsers.push(browser);
  return browser;
};
const click = (page, label, scope = "document") => page.eval(`(() => {
  const root = ${scope};
  const button = [...root.querySelectorAll('button')].find((item) => item.textContent.trim() === ${JSON.stringify(label)});
  if (!button || button.disabled) return false;
  button.click();
  return true;
})()`);
const body = (page) => page.eval("document.body.innerText");
async function waitFor(page, expression, timeoutMs = 20_000) {
  const limit = Date.now() + timeoutMs;
  while (Date.now() < limit) {
    const value = await page.eval(expression);
    if (value) return value;
    await sleep(250);
  }
  return null;
}

try {
  const stationBrowser = await start(9831);
  const controlBrowser = await start(9832);
  const station = stationBrowser.page;
  const control = controlBrowser.page;
  await station.viewport(1920, 1080, 1);
  await control.viewport(390, 844, 1);

  await station.goto(`${BASE}/station/${SID}`, 3_000);
  check("Estação pública cria sessão real no Firebase", await waitFor(station, "!!document.querySelector('.station-pairing') && !!document.querySelector('.tv-stage')"));
  check("Estação gera o QR administrativo", await click(station, "Gerar QR do Controle"));
  const code = await waitFor(station, "document.querySelector('.station-pairing__code')?.textContent.trim() || null");
  check("Código administrativo tem seis caracteres", typeof code === "string" && code.length === 6, code);

  await control.goto(`${BASE}/control/${SID}#p=${code}`, 2_000);
  const controlDigits = await waitFor(control, "document.querySelector('.control-pairing__digits')?.textContent.trim() || null");
  const stationDigits = await waitFor(station, "document.querySelector('.station-pairing__request strong')?.textContent.trim() || null");
  check("Controle e Estação recebem os mesmos dígitos", controlDigits?.length === 3 && controlDigits === stationDigits, { stationDigits, controlDigits });
  if (!controlDigits || !stationDigits) {
    throw new Error(JSON.stringify({
      controlBody: (await body(control)).slice(0, 1_200),
      stationBody: (await body(station)).slice(0, 1_200),
      controlErrors: controlBrowser.errors,
      stationErrors: stationBrowser.errors,
    }));
  }
  check("Estação confirma exclusivamente o Controle", await click(station, "Confirmar aparelho"));
  check("Mesa administrativa aparece no celular", await waitFor(control, "!!document.querySelector('.admin-screen')"));

  check("Controle encerra a aula e abre o credenciamento", await click(control, "Encerrar a aula e abrir as orientações"));
  check("Estação muda para orientações e credenciamento", await waitFor(station, "/Orientações e credenciamento/.test(document.body.innerText)"));
  check("TV produz quatro QR Codes setoriais", (await waitFor(station, "document.querySelectorAll('.qr-card').length")) === 4);

  const teams = [];
  for (let index = 0; index < sectors.length; index += 1) {
    const [sectorId, sectorName, count] = sectors[index];
    const browser = await start(9840 + index);
    const page = browser.page;
    teams.push({ browser, page, sectorId, sectorName, count });
    await page.viewport(390, 844, 1);
    try {
      await page.goto(`${BASE}/team/${SID}/${sectorId}`, 2_000);
    } catch {
      // Em conexões frias o Chrome pode perder o evento load embora a navegação continue.
      await sleep(3_000);
    }
    const terminalOpened = await waitFor(page, "!!document.querySelector('form')", 45_000);
    check(`${sectorName}: QR abre o terminal correto`, terminalOpened);
    if (!terminalOpened) {
      throw new Error(JSON.stringify({
        sectorId,
        sectorBody: (await body(page)).slice(0, 1_500),
        sectorErrors: browser.errors,
      }));
    }
    const registered = await page.eval(`(() => {
      const setValue = (input, value) => {
        const setter = Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, 'value').set;
        setter.call(input, value);
        input.dispatchEvent(new Event('input', { bubbles: true }));
        input.dispatchEvent(new Event('change', { bubbles: true }));
      };
      setValue(document.querySelector('#quantidade'), ${JSON.stringify(String(count))});
      return true;
    })()`);
    check(`${sectorName}: quantidade ${count} aceita`, registered && await waitFor(page, `document.querySelectorAll('form input').length === ${count}`));
    const names = Array.from({ length: count }, (_, member) => `${sectorName.split(" ")[0]} ${member + 1}`);
    for (let member = 0; member < names.length; member += 1) {
      await page.eval(`(() => {
        const input = document.querySelectorAll('form input')[${member}];
        const setter = Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, 'value').set;
        setter.call(input, ${JSON.stringify(names[member])});
        input.dispatchEvent(new Event('input', { bubbles: true }));
        input.dispatchEvent(new Event('change', { bubbles: true }));
        return true;
      })()`);
      // Um intervalo curto reproduz a digitação humana e permite a cada atualização funcional
      // do vetor de nomes chegar ao próximo render antes do campo seguinte.
      await sleep(120);
    }
    await sleep(250);
    await page.eval("document.querySelector('form').requestSubmit(); true");
    const credentialed = await waitFor(page, "/CREDENCIAMENTO CONCLUÍDO|Aguardando instruções da Estação/i.test(document.body.innerText)", 30_000);
    check(`${sectorName}: equipe credenciada e liderança assumida`, credentialed);
    if (!credentialed) {
      throw new Error(JSON.stringify({
        sectorId,
        sectorBody: (await body(page)).slice(0, 1_500),
        sectorErrors: browser.errors,
      }));
    }
  }

  check("Controle recebe os 15 participantes dos quatro setores", await waitFor(control, "/15 participantes ativos/.test(document.body.innerText)", 30_000));

  const duplicateBrowser = await start(9850);
  const duplicate = duplicateBrowser.page;
  await duplicate.viewport(390, 844, 1);
  try {
    await duplicate.goto(`${BASE}/team/${SID}/energy`, 2_000);
  } catch {
    await sleep(3_000);
  }
  check("Segundo aparelho não toma o setor de Energia", await waitFor(duplicate, "/Setor já reivindicado/i.test(document.body.innerText)", 60_000));

  check("Controle inicia o prólogo após o credenciamento", await click(control, "Iniciar o prólogo dirigido da missão"));
  check("Prólogo aparece na TV pública", await waitFor(station, "!!document.querySelector('.opening-console')"));
  for (const { page, sectorName } of teams) {
    check(`${sectorName}: terminal recebe a abertura`, await waitFor(page, "/Abertura na tela principal/i.test(document.body.innerText)"));
  }
  check("Controle mostra os 15 astronautas no prólogo", await waitFor(control, "/15 astronautas/i.test(document.body.innerText)"));

  check("Controle avança manualmente o acontecimento", await click(control, "Próximo acontecimento"));
  check("TV avança para a cena 2", await waitFor(station, "document.querySelector('.opening-console')?.dataset.scene === 'prevista'"));
  for (const { page, sectorName } of teams) check(`${sectorName}: cena 2 sincronizada`, await waitFor(page, "/cena 2 de 10/i.test(document.body.innerText)"));

  await control.eval("window.confirm = () => true; true");
  const requestedSkip = await click(control, "Pular restante");
  const confirmedSkip = requestedSkip && await waitFor(control, "[...document.querySelectorAll('button')].some((item) => item.textContent.trim() === 'Pular abertura')") && await click(control, "Pular abertura");
  check("Controle pula o restante do prólogo para o diagnóstico", confirmedSkip);
  check("TV entra na Missão 1", await waitFor(station, "/Missão 1/i.test(document.body.innerText)", 20_000));
  for (const { page, sectorName } of teams) check(`${sectorName}: missão aparece no terminal`, await waitFor(page, "/Missão 1|MISSÃO ATIVA|Diagnóstico da base/i.test(document.body.innerText)", 20_000));

  const pauseAvailable = await waitFor(control, "[...document.querySelectorAll('button')].some((item) => item.textContent.trim() === 'Pausar tudo')");
  check("Controle pausa todas as superfícies durante a missão", pauseAvailable && await click(control, "Pausar tudo"));
  check("Pausa chega à TV", await waitFor(station, "!!document.querySelector('.tv-pause')"));
  for (const { page, sectorName } of teams) check(`${sectorName}: pausa sincronizada`, await waitFor(page, "!!document.querySelector('.crt-pause')"));
  const resumeAvailable = await waitFor(control, "[...document.querySelectorAll('button')].some((item) => item.textContent.trim() === 'Retomar')");
  check("Controle retoma todas as superfícies", resumeAvailable && await click(control, "Retomar"));
  check("Retomada chega à TV", await waitFor(station, "!document.querySelector('.tv-pause')"));

  await teams[3].page.reload(2_000);
  check("Recarregar o terminal roxo preserva liderança e missão", await waitFor(teams[3].page, "/Missão 1|MISSÃO ATIVA|Diagnóstico da base/i.test(document.body.innerText)", 20_000) && !/Setor já reivindicado/i.test(await body(teams[3].page)));
  await control.reload(2_000);
  check("Recarregar o Controle preserva o pareamento", await waitFor(control, "!!document.querySelector('.admin-screen')", 20_000));

  await station.shot("01_estacao_producao.png");
  await control.shot("02_controle_producao.png");
  for (let index = 0; index < teams.length; index += 1) await teams[index].page.shot(`03_terminal_${teams[index].sectorId}.png`);

  const errors = browsers.flatMap((browser) => browser.errors);
  check("Nenhuma superfície gerou erro de JavaScript", errors.length === 0, errors.slice(0, 10));
} catch (error) {
  check("Ensaio terminou sem exceção", false, String(error?.stack || error));
} finally {
  for (const browser of browsers) browser.chrome.kill();
  const passed = results.filter((item) => item.ok).length;
  writeFileSync(join(OUT, "resultado_ensaio_producao.json"), JSON.stringify({ quando: new Date().toISOString(), base: BASE, sessionId: SID, aprovados: passed, total: results.length, resultados: results }, null, 2));
  console.log(`\n${passed}/${results.length} verificações aprovadas · sessão ${SID}`);
  process.exitCode = passed === results.length ? 0 : 1;
}
