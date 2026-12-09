#!/usr/bin/env node
/**
 * Ensaio de navegador dos terminais móveis dos líderes (D05).
 *
 * Sem dependências novas: dirige o Google Chrome instalado pelo protocolo DevTools (CDP).
 * Precisa do servidor de desenvolvimento no ar. Para o teste de modo offline já carregado,
 * informe também a URL de um `vite preview` do build (o service worker só existe em produção).
 *
 *   node tests/e2e/ensaio_terminais.mjs [URL_DEV] [URL_PREVIEW]
 *
 * Saída: capturas e `resultado_ensaio.json` em 07_TESTES_E_ENSAIOS/capturas_d05_terminais/.
 * Não faz parte do `vitest run` (o nome não termina em .test/.spec).
 */
import { spawn } from "node:child_process";
import { mkdirSync, mkdtempSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";

const HERE = dirname(fileURLToPath(import.meta.url));
const BASE = (process.argv[2] || "http://localhost:5174").replace(/\/$/, "");
const PREVIEW = process.argv[3] ? process.argv[3].replace(/\/$/, "") : null;
const OUT = join(HERE, "..", "..", "..", "07_TESTES_E_ENSAIOS", "capturas_d05_terminais");
const CHROME = process.env.CHROME_BIN || "/Applications/Google Chrome.app/Contents/MacOS/Google Chrome";
const PORT = 9300 + Math.floor(Math.random() * 400);
const SECTORS = ["life_support", "energy", "biohabitat", "communications"];
const BANK = { life_support: "vida", energy: "energia", biohabitat: "bio", communications: "com" };
const WIDTHS = [[360, 800], [390, 844], [430, 932]];

mkdirSync(join(OUT, "larguras"), { recursive: true });
const results = [];
const sleep = (ms) => new Promise((resolve) => setTimeout(resolve, ms));
function check(group, name, ok, detail = "") {
  results.push({ group, name, ok: Boolean(ok), detail });
  console.log(`${ok ? "✔" : "✘"} [${group}] ${name}${detail ? ` — ${detail}` : ""}`);
}

/* ───────────────────────── cliente CDP mínimo ───────────────────────── */
class Cdp {
  constructor(url) {
    this.ws = new WebSocket(url);
    this.id = 0;
    this.pending = new Map();
    this.listeners = [];
    this.ws.onmessage = (message) => {
      const data = JSON.parse(message.data);
      if (data.id && this.pending.has(data.id)) {
        const { resolve, reject } = this.pending.get(data.id);
        this.pending.delete(data.id);
        if (data.error) reject(new Error(`${data.error.message} ${data.error.data || ""}`));
        else resolve(data.result);
      } else if (data.method) {
        for (const listener of this.listeners) listener(data);
      }
    };
  }
  open() { return new Promise((resolve, reject) => { this.ws.onopen = resolve; this.ws.onerror = reject; }); }
  send(method, params = {}, sessionId) {
    const id = ++this.id;
    this.ws.send(JSON.stringify({ id, method, params, sessionId }));
    return new Promise((resolve, reject) => this.pending.set(id, { resolve, reject }));
  }
  waitFor(method, sessionId, timeout = 15_000) {
    return new Promise((resolve, reject) => {
      const timer = setTimeout(() => reject(new Error(`timeout ${method}`)), timeout);
      const listener = (event) => {
        if (event.method === method && (!sessionId || event.sessionId === sessionId)) {
          clearTimeout(timer);
          this.listeners = this.listeners.filter((item) => item !== listener);
          resolve(event.params);
        }
      };
      this.listeners.push(listener);
    });
  }
}

class Page {
  constructor(cdp, sessionId) { this.cdp = cdp; this.sid = sessionId; }
  send(method, params) { return this.cdp.send(method, params, this.sid); }
  async goto(url, settle = 700) {
    const loaded = this.cdp.waitFor("Page.loadEventFired", this.sid);
    await this.send("Page.navigate", { url });
    await loaded;
    await sleep(settle);
  }
  async reload(settle = 900) {
    const loaded = this.cdp.waitFor("Page.loadEventFired", this.sid);
    await this.send("Page.reload", { ignoreCache: false });
    await loaded;
    await sleep(settle);
  }
  async eval(expression) {
    const result = await this.send("Runtime.evaluate", { expression, awaitPromise: true, returnByValue: true, userGesture: true });
    if (result.exceptionDetails) throw new Error(result.exceptionDetails.exception?.description || result.exceptionDetails.text);
    return result.result.value;
  }
  async viewport(width, height, scale = 2) {
    await this.send("Emulation.setDeviceMetricsOverride", { width, height, deviceScaleFactor: scale, mobile: true });
    await this.send("Emulation.setTouchEmulationEnabled", { enabled: true, maxTouchPoints: 5 });
  }
  async shot(file, clip) {
    const { data } = await this.send("Page.captureScreenshot", { format: "png", ...(clip ? { clip: { ...clip, scale: 1 } } : {}) });
    writeFileSync(join(OUT, file), Buffer.from(data, "base64"));
  }
  async key(key) {
    const codes = { Tab: [9, "Tab"], Enter: [13, "Enter"], " ": [32, "Space"], ArrowRight: [39, "ArrowRight"], ArrowLeft: [37, "ArrowLeft"], Home: [36, "Home"], End: [35, "End"] };
    const [vk, code] = codes[key];
    await this.send("Input.dispatchKeyEvent", { type: "keyDown", key, code, windowsVirtualKeyCode: vk, text: key === "Enter" ? "\r" : key === " " ? " " : undefined });
    await this.send("Input.dispatchKeyEvent", { type: "keyUp", key, code, windowsVirtualKeyCode: vk });
    await sleep(120);
  }
  async type(text) { await this.send("Input.insertText", { text }); await sleep(80); }
  async offline(off) {
    await this.send("Network.emulateNetworkConditions", { offline: off, latency: 0, downloadThroughput: -1, uploadThroughput: -1 });
    await sleep(500);
  }
}

/* ───────────────────────── semeadura no próprio app (domínio real) ───────────────────────── */
async function seedFn(cfg) {
  const D = await import("/src/domain/index.ts");
  const admin = { kind: "admin", uid: "local-admin" };
  const device = cfg.device || "aparelho-ensaio";
  const names = {
    life_support: ["Marina Duarte", "Ana Souza", "Caio Ramos", "Joana Prado", "Téo Lima", "Bia Nunes", "Rafa Costa"],
    energy: ["Kauã Ferreira", "Lívia Matos", "Davi Rocha", "Íris Campos", "Nico Alves", "Lara Pinto", "Igor Sá"],
    biohabitat: ["Helena Vasconcelos", "Otto Reis", "Maya Torres", "Rui Dias", "Sol Moreira", "Vic Lopes", "Zeca Brito"],
    communications: ["Samuel Okafor", "Clara Menezes", "Pedro Henrique Albuquerque", "Lia Sato", "Gabi Freitas", "Iago Martins", "Nara Silva"],
  };
  let s = D.createInitialSession(cfg.sid, "local-admin");
  let t = Date.now() - 600_000;
  for (const [sector, count] of Object.entries(cfg.counts || {})) {
    const actor = { kind: "team", sectorId: sector, deviceId: device };
    for (let i = 0; i < count; i += 1) {
      const participantId = `${sector}-p${i + 1}`;
      s = D.applyCommand(s, i === 0
        ? { type: "REGISTER_LEADER", actor, participantId, name: names[sector][i], nowMs: t++ }
        : { type: "ADD_PARTICIPANT", actor, participantId, name: names[sector][i], nowMs: t++ });
    }
  }
  const enter = (phase) => { s = D.applyCommand(s, { type: "ENTER_PHASE", actor: admin, phase, durationMs: 12 * 60_000, nowMs: Date.now() }); };
  const path = {
    SETUP: [],
    DIAGNOSTIC: ["WARMUP", "OPENING", "!skip"],
    PHI_CONTACT: ["WARMUP", "OPENING", "!skip", "!contact"],
    VOTING: ["WARMUP", "OPENING", "!skip", "!contact", "VOTING"],
    HIPATIA: ["WARMUP", "OPENING", "!skip", "!contact", "VOTING", "!tie"],
    STABILIZATION_READY: ["WARMUP", "OPENING", "!skip", "!contact", "VOTING", "!welcome", "!bio-scan", "STABILIZATION", "!stabilization-ready"],
  }[cfg.phase || "DIAGNOSTIC"];
  for (const step of path) {
    if (step === "!skip") s = D.applyCommand(s, { type: "SKIP_OPENING", actor: admin, runId: D.openingRun(s).runId, diagnosticDurationMs: 630_000, nowMs: Date.now() });
    else if (step === "!contact") s = D.applyCommand(s, { type: "TRIGGER_CONTACT", actor: admin, force: true, durationMs: 5 * 60_000, nowMs: Date.now() });
    else if (step === "!tie") {
      const votes = { life_support: "WELCOME", energy: "WELCOME", biohabitat: "DENY", communications: "DENY" };
      for (const sector of Object.keys(votes)) s = D.applyCommand(s, { type: "CAST_VOTE", actor: { kind: "team", sectorId: sector, deviceId: device }, decision: votes[sector], nowMs: Date.now() });
      s = D.applyCommand(s, { type: "RESOLVE_VOTE", actor: admin, nowMs: Date.now() });
    } else if (step === "!welcome") {
      const votes = { life_support: "WELCOME", energy: "WELCOME", biohabitat: "WELCOME", communications: "DENY" };
      for (const sector of Object.keys(votes)) s = D.applyCommand(s, { type: "CAST_VOTE", actor: { kind: "team", sectorId: sector, deviceId: device }, decision: votes[sector], nowMs: Date.now() });
      s = D.applyCommand(s, { type: "RESOLVE_VOTE", actor: admin, nowMs: Date.now() });
    } else if (step === "!bio-scan") {
      s = D.applyCommand(s, { type: "SUBMIT_RESPONSE", actor: { kind: "team", sectorId: "biohabitat", deviceId: device }, attemptId: "seed-bio-scan", missionId: "EVENT:BIO-SCAN", participantId: "biohabitat-p1", answer: 1, correct: true, attemptNumber: 1, nowMs: Date.now() });
    } else if (step === "!stabilization-ready") {
      const events = [
        ["life_support", "EVENT:LIFE-QUARANTINE"],
        ["biohabitat", "EVENT:BIO-NEUTRALIZE"],
        ["energy", "EVENT:ENERGY-PHI"],
        ["energy", "EVENT:ENERGY-SHIELD"],
        ["life_support", "EVENT:LIFE-FILTER"],
      ];
      for (const [sector, missionId] of events) {
        s = D.applyCommand(s, { type: "SUBMIT_RESPONSE", actor: { kind: "team", sectorId: sector, deviceId: device }, attemptId: `seed-${missionId}`, missionId, participantId: `${sector}-p1`, answer: 1, correct: true, attemptNumber: 1, nowMs: Date.now() });
      }
    } else enter(step);
  }
  if (cfg.pause) s = D.applyCommand(s, { type: "PAUSE_GLOBAL", actor: admin, reason: cfg.pause, nowMs: Date.now() });
  localStorage.setItem(`hv:session:${cfg.sid}`, JSON.stringify(s));
  sessionStorage.setItem("hv:device-id", device);
  localStorage.removeItem("hv:audio:mix:team");
  if (cfg.contrast) localStorage.setItem("hv:terminal:contraste", "alto"); else localStorage.removeItem("hv:terminal:contraste");
  return s.phase;
}

let seedCount = 0;
async function open(page, cfg, sector, settle) {
  const sid = `${cfg.sidPrefix || "e2e"}-${Date.now().toString(36)}-${seedCount++}`;
  await page.goto(`${BASE}/`, 300);
  await page.eval(`(${seedFn.toString()})(${JSON.stringify({ ...cfg, sid })})`);
  await page.goto(`${BASE}/team/${sid}/${sector}`, settle);
  return sid;
}

const q = (selector) => `document.querySelector(${JSON.stringify(selector)})`;
const click = (page, selector) => page.eval(`(${q(selector)}.click(), true)`).then(() => sleep(250));
// textContent, não innerText: o innerText devolve o texto já transformado em caixa alta pelo CSS.
const text = (page) => page.eval("document.querySelector('.term').textContent");
async function currentQuestion(page, sid, sector, participantId) {
  return page.eval(`(async () => { const Q = await import('/src/app/questions.ts'); const s = JSON.parse(localStorage.getItem('hv:session:${sid}')); const qq = Q.selectQuestion(s, '${sector}', '${participantId}'); return { id: qq.id, type: qq.responseType, options: qq.options, value: qq.answer.value }; })()`);
}
async function answer(page, question, correct) {
  if (question.type === "choice") {
    const option = correct ? String(question.value) : question.options.find((item) => item !== String(question.value));
    await page.eval(`([...document.querySelectorAll('.ckey input')].find((el) => el.value === ${JSON.stringify(option)}).click(), true)`);
  } else {
    await page.eval(`(${q(".scr-block--mission input")}.focus(), true)`);
    await page.eval(`(() => { const el = ${q(".scr-block--mission input")}; Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, 'value').set.call(el, ''); el.dispatchEvent(new Event('input', { bubbles: true })); return true; })()`);
    await page.type(correct ? String(question.value) : "987654");
  }
  await sleep(150);
  await click(page, ".scr-block--mission button[type=submit]");
  await sleep(300);
}

/** Medidas de leiaute: transbordo horizontal e alvos de toque visíveis abaixo de 44 × 44 px. */
const LAYOUT_PROBE = `(() => {
  const vw = innerWidth;
  const overflow = document.documentElement.scrollWidth > vw + 0.5;
  const outside = [...document.querySelectorAll('.term *')].filter((el) => { const r = el.getBoundingClientRect(); const st = getComputedStyle(el); return r.width > 0 && st.visibility !== 'hidden' && r.right > vw + 1 && !el.closest('.term__antenna, .inst__wave-window, .crt-photo__frame'); }).map((el) => el.className.baseVal ?? el.className).slice(0, 5);
  const targets = [...document.querySelectorAll('.term button, .term input:not([type=radio]), .term select, .term label.ckey, .term [role=tab]')].filter((el) => { const r = el.getBoundingClientRect(); return r.width > 0 && r.height > 0; });
  const small = targets.filter((el) => { const r = el.getBoundingClientRect(); return r.width < 44 || r.height < 44; }).map((el) => (el.textContent || el.getAttribute('aria-label') || el.tagName).trim().slice(0, 30) + ' ' + Math.round(el.getBoundingClientRect().width) + 'x' + Math.round(el.getBoundingClientRect().height));
  const page = document.querySelector('.crt__page, .scr-page');
  return { overflow, outside, targets: targets.length, small, screenHeight: page ? Math.round(page.getBoundingClientRect().height) : 0 };
})()`;

/* ───────────────────────── execução ───────────────────────── */
async function main() {
  const profile = mkdtempSync(join(tmpdir(), "hv-ensaio-"));
  const chrome = spawn(CHROME, ["--headless=new", "--disable-gpu", "--hide-scrollbars", "--no-first-run", "--no-default-browser-check", "--mute-audio", `--user-data-dir=${profile}`, `--remote-debugging-port=${PORT}`, "about:blank"], { stdio: "ignore" });
  let browserWs;
  for (let attempt = 0; attempt < 60 && !browserWs; attempt += 1) {
    try { browserWs = (await (await fetch(`http://127.0.0.1:${PORT}/json/version`)).json()).webSocketDebuggerUrl; } catch { await sleep(250); }
  }
  const cdp = new Cdp(browserWs);
  await cdp.open();
  const { targetId } = await cdp.send("Target.createTarget", { url: "about:blank" });
  const { sessionId } = await cdp.send("Target.attachToTarget", { targetId, flatten: true });
  const page = new Page(cdp, sessionId);
  await page.send("Page.enable");
  await page.send("Runtime.enable");
  await page.send("Network.enable");
  await page.send("Accessibility.enable");
  // Preferências do sistema do Mac (ex.: "Aumentar contraste") não devem mudar o ensaio padrão.
  await page.send("Emulation.setEmulatedMedia", { features: [{ name: "prefers-contrast", value: "no-preference" }, { name: "prefers-reduced-motion", value: "no-preference" }] });
  const consoleErrors = [];
  cdp.listeners.push((event) => {
    if (event.sessionId === sessionId && event.method === "Runtime.exceptionThrown") consoleErrors.push(event.params.exceptionDetails.exception?.description || "exceção");
    if (event.sessionId === sessionId && event.method === "Runtime.consoleAPICalled" && event.params.type === "error") consoleErrors.push(event.params.args.map((arg) => arg.value ?? arg.description).join(" "));
  });

  try {
    /* 1 · três larguras × quatro setores × três páginas */
    const crew = { life_support: 7, energy: 5, biohabitat: 1, communications: 7 };
    for (const [width, height] of WIDTHS) {
      await page.viewport(width, height);
      for (const sector of SECTORS) {
        await open(page, { counts: crew }, sector, 900);
        for (const tab of ["missao", "setor", "equipe", "sinal"]) {
          await click(page, `#tecla-${tab}`);
          const probe = await page.eval(LAYOUT_PROBE);
          check(`largura ${width}`, `${sector}/${tab}: sem transbordo horizontal`, !probe.overflow && probe.outside.length === 0, probe.outside.join(", "));
          check(`largura ${width}`, `${sector}/${tab}: ${probe.targets} alvos de toque ≥ 44 px`, probe.small.length === 0, probe.small.join("; "));
          if (tab === "missao") check(`largura ${width}`, `${sector}: visor útil ≥ 300 px de altura`, probe.screenHeight >= 300, `${probe.screenHeight}px`);
          await page.shot(`larguras/${BANK[sector]}_${tab}_${width}x${height}.png`);
        }
        const markers = await page.eval(`({ cls: ${q(".term")}.className, inst: !!${q(`.inst--${BANK[sector]}`)}, others: ['vida','energia','bio','com'].filter((b) => b !== '${BANK[sector]}' && document.querySelector('.inst--' + b)).length })`);
        check(`largura ${width}`, `${sector}: carcaça e instrumentos do próprio setor`, markers.cls.includes(`term--${BANK[sector]}`) && markers.inst && markers.others === 0, markers.cls);
      }
    }

    /* 2 · capturas principais em 390 × 844 e perfis ampliados */
    await page.viewport(390, 844, 3);
    for (const sector of SECTORS) {
      await open(page, { counts: crew }, sector, 1100);
      await page.shot(`01_terminal_${BANK[sector]}_390x844.png`);
      await click(page, "#tecla-setor");
      await sleep(400);
      const rect = await page.eval(`(() => { const r = ${q(".scr-block--dossier")}.getBoundingClientRect(); return { x: r.x - 6, y: r.y - 8, width: r.width + 12, height: r.height + 14 }; })()`);
      await page.shot(`02_perfil_lider_${BANK[sector]}.png`, rect);
      const dossier = await page.eval(`({ img: ${q(".crt-photo--dossie img")}?.getAttribute('src'), alt: ${q(".crt-photo--dossie img")}?.alt.length, loaded: ${q(".crt-photo--dossie img")}?.naturalWidth > 0, stamp: !!${q(".lead-stamp")} })`);
      check("perfil", `${sector}: retrato de liderança carregado, com texto alternativo e marca`, dossier.loaded && dossier.alt > 40 && dossier.stamp && dossier.img.includes(`/crew/${BANK[sector]}-`) && dossier.img.endsWith("retrato_lider.svg"), dossier.img);
    }
    await page.viewport(390, 844, 2);

    /* 3 · cadastro com 1, 5 e 7 pessoas, digitação real e recarga */
    for (const count of [1, 5, 7]) {
      const sid = await open(page, { counts: {} }, "energy", 800);
      if (count === 1) await page.shot("06_cadastro_390x844.png");
      for (let current = 4; current !== count;) {
        await click(page, current < count ? "button[aria-label='Aumentar quantidade']" : "button[aria-label='Diminuir quantidade']");
        current += current < count ? 1 : -1;
      }
      const fields = await page.eval("document.querySelectorAll('.name-slots input').length");
      check("cadastro", `${count} pessoa(s): ${fields} campos de nome`, fields === count);
      for (let index = 0; index < count; index += 1) {
        await page.eval(`(document.querySelectorAll('.name-slots input')[${index}].focus(), true)`);
        await page.type(index === 0 ? "Kauã Ferreira" : `Tripulante ${index + 1}`);
      }
      await click(page, ".scr-page form button[type=submit]");
      await sleep(400);
      const snap = async () => page.eval(`(async () => { document.querySelector('#tecla-equipe').click(); await new Promise((r) => setTimeout(r, 250)); return { name: document.querySelector('.id-strip__name')?.textContent, meta: document.querySelector('.id-strip__meta')?.textContent, portrait: document.querySelector('.id-strip img')?.getAttribute('src'), sector: document.querySelector('.term__name')?.textContent, roster: [...document.querySelectorAll('.roster li')].map((li) => li.innerText.replace(/\\s+/g, ' ')), limit: !!document.querySelector('.add-crew') }; })()`);
      const before = await snap();
      check("cadastro", `${count} pessoa(s): líder, retrato e ${count} na tripulação`, before.name === "Kauã Ferreira" && before.roster.length === count && before.meta.includes(`${count}/7`) && /\/crew\/energia-0\d\/retrato_lider\.svg/.test(before.portrait || ""), before.meta);
      if (count === 7) check("cadastro", "7 pessoas: formulário de inclusão some no limite", before.limit === false);
      if (count === 5) await page.shot("06_cadastro_concluido_equipe_5.png");
      await page.reload();
      const after = await snap();
      check("persistência", `${count} pessoa(s): líder, retrato, nome, setor e tripulação iguais após recarregar`, JSON.stringify(after) === JSON.stringify(before));
      void sid;
    }

    /* 4 · participantes 6 e 7 entram no rodízio das rodadas seguintes */
    {
      const sid = await open(page, { counts: { life_support: 1, energy: 1, biohabitat: 1, communications: 7 }, phase: "STABILIZATION_READY" }, "communications", 900);
      // A rodada 2 começa deslocada em quatro posições: p5, p6, p7, p1.
      // Concluímos p5 para observar p6 e p7 sendo chamados automaticamente.
      const first = await currentQuestion(page, sid, "communications", "communications-p5");
      await answer(page, first, true);
      for (const index of [6, 7]) {
        const pid = `communications-p${index}`;
        const meta = await page.eval(`${q(".responder__meta")}.textContent`);
        check("6º e 7º", `tripulante ${index} aparece como responsável e fora de quadro`, meta.includes(`Tripulante ${index}`) && /fora de quadro/i.test(meta), meta);
        const question = await currentQuestion(page, sid, "communications", pid);
        await answer(page, question, true);
        const saved = await page.eval(`(() => { const s = JSON.parse(localStorage.getItem('hv:session:${sid}')); return Object.values(s.responses).some((r) => r.missionId === ${JSON.stringify(question.id)} && r.participantId === ${JSON.stringify(pid)} && r.correct); })()`);
        check("6º e 7º", `tripulante ${index} respondeu e concluiu (${question.id})`, saved, String(saved));
      }
      const progress = await page.eval(`[...document.querySelectorAll('.mission-switch .scr-note')].at(-1).textContent`);
      check("6º e 7º", "progresso fixo do setor conta as três respostas", progress.includes("3 de 4"), progress);
    }

    /* 5 · missão pendente, erro, acerto e concluída (com recarga) */
    {
      const sid = await open(page, { counts: { life_support: 5 } }, "life_support", 900);
      await page.shot("03_missao_pendente.png");
      const question = await currentQuestion(page, sid, "life_support", "life_support-p1");
      await answer(page, question, false);
      await page.eval(`(${q(".feedback")}.scrollIntoView({ block: 'center' }), true)`);
      const wrong = await text(page);
      check("missão", "erro: penalidade explicada (integridade, recurso e tempo)", /Recalcule com a equipe/.test(wrong) && /Penalidade aplicada/.test(wrong) && /Integridade do setor −3/.test(wrong) && /Tempo da etapa −15 s/.test(wrong));
      await page.shot("03_missao_erro.png");
      await page.eval(`(${q(".crt__page")}.scrollTop = 0, true)`);
      await answer(page, question, true);
      await page.eval(`(${q(".feedback")}.scrollIntoView({ block: 'center' }), true)`);
      const right = await text(page);
      check("missão", "acerto: benefício explicado e missão concluída", /Missão concluída/.test(right) && /Benefício aplicado/.test(right) && /Integridade do setor \+3/.test(right));
      await page.shot("03_missao_acerto.png");
      const beforeReload = await page.eval(`({ progress: [...document.querySelectorAll('.mission-switch .scr-note')].at(-1).textContent, responder: ${q(".responder__meta")}.textContent })`);
      await page.reload();
      const afterReload = await page.eval(`({ progress: [...document.querySelectorAll('.mission-switch .scr-note')].at(-1).textContent, responder: ${q(".responder__meta")}.textContent })`);
      check("missão", "progresso e próximo responsável persistem depois de recarregar", beforeReload.progress.includes("1 de 4") && JSON.stringify(afterReload) === JSON.stringify(beforeReload), JSON.stringify(afterReload));
    }

    /* 6 · votação e Hipátia */
    {
      await open(page, { counts: { communications: 4 }, phase: "VOTING" }, "communications", 900);
      await page.shot("03_votacao.png");
      await click(page, ".vkey--yes");
      const vote = await page.eval(`({ pressed: ${q(".vkey--yes")}.getAttribute('aria-pressed'), msg: document.querySelector('.scr-block--vote .scr-message')?.textContent || '' })`);
      check("votação", "voto registrado e anunciado por texto, não só por cor", vote.pressed === "true" && vote.msg.includes("Voto salvo"), vote.msg);
      await page.shot("03_votacao_registrada.png");
      await open(page, { counts: { biohabitat: 3, life_support: 1, energy: 1, communications: 1 }, phase: "HIPATIA" }, "biohabitat", 900);
      const hip = await text(page);
      check("hipátia", "Protocolo Hipátia na tela e tecla contextual", /Protocolo Hipátia ativado/.test(hip) && /HIPÁTIA/i.test(await page.eval(`${q("#tecla-missao")}.textContent`)));
      await page.shot("03_hipatia.png");
    }

    /* 7 · Pausa Pedagógica: diálogo, foco e controles congelados */
    {
      await open(page, { counts: { energy: 5 }, pause: "A mediação está explicando o termo geral da PA." }, "energy", 1000);
      const pause = await page.eval(`({ dialog: !!${q("[role=dialog][aria-modal=true]")}, focus: document.activeElement?.id, inert: ${q(".crt__content")}.inert, keysInert: ${q(".term__keys-wrap")}.inert })`);
      check("pausa", "diálogo modal recebe o foco e congela o conteúdo", pause.dialog && pause.focus === "pausa-titulo" && pause.inert && pause.keysInert, JSON.stringify(pause));
      await page.key("Tab");
      const escaped = await page.eval("!!document.activeElement?.closest('.crt__content, .term__keys-wrap, .term__foot')");
      check("pausa", "Tab não alcança controles congelados", !escaped);
      await page.shot("03_pausa_pedagogica.png");
    }

    /* 8 · reconexão e operação sem rede */
    {
      const sid = await open(page, { counts: { biohabitat: 3 } }, "biohabitat", 900);
      // A questão é lida antes de cortar a rede: o próprio ensaio importa módulos do servidor de desenvolvimento.
      const question = await currentQuestion(page, sid, "biohabitat", "biohabitat-p1");
      await page.offline(true);
      const off = await page.eval(`({ online: navigator.onLine, lamp: ${q(".term__lamp strong")}.textContent, toast: document.querySelector('.scr-toast')?.textContent || '' })`);
      check("rede", "sem rede: lâmpada e mensagem por texto", off.online === false && off.lamp === "SEM REDE" && off.toast.includes("Sem rede"), JSON.stringify(off));
      await answer(page, question, true);
      check("rede", "sem rede: resposta registrada com os dados já carregados", /Missão concluída/.test(await text(page)));
      await page.shot("04_sem_rede.png");
      await page.offline(false);
      const on = await page.eval(`({ lamp: ${q(".term__lamp strong")}.textContent, toast: document.querySelector('.scr-toast')?.textContent || '' })`);
      check("rede", "reconexão anunciada", on.lamp === "ATIVO" && on.toast.includes("Conexão restabelecida"), JSON.stringify(on));
      await page.shot("04_reconectado.png");
    }

    /* 9 · teclado */
    {
      await open(page, { counts: { life_support: 5 } }, "life_support", 900);
      await page.eval("(document.activeElement?.blur(), document.body.focus(), true)");
      const stops = [];
      for (let index = 0; index < 30; index += 1) {
        await page.key("Tab");
        const stop = await page.eval("(() => { const el = document.activeElement; const st = getComputedStyle(el); return { tag: el.tagName, id: el.id, role: el.getAttribute('role') || '', label: (el.getAttribute('aria-label') || el.textContent || el.placeholder || '').trim().slice(0, 28), outline: st.outlineStyle !== 'none' && parseFloat(st.outlineWidth) >= 2 }; })()");
        if (stop.tag === "BODY" || (stops.length && stops[0].id && stop.id === stops[0].id && stop.label === stops[0].label)) break;
        stops.push(stop);
      }
      const labels = stops.map((stop) => `${stop.tag}:${stop.label}`);
      const automaticScale = await page.eval(`({ disabled: ${q(".mission-switch select")}.disabled, label: ${q(".mission-switch select")}.getAttribute('aria-label') })`);
      check("teclado", `Tab percorre ${stops.length} paradas úteis: painel, resposta, tecla ativa e chaves`, stops.some((s) => s.role === "tabpanel") && stops.some((s) => s.tag === "INPUT") && stops.some((s) => s.role === "tab") && stops.some((s) => /som/i.test(s.label)) && stops.some((s) => /contraste/i.test(s.label)), labels.join(" › "));
      check("teclado", "escala automática é informativa e não entra na ordem de Tab", automaticScale.disabled && /automaticamente/i.test(automaticScale.label) && !stops.some((s) => s.tag === "SELECT"), JSON.stringify(automaticScale));
      check("teclado", "foco sempre visível (contorno ≥ 2 px)", stops.every((stop) => stop.outline), stops.filter((s) => !s.outline).map((s) => s.label).join(", "));
      const tabStops = stops.filter((stop) => stop.role === "tab").length;
      check("teclado", "só a tecla ativa entra na ordem de Tab (navegação interna por setas)", tabStops === 1, String(tabStops));
      await page.eval(`(${q("#tecla-missao")}.focus(), true)`);
      await page.key("ArrowRight");
      const arrow = await page.eval("({ focus: document.activeElement.id, selected: document.querySelector('[role=tab][aria-selected=true]').id })");
      await page.key("End");
      const end = await page.eval("document.querySelector('[role=tab][aria-selected=true]').id");
      await page.key("Home");
      const home = await page.eval("document.querySelector('[role=tab][aria-selected=true]').id");
      check("teclado", "setas, End e Home trocam de página", arrow.focus === "tecla-setor" && arrow.selected === "tecla-setor" && end === "tecla-sinal" && home === "tecla-missao", `${arrow.selected} ${end} ${home}`);
    }

    /* 10 · leitor de tela: árvore de acessibilidade do Chrome */
    {
      await open(page, { counts: { communications: 7 } }, "communications", 900);
      const { nodes } = await page.send("Accessibility.getFullAXTree");
      const named = (role) => nodes.filter((node) => node.role?.value === role && !node.ignored).map((node) => node.name?.value || "");
      const tabs = named("tab");
      const meters = named("meter");
      const timers = named("timer");
      const headings = named("heading");
      check("leitor de tela", "abas com nomes falados em caixa normal", tabs.length === 4 && tabs.includes("Missão") && tabs.some((name) => /^Equipe, 7 integrantes$/.test(name)), tabs.join(" | "));
      check("leitor de tela", "instrumento do setor lido como medidor com nome e valor", meters.some((name) => /da base/.test(name)), meters.join(" | "));
      check("leitor de tela", "cronômetros da etapa e da missão anunciados", timers.length >= 2, timers.join(" | "));
      check("leitor de tela", "título do aparelho e da missão", headings.some((name) => /^comunicação e navegação$/i.test(name)) && headings.length >= 2, headings.join(" | "));
      check("leitor de tela", "chaves físicas com estado", named("button").some((name) => /^Som do terminal: /.test(name)) && named("button").some((name) => /^Alto contraste/.test(name)), named("button").join(" | "));
      await click(page, "#tecla-setor");
      const tree2 = (await page.send("Accessibility.getFullAXTree")).nodes;
      const images = tree2.filter((node) => node.role?.value === "image" && !node.ignored).map((node) => node.name?.value || "");
      check("leitor de tela", "retrato do prontuário descrito pelo texto alternativo aprovado", images.some((name) => name.length > 60 && /liderança/.test(name)), images[0]?.slice(0, 80));
    }

    /* 11 · contraste medido nas cores reais de cada carcaça */
    {
      for (const sector of SECTORS) {
        await open(page, { counts: { [sector]: 2 } }, sector, 700);
        const ratios = await page.eval(`(() => {
          const term = document.querySelector('.term');
          const probe = document.createElement('span'); term.appendChild(probe);
          const rgb = (expr) => { probe.style.color = expr; const c = getComputedStyle(probe).color; const n = c.match(/[\\d.]+/g).map(Number); return c.startsWith('color(') ? n.slice(0, 3).map((x) => x * 255) : n.slice(0, 3); };
          const lum = (c) => { const [r, g, b] = c.map((x) => x / 255).map((x) => x <= 0.03928 ? x / 12.92 : ((x + 0.055) / 1.055) ** 2.4); return 0.2126 * r + 0.7152 * g + 0.0722 * b; };
          const ratio = (a, b) => { const [x, y] = [lum(rgb(a)), lum(rgb(b))].sort((m, n) => n - m); return Math.round(((x + 0.05) / (y + 0.05)) * 100) / 100; };
          const out = { texto: ratio('var(--ph)', 'var(--scr)'), secundario: ratio('var(--ph-dim)', 'var(--scr)'), placa: Math.min(ratio('var(--paint)', 'var(--case-a)'), ratio('var(--paint)', 'var(--case-b)')), placaSecundaria: Math.min(ratio('var(--paint-dim)', 'var(--case-a)'), ratio('var(--paint-dim)', 'var(--case-b)')), marfim: ratio('#1a1a14', '#f1e7c8') };
          probe.remove();
          return out;
        })()`);
        check("contraste", `${sector}: visor ${ratios.texto}:1 / ${ratios.secundario}:1; placa ${ratios.placa}:1 / ${ratios.placaSecundaria}:1; marca ${ratios.marfim}:1`, Object.values(ratios).every((value) => value >= 4.5), JSON.stringify(ratios));
        results.push({ group: "contraste-medidas", name: sector, ok: true, detail: JSON.stringify(ratios) });
      }
    }

    /* 12 · alto contraste e movimento reduzido */
    {
      await open(page, { counts: { communications: 3 } }, "communications", 700);
      await page.send("Emulation.setEmulatedMedia", { features: [{ name: "prefers-reduced-motion", value: "reduce" }] });
      await sleep(200);
      const motion = await page.eval(`getComputedStyle(${q(".svg-sweep")}).animationName`);
      check("movimento", "movimento reduzido para o radar", motion === "none", motion);
      await page.send("Emulation.setEmulatedMedia", { features: [{ name: "prefers-contrast", value: "more" }] });
      await sleep(200);
      const fx = await page.eval(`getComputedStyle(${q(".crt__fx")}).display`);
      check("contraste", "prefers-contrast: more remove varredura e ruído", fx === "none", fx);
      await page.send("Emulation.setEmulatedMedia", { features: [{ name: "prefers-contrast", value: "no-preference" }, { name: "prefers-reduced-motion", value: "no-preference" }] });
      await click(page, ".term__foot .term__switch:last-child");
      const high = await page.eval(`({ attr: ${q(".term")}.dataset.contraste, fx: getComputedStyle(${q(".crt__fx")}).display, bg: getComputedStyle(${q(".crt")}).backgroundColor, stored: localStorage.getItem('hv:terminal:contraste') })`);
      check("contraste", "chave CONTRASTE: visor preto e branco, sem efeitos, preferência salva", high.attr === "alto" && high.fx === "none" && high.bg === "rgb(0, 0, 0)" && high.stored === "alto", JSON.stringify(high));
      await page.shot("05_alto_contraste_com.png");
      await page.reload();
      check("contraste", "alto contraste persiste após recarregar", (await page.eval(`${q(".term")}.dataset.contraste`)) === "alto");
      await page.eval("(localStorage.removeItem('hv:terminal:contraste'), true)");
    }

    /* 13 · modo offline já carregado (build de produção com service worker) */
    if (PREVIEW) {
      const sid = `offline-${Date.now().toString(36)}`;
      await page.goto(`${PREVIEW}/`, 1500);
      await page.eval(`(async () => { const r = await navigator.serviceWorker.ready; return !!r.active; })()`);
      // A oficina agora começa corretamente em SETUP; o credenciamento só abre depois da aula.
      // Prepare a sessão pelo mesmo controle local usado pelo operador, em vez de presumir que
      // uma sessão nova já nasce em WARMUP.
      await page.goto(`${PREVIEW}/admin/${sid}`, 1000);
      await page.eval(`([...document.querySelectorAll('button')].find((button) => button.textContent.trim() === 'Encerrar a aula e abrir as orientações')?.click(), true)`);
      await sleep(300);
      await page.goto(`${PREVIEW}/team/${sid}/life_support`, 1500);
      await page.eval(`(async () => { const i = document.querySelectorAll('.name-slots input'); return i.length; })()`);
      for (let index = 0; index < 4; index += 1) {
        await page.eval(`(document.querySelectorAll('.name-slots input')[${index}].focus(), true)`);
        await page.type(index === 0 ? "Marina Duarte" : `Tripulante ${index + 1}`);
      }
      await click(page, ".scr-page form button[type=submit]");
      await sleep(1500); // retrato buscado e guardado pelo service worker
      await page.reload(1500);
      await page.offline(true);
      await page.reload(1500);
      const offline = await page.eval(`({ term: !!${q(".term")}, name: ${q(".id-strip__name")}?.textContent, img: (() => { const el = ${q(".id-strip img")}; return el ? el.complete && el.naturalWidth > 0 : false; })(), lamp: ${q(".term__lamp strong")}?.textContent })`);
      check("offline carregado", "sem rede, o terminal recarrega do cache com líder e retrato", offline.term && offline.name === "Marina Duarte" && offline.img && offline.lamp === "SEM REDE", JSON.stringify(offline));
      await page.shot("04_offline_recarregado_build.png");
      await page.offline(false);
    } else {
      check("offline carregado", "não executado: informe a URL do vite preview", true, "pulado");
    }

    check("console", "nenhum erro de JavaScript durante o ensaio", consoleErrors.length === 0, consoleErrors.slice(0, 3).join(" | "));
  } finally {
    const failed = results.filter((item) => !item.ok && item.group !== "contraste-medidas");
    writeFileSync(join(OUT, "resultado_ensaio.json"), JSON.stringify({ base: BASE, preview: PREVIEW, executado: new Date().toISOString(), total: results.filter((item) => item.group !== "contraste-medidas").length, falhas: failed.length, resultados: results }, null, 2));
    console.log(`\n${results.filter((item) => item.group !== "contraste-medidas").length - failed.length} verificações aprovadas, ${failed.length} falharam.`);
    try { await cdp.send("Browser.close"); } catch { /* já fechado */ }
    chrome.kill();
    try { rmSync(profile, { recursive: true, force: true }); } catch { /* perfil temporário */ }
    process.exitCode = failed.length ? 1 : 0;
  }
}

main().catch((error) => { console.error(error); process.exitCode = 1; });
