#!/usr/bin/env node
/**
 * Ensaio integral do Modo Estação: Mac/TV, Controle no celular e terminal de equipe usam
 * identidades anônimas separadas contra os emuladores de Auth e Realtime Database.
 *
 * Pré-requisitos:
 *   firebase emulators:start --only auth,database --project demo-horizonte-vermelho
 *   VITE_DATA_MODE=firebase VITE_FIREBASE_AUTH_EMULATOR_HOST=127.0.0.1:9099 \
 *   VITE_FIREBASE_DATABASE_EMULATOR_HOST=127.0.0.1:9000 npm run dev -- --port 5174
 */
import { mkdirSync, writeFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import { launch, sleep } from "./lib/cdp.mjs";

const BASE = (process.argv[2] || "http://localhost:5174").replace(/\/$/, "");
const HERE = dirname(fileURLToPath(import.meta.url));
const OUT = join(HERE, "../../../07_TESTES_E_ENSAIOS/capturas_modo_estacao");
mkdirSync(OUT, { recursive: true });
const SID = `estacao-${Date.now().toString(36)}`;
const results = [];
const check = (name, ok, detail = null) => {
  results.push({ name, ok: Boolean(ok), detail });
  console.log(`${ok ? "✓" : "✗"} ${name}${detail === null ? "" : ` · ${typeof detail === "string" ? detail : JSON.stringify(detail)}`}`);
};

const stationBrowser = await launch(OUT, { port: 9811 });
const controlBrowser = await launch(OUT, { port: 9812 });
const teamBrowser = await launch(OUT, { port: 9813 });
const station = stationBrowser.page;
const control = controlBrowser.page;
const team = teamBrowser.page;

const click = (page, text, scope = "document") => page.eval(`(() => { const root = ${scope}; const button = [...root.querySelectorAll('button')].find((item) => item.textContent.trim() === ${JSON.stringify(text)}); if (!button || button.disabled) return false; button.click(); return true; })()`);
const body = (page) => page.eval("document.body.innerText");
async function waitFor(page, expression, timeoutMs = 12_000) {
  const limit = Date.now() + timeoutMs;
  while (Date.now() < limit) {
    const value = await page.eval(expression);
    if (value) return value;
    await sleep(200);
  }
  return null;
}

try {
  await station.viewport(1920, 1080, 1);
  await station.goto(`${BASE}/station/${SID}`, 2_500);
  const stationReady = await waitFor(station, "!!document.querySelector('.station-pairing') && !!document.querySelector('.tv-stage')", 8_000);
  check("Estação cria a sessão e mostra o pareamento sobre a TV", stationReady);
  check("Estação oferece ativação local do áudio", (await station.eval("[...document.querySelectorAll('button')].map((b) => b.textContent.trim())")).includes("Ativar áudio e entrar em tela cheia"));
  check("Estação abre código administrativo", await click(station, "Gerar QR do Controle"));
  const code = await waitFor(station, "document.querySelector('.station-pairing__code')?.textContent.trim() || null");
  check("Código de seis caracteres aparece somente na Estação", typeof code === "string" && code.length === 6, code);
  await station.shot("01_estacao_qr_controle.png");

  await control.viewport(390, 844, 1);
  await control.goto(`${BASE}/control/${SID}#p=${code}`, 2_000);
  const controlDigits = await waitFor(control, "document.querySelector('.control-pairing__digits')?.textContent.trim() || null");
  const stationDigits = await waitFor(station, "document.querySelector('.station-pairing__request strong')?.textContent.trim() || null");
  check("Celular e Estação exibem os mesmos três dígitos", controlDigits?.length === 3 && controlDigits === stationDigits, { stationDigits, controlDigits });
  await control.shot("02_controle_aguardando_confirmacao.png");
  check("Somente a Estação confirma o aparelho", await click(station, "Confirmar aparelho"));
  check("Pareamento libera a mesa no celular", await waitFor(control, "!!document.querySelector('.admin-screen')"));
  check("Pareamento remove o QR da TV", await waitFor(station, "!document.querySelector('.station-pairing')"));
  await control.shot("03_controle_pareado.png");

  await team.viewport(390, 844, 1);
  await team.goto(`${BASE}/team/${SID}/energy`, 2_000);
  check("Terminal de equipe conecta sem depender do pareamento administrativo", await waitFor(team, "!!document.querySelector('.term') && !/Conectando à base|Controle não pareado/.test(document.body.innerText)", 10_000));
  await team.shot("04_terminal_equipe_independente.png");

  check("Controle encerra a aula e abre orientações", await click(control, "Encerrar a aula e abrir as orientações"));
  check("Estação confirma a mudança para credenciamento", await waitFor(station, "/Orientações e credenciamento/.test(document.body.innerText)", 10_000));
  check("Credenciamento não exibe cronômetro nem histórico de comandos sobre a mesa", await waitFor(control, "!document.querySelector('.clock') && !document.querySelector('.control-command-rail') && !document.querySelector('.admin-message')", 10_000));
  const registered = await team.eval(`(() => {
    const set = Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, "value").set;
    const quantity = document.querySelector("#quantidade");
    const name = document.querySelector(".name-slots input");
    const submit = [...document.querySelectorAll("button")].find((item) => item.textContent.trim() === "Confirmar equipe e assumir liderança");
    if (!set || !quantity || !name || !submit) return false;
    set.call(quantity, "1"); quantity.dispatchEvent(new Event("input", { bubbles: true })); quantity.dispatchEvent(new Event("change", { bubbles: true }));
    set.call(name, "Astronauta de teste"); name.dispatchEvent(new Event("input", { bubbles: true })); name.dispatchEvent(new Event("change", { bubbles: true }));
    setTimeout(() => submit.click(), 100);
    return true;
  })()`);
  check("Equipe credencia um astronauta antes do prólogo", registered && await waitFor(team, "!document.querySelector('#quantidade')", 10_000));

  check("Controle inicia o prólogo dirigido", await click(control, "Iniciar o prólogo dirigido da missão"));
  check("Abertura aparece na TV da Estação", await waitFor(station, "!!document.querySelector('.opening-console')", 10_000));
  check("Mesa recebe os controles manuais do prólogo", await waitFor(control, "!!document.querySelector('.opening-admin')", 10_000));
  check("Controle avança manualmente um acontecimento", await click(control, "Próximo acontecimento"));
  check("Controle solicita encerrar o prólogo", await click(control, "Pular restante"));
  check("Confirmação inicia a Missão 1", await click(control, "Pular abertura"));
  check("Missão 1 inicia com cronômetro", await waitFor(control, "!!document.querySelector('.clock') && [...document.querySelectorAll('button')].some((item) => item.textContent.trim() === 'Pausar tudo' && !item.disabled)", 10_000));
  check("Controle pausa todos os relógios", await click(control, "Pausar tudo"));
  check("Pausa chega à TV", await waitFor(station, "!!document.querySelector('.tv-pause')", 10_000));
  await waitFor(control, "[...document.querySelectorAll('button')].some((item) => item.textContent.trim() === 'Retomar' && !item.disabled)", 10_000);
  check("Controle retoma a Missão 1", await click(control, "Retomar"));
  check("Pausa sai da TV", await waitFor(station, "!document.querySelector('.tv-pause')", 10_000));

  const controlUidBeforeReload = await control.eval(`(async () => (await import('/src/firebase/client.ts')).ensureAnonymousUser().then((user) => user.uid))()`);
  await control.reload(2_000);
  const controlReloaded = await waitFor(control, "!!document.querySelector('.admin-screen')", 15_000);
  const controlUidAfterReload = await control.eval(`(async () => (await import('/src/firebase/client.ts')).ensureAnonymousUser().then((user) => user.uid))()`);
  check("Recarregar o celular preserva o pareamento e a mesa", controlReloaded && controlUidBeforeReload === controlUidAfterReload, controlReloaded ? { uidPreservado: controlUidBeforeReload === controlUidAfterReload } : { uidAntes: controlUidBeforeReload, uidDepois: controlUidAfterReload, tela: (await body(control)).slice(0, 240) });

  await station.key("e", 10);
  check("Atalho local abre o painel de emergência no Mac", await waitFor(station, "!!document.querySelector('.station-emergency')"));
  await waitFor(station, "!([...document.querySelectorAll('.station-emergency button')].find((item) => item.textContent.trim() === 'Pausar tudo')?.disabled)", 10_000);
  check("Pausa emergencial funciona sem o celular", await click(station, "Pausar tudo", "document.querySelector('.station-emergency')"));
  check("Pausa emergencial congela a própria TV", await waitFor(station, "!!document.querySelector('.tv-pause')", 10_000));
  await waitFor(station, "!([...document.querySelectorAll('.station-emergency button')].find((item) => item.textContent.trim() === 'Retomar tempo')?.disabled)");
  check("Retomada emergencial funciona no Mac", await click(station, "Retomar tempo", "document.querySelector('.station-emergency')"));
  check("Retomada emergencial libera a TV", await waitFor(station, "!document.querySelector('.tv-pause')", 10_000));

  await waitFor(station, "!([...document.querySelectorAll('.station-emergency button')].find((item) => item.textContent.trim() === 'Recuperar acesso do Controle')?.disabled)", 10_000);
  check("Estação abre a recuperação do Controle", await click(station, "Recuperar acesso do Controle", "document.querySelector('.station-emergency')"));
  await waitFor(station, "!([...document.querySelectorAll('.station-emergency button')].find((item) => item.textContent.trim() === 'Desconectar antigo e gerar QR')?.disabled)");
  check("Estação revoga o Controle e gera outro QR", await click(station, "Desconectar antigo e gerar QR", "document.querySelector('.station-emergency')"));
  const controlRevoked = await waitFor(control, "!!document.querySelector('.control-pairing') && !document.querySelector('.admin-screen')", 15_000);
  check("Celular perde a mesa depois da revogação", controlRevoked, controlRevoked ? null : (await body(control)).slice(0, 240));
  const stationRevoked = await waitFor(station, "!!document.querySelector('.station-pairing')", 15_000);
  check("A TV exibe o novo pareamento sem apagar a sessão", stationRevoked, stationRevoked ? null : (await body(station)).slice(-320));

  const errors = [...stationBrowser.errors, ...controlBrowser.errors, ...teamBrowser.errors];
  check("Nenhuma das três superfícies gerou erro de JavaScript", errors.length === 0, errors.slice(0, 5));
} catch (error) {
  check("Ensaio terminou sem exceção", false, String(error?.stack || error));
} finally {
  stationBrowser.chrome.kill();
  controlBrowser.chrome.kill();
  teamBrowser.chrome.kill();
  const passed = results.filter((item) => item.ok).length;
  writeFileSync(join(OUT, "resultado_ensaio.json"), JSON.stringify({ quando: new Date().toISOString(), base: BASE, sessionId: SID, aprovados: passed, total: results.length, resultados: results }, null, 2));
  console.log(`\n${passed}/${results.length} verificações aprovadas`);
  process.exitCode = passed === results.length ? 0 : 1;
}
