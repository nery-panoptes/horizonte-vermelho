#!/usr/bin/env node
/**
 * Ensaio de navegador da abertura canônica (fase OPENING, 90 s) — D05.
 *
 * Três abas do mesmo Chrome sincronizadas pelo canal local da sessão: TV (4K), celular de um
 * líder e painel do administrador. A abertura roda ao vivo do início ao fim, com pausa no meio,
 * recarga da TV durante a pausa e retomada; depois reinício, pulo, Full HD, movimento reduzido,
 * modo econômico, leitor de tela e equipes de 0, 1, 5 e 7 pessoas.
 *
 *   node tests/e2e/ensaio_abertura.mjs [URL_DEV]
 *
 * Saída: capturas e `resultado_ensaio.json` em 07_TESTES_E_ENSAIOS/capturas_d05_abertura/.
 * Não faz parte do `vitest run`.
 */
import { mkdirSync, writeFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import { launch, Page, sleep } from "./lib/cdp.mjs";
import { seedSession } from "./lib/mapa_seed.mjs";

const BASE = (process.argv[2] || "http://localhost:5174").replace(/\/$/, "");
const HERE = dirname(fileURLToPath(import.meta.url));
const OUT = join(HERE, "../../../07_TESTES_E_ENSAIOS/capturas_d05_abertura");
mkdirSync(OUT, { recursive: true });

const results = [];
const check = (name, ok, detail = null) => {
  results.push({ name, ok: Boolean(ok), detail });
  console.log(`${ok ? "✓" : "✗"} ${name}${detail !== null ? ` · ${typeof detail === "string" ? detail : JSON.stringify(detail)}` : ""}`);
};
const q = (selector) => `document.querySelector(${JSON.stringify(selector)})`;
const FIVE = { life_support: 5, energy: 5, biohabitat: 5, communications: 5 };
const SCENES = ["normalidade", "prevista", "anomalia", "impacto", "cascata", "escudo", "calculo", "contagem", "corrida", "missao"];
const PHI = /\bphi\b|Φ|φ|sinal desconhecido|não identificad|alienígena|forma de vida|inteligência/i;

const { chrome, cdp, page: tv, errors } = await launch(OUT);
const perf = {};

async function newTab(label) {
  const { targetId } = await cdp.send("Target.createTarget", { url: "about:blank" });
  const { sessionId } = await cdp.send("Target.attachToTarget", { targetId, flatten: true });
  const tab = new Page(cdp, sessionId, OUT);
  await tab.send("Page.enable");
  await tab.send("Runtime.enable");
  cdp.listeners.push((event) => {
    if (event.sessionId !== sessionId) return;
    if (event.method === "Runtime.exceptionThrown") errors.push(`[${label}] ${event.params.exceptionDetails.exception?.description || "exceção"}`);
    if (event.method === "Runtime.consoleAPICalled" && event.params.type === "error") errors.push(`[${label}] ${event.params.args.map((arg) => arg.value ?? arg.description).join(" ")}`);
  });
  return tab;
}
for (const tab of [tv]) await tab.send("Emulation.setFocusEmulationEnabled", { enabled: true });
const phone = await newTab("celular");
const adm = await newTab("painel");
for (const tab of [phone, adm]) await tab.send("Emulation.setFocusEmulationEnabled", { enabled: true });

let seq = 0;
const newSid = () => `abertura-${Date.now().toString(36)}-${seq++}`;
async function seed(cfg) {
  const sid = cfg.sid || newSid();
  await tv.goto(`${BASE}/`, 250);
  await tv.eval(`(sessionStorage.clear(), true)`);
  await tv.eval(`(${seedSession.toString()})(${JSON.stringify({ ...cfg, sid })})`);
  return sid;
}
async function openTv(sid, { w = 3840, h = 2160, settle = 1800 } = {}) {
  await tv.viewport(w, h, 1);
  await tv.goto(`${BASE}/display/${sid}`, settle);
  await tv.eval(`([...document.querySelectorAll('button')].find(b=>/sem áudio/i.test(b.textContent))?.click(), true)`);
  await sleep(300);
}
const silence = (tab) => tab.eval(`([...document.querySelectorAll('button')].find(b=>/sem áudio/i.test(b.textContent))?.click(), true)`);
/** Instante da abertura pelo estado sincronizado (mesma função do app). */
const elapsed = (sid) => tv.eval(`(async () => { const D = await import('/src/domain/index.ts'); const s = JSON.parse(localStorage.getItem('hv:session:${sid}')); return { phase: s.phase, clock: s.clock.status, ms: D.openingElapsedMs(s, Date.now()), run: D.openingRun(s), events: s.events.map((e) => e.type), energy: s.resources.energy }; })()`);
async function waitElapsed(sid, target) {
  for (;;) {
    const info = await elapsed(sid);
    if (info.phase !== "OPENING" || info.ms === null || info.ms >= target) return info;
    await sleep(Math.min(400, Math.max(20, target - info.ms - 30)));
  }
}
const clickButton = (tab, text) => tab.eval(`(() => { const b = [...document.querySelectorAll('button')].find((el) => el.textContent.trim() === ${JSON.stringify(text)}); if (!b) return false; b.click(); return true; })()`);
const clickConfirmation = (tab, text) => tab.eval(`(() => { const b = [...document.querySelectorAll('.admin-confirmation button')].find((el) => el.textContent.trim() === ${JSON.stringify(text)}); if (!b) return false; b.click(); return true; })()`);
const doubleClick = (tab, text) => tab.eval(`(() => { const b = [...document.querySelectorAll('button')].find((el) => el.textContent.trim() === ${JSON.stringify(text)}); if (!b) return false; b.click(); b.click(); return true; })()`);

/** Texto visível do console, HUD e verificações de encaixe (sem rolagem, sem corte, sem sobreposição). */
const FIT = `(() => {
  const vw = innerWidth, vh = innerHeight;
  const con = document.querySelector('.opening-console');
  const r = (el) => el ? el.getBoundingClientRect() : null;
  const cr = r(con);
  const panels = [...document.querySelectorAll('.hud-phase, .hud-clock, .hud-status, .hud-log, .hud-gauges, .tv-audio, .hud-toast')].map(r);
  const inside = (a, b) => a.left >= b.left - 1 && a.right <= b.right + 1 && a.top >= b.top - 1 && a.bottom <= b.bottom + 1;
  const clipped = [];
  if (con) for (const el of con.querySelectorAll('*')) {
    if (el.closest('.sr-only') || el.closest('.is-hidden')) continue;
    const cs = getComputedStyle(el); if (cs.display === 'none' || cs.visibility === 'hidden') continue;
    const er = el.getBoundingClientRect(); if (!er.width || !er.height) continue;
    if (!inside(er, cr)) clipped.push(el.className?.baseVal ?? el.className ?? el.tagName);
    if (el.children.length === 0 && el.textContent.trim() && (el.scrollWidth > el.clientWidth + 1) && cs.overflow !== 'visible') clipped.push('texto:' + el.textContent.trim().slice(0, 30));
  }
  for (const el of document.querySelectorAll('.hud-top *, .hud-bottom *')) {
    const er = el.getBoundingClientRect(); if (!er.width || !er.height) continue;
    if (er.right > vw + 1 || er.bottom > vh + 1 || er.left < -1 || er.top < -1) clipped.push('hud:' + (el.className?.baseVal ?? el.className));
  }
  const overlap = (a, b) => a && b && a.left < b.right && b.left < a.right && a.top < b.bottom && b.top < a.bottom;
  return {
    scroll: document.documentElement.scrollWidth > vw || document.documentElement.scrollHeight > vh,
    consoleInView: cr ? inside(cr, { left: 0, top: 0, right: vw, bottom: vh }) : null,
    consoleOverflow: con ? con.scrollHeight > con.clientHeight + 1 : null,
    overlapHud: panels.some((p) => overlap(cr, p)),
    clipped: [...new Set(clipped)].slice(0, 6),
  };
})()`;
const fitOk = (fit) => !fit.scroll && fit.consoleInView !== false && !fit.consoleOverflow && !fit.overlapHud && fit.clipped.length === 0;
const tvScene = () => tv.eval(`({ scene: ${q(".opening-console")}?.dataset.scene ?? null, step: ${q(".opening-console__step")}?.textContent ?? null, text: document.body.innerText, phi: !!${q(".layer-phi")}, deadline: ${q(".opening-deadline")}?.getAttribute('aria-label') ?? null })`);

try {
  /* ───────────── 1. abertura ao vivo: TV 4K + celular + painel */
  const sid = await seed({ phase: "WARMUP", counts: FIVE });
  await openTv(sid);
  await phone.viewport(390, 844, 1);
  await phone.goto(`${BASE}/`, 200);
  await phone.eval(`(sessionStorage.setItem('hv:device-id', 'aparelho-ensaio'), true)`);
  await phone.goto(`${BASE}/team/${sid}/life_support`, 1200);
  await adm.viewport(1440, 1100, 1);
  await adm.goto(`${BASE}/admin/${sid}`, 1200);
  await adm.eval(`(window.confirm = () => true, true)`);
  check("painel oferece “Iniciar o prólogo da missão (90 s)” no treinamento", await clickButton(adm, "Iniciar o prólogo da missão (90 s)"));
  await sleep(600);
  const started = await elapsed(sid);
  check("fase OPENING entre WARMUP e DIAGNOSTIC, relógio de 90 s rodando", started.phase === "OPENING" && started.clock === "running" && started.events.includes("PHASE_ENTERED"), { phase: started.phase, ms: started.ms });

  const marks = { normalidade: 4_500, prevista: 14_000, anomalia: 23_000, impacto: 27_600, cascata: 36_000, escudo: 47_500, calculo: 57_500, contagem: 66_000, corrida: 75_000, missao: 86_000 };
  const sceneLog = [];
  let pauseInfo = null;
  for (const [index, id] of SCENES.entries()) {
    const at = await waitElapsed(sid, marks[id]);
    const view = await tvScene();
    const fit = await tv.eval(FIT);
    sceneLog.push({ id, ms: at.ms, scene: view.scene, fit: fitOk(fit) ? "ok" : fit, phi: PHI.test(view.text) || view.phi });
    if (id === "cascata") {
      await waitElapsed(sid, 39_500);
      await waitElapsed(sid, 43_000);
      const ph = await phone.eval(`({ block: !!${q(".scr-block--opening")}, scene: ${q(".scr-block--opening")}?.dataset.openingScene ?? null, text: ${q(".scr-block--opening")}?.innerText ?? '', audio: [...document.querySelectorAll('audio,video')].some((m) => !m.paused) })`);
      check("celular: espera calma com texto curto equivalente à cena da TV, sem áudio automático", ph.block && ph.scene === "cascata" && /cena 5 de 10/i.test(ph.text) && !ph.audio, ph);
      const ad = await adm.eval(`({ title: ${q("#abertura-titulo")}?.textContent, timer: ${q(".opening-admin [role=timer]")}?.textContent, buttons: [...document.querySelectorAll('.opening-admin button')].map((b) => b.textContent.trim() + (b.disabled ? ' (off)' : '')), log: /log de auditoria/.test(${q(".opening-admin")}?.textContent ?? ''), audio: ${q(".opening-admin__audio")}?.textContent ?? '' })`);
      check("painel: subcena, tempo restante, pausar, pular e reiniciar, aviso de log e estado do áudio", /Cena 5 de 10/.test(ad.title) && /^0:\d\d|^00:\d\d/.test(ad.timer || "") && ad.buttons.includes("Pausar abertura") && ad.buttons.includes("Pular abertura") && ad.buttons.includes("Reiniciar abertura") && ad.log && /Sem áudio/.test(ad.audio), ad);
    }
    if (id === "escudo") {
      /* pausa no meio da abertura */
      check("pausar pelo painel", await clickButton(adm, "Pausar abertura"));
      await sleep(900);
      const a = await elapsed(sid);
      const crewA = await tv.eval(`[...document.querySelectorAll('.layer-crew .astro')].map((g) => g.getAttribute('transform')).join('|')`);
      const tvA = await tv.eval(`({ step: ${q(".opening-console__step")}?.textContent, frame: ${q(".tv-pause")}?.textContent ?? null, play: (() => { const el = ${q(".radar-sweep")}; return el ? getComputedStyle(el).animationPlayState : 'sem-radar'; })() })`);
      await tv.shot("06b_pausa_no_meio_da_abertura_4k.png");
      await phone.shot("celular_abertura_pausada.png");
      await adm.shot("painel_abertura_pausada.png");
      await sleep(3000);
      const b = await elapsed(sid);
      const crewB = await tv.eval(`[...document.querySelectorAll('.layer-crew .astro')].map((g) => g.getAttribute('transform')).join('|')`);
      const phoneP = await phone.eval(`${q(".scr-block--opening")}?.innerText ?? ''`);
      check("pausa congela relógio, subcena, tripulação e animações em todas as telas", a.clock === "paused" && a.ms === b.ms && crewA === crewB && /congelada/i.test(tvA.step) && tvA.frame?.includes("Nada foi perdido") && (tvA.play === "paused" || tvA.play === "sem-radar") && /pausada/i.test(phoneP), { ms: [a.ms, b.ms], ...tvA, phone: phoneP.slice(0, 80) });
      const pausedButtons = await adm.eval(`[...document.querySelectorAll('.opening-admin button')].map((el) => el.textContent.trim() + (el.disabled ? ' (off)' : ''))`);
      check("pausada: “Continuar abertura”, pular e reiniciar bloqueados", pausedButtons.includes("Continuar abertura") && pausedButtons.includes("Pular abertura (off)") && pausedButtons.includes("Reiniciar abertura (off)"), pausedButtons);
      /* recarga da TV durante a pausa */
      await tv.reload(1800);
      await silence(tv);
      await sleep(300);
      const afterReload = await tvScene();
      const c = await elapsed(sid);
      check("recarregar a TV preserva o instante da abertura (não reinicia)", afterReload.scene === "escudo" && c.ms === a.ms, { scene: afterReload.scene, ms: c.ms });
      check("retomar pelo painel", await clickButton(adm, "Continuar abertura"));
      await sleep(400);
      const d = await elapsed(sid);
      check("retomada continua do mesmo ponto, sem repetir", d.clock === "running" && d.ms >= a.ms && d.ms - a.ms < 1500, { pausadoEm: a.ms, retomadoEm: d.ms });
      await tv.shot("06c_retomada_4k.png");
      pauseInfo = { pausedAt: a.ms, resumedAt: d.ms };
    }
    if (id === "contagem") await phone.shot("celular_espera_cena8.png");
  }
  check("as dez subcenas aparecem na ordem, no instante certo", sceneLog.every((item) => item.scene === item.id), sceneLog.map((item) => `${item.id}@${item.ms}=${item.scene}`));
  check("4K: texto e HUD sem corte, sem rolagem e sem sobreposição nas dez subcenas", sceneLog.every((item) => item.fit === "ok"), sceneLog.filter((item) => item.fit !== "ok"));
  check("nada na abertura antecipa Phi (texto e camadas)", sceneLog.every((item) => !item.phi), sceneLog.filter((item) => item.phi).map((item) => item.id));
  const deadline = await tv.eval(`${q(".opening-deadline")}?.getAttribute('aria-label') ?? null`);
  check("contagem: prazo da Missão 1 visível nas cenas 8–10", /Prazo da Missão 1: \d/.test(deadline || ""), deadline);

  /* conclusão automática e transição contínua para a Missão 1 */
  for (let i = 0; i < 60; i += 1) { const info = await elapsed(sid); if (info.phase !== "OPENING") break; await sleep(250); }
  await sleep(700);
  const done = await elapsed(sid);
  const clock = await tv.eval(`${q(".hud-clock")}?.textContent ?? ''`);
  await tv.shot("11_transicao_para_missao_1_4k.png");
  const after = await tv.eval(`({ wave: !!${q(".layer-wave")}, opening: !!${q(".opening-console")}, run: document.querySelectorAll('.astro--run').length, shield: [...document.querySelectorAll('.layer-shield text')].map((t) => t.textContent).join() })`);
  check("ao zerar, a sessão conclui a abertura, aplica a queda de Energia e inicia a Missão 1 em 10:30", done.phase === "DIAGNOSTIC" && done.events.includes("OPENING_COMPLETED") && done.energy === 85 && /10:(2\d|30)/.test(clock), { phase: done.phase, energy: done.energy, clock });
  check("transição contínua: onda não se repete, escudo indisponível", !after.wave && !after.opening && after.run === 0 && after.shield.includes("INDISPONÍVEL"), after);
  await phone.shot("celular_missao_1.png");
  await adm.shot("painel_missao_1.png");

  /* desempenho 4K durante a cascata e a corrida (aba única, em primeiro plano) */
  for (const [label, ms] of [["cascata", 36_000], ["corrida", 76_000]]) {
    const s2 = await seed({ phase: "OPENING", counts: FIVE, openingElapsedMs: ms - 1800 });
    await openTv(s2);
    const fps = await tv.eval(`new Promise((resolve) => { let frames = 0; const start = performance.now(); const tick = () => { frames += 1; if (performance.now() - start < 3000) requestAnimationFrame(tick); else resolve(Math.round(frames / ((performance.now() - start) / 1000))); }; requestAnimationFrame(tick); })`);
    const nodes = await tv.eval(`document.querySelectorAll('svg.hv-map *').length`);
    perf[label] = { fps, nodes };
  }
  check("desempenho 4K na cascata e na corrida (rAF, headless)", perf.cascata.fps >= 30 && perf.corrida.fps >= 30, perf);

  /* ───────────── 2. reinício e pulo, com confirmação, auditados e idempotentes */
  const s3 = await seed({ phase: "OPENING", counts: FIVE, openingElapsedMs: 40_000 });
  await openTv(s3);
  await adm.goto(`${BASE}/admin/${s3}`, 1000);
  let asked = 0;
  await clickButton(adm, "Reiniciar abertura");
  asked += await adm.eval(`Number(!!document.querySelector('.admin-confirmation [role=alertdialog]'))`);
  await clickConfirmation(adm, "Cancelar");
  await clickButton(adm, "Pular abertura");
  asked += await adm.eval(`Number(!!document.querySelector('.admin-confirmation [role=alertdialog]'))`);
  await clickConfirmation(adm, "Cancelar");
  const untouched = await elapsed(s3);
  check("pular e reiniciar pedem confirmação; cancelar não muda nada", asked === 2 && untouched.phase === "OPENING" && untouched.ms >= 40_000, { asked, phase: untouched.phase, ms: untouched.ms });
  const runBefore = untouched.run.runId;
  await doubleClick(adm, "Reiniciar abertura");
  await clickConfirmation(adm, "Reiniciar abertura");
  await sleep(900);
  const restarted = await elapsed(s3);
  await tv.shot("12_reinicio_volta_a_cena_1_4k.png");
  await adm.shot("painel_apos_reinicio.png");
  const restartView = await tvScene();
  const restartNote = await adm.eval(`${q(".opening-admin")}?.textContent ?? ''`);
  check("reiniciar volta à cena 1, registra no log e um clique duplo reinicia uma vez só", restarted.ms < 2500 && restartView.scene === "normalidade" && restarted.run.runId !== runBefore && restarted.run.restarts === 1 && restarted.events.filter((e) => e === "OPENING_RESTARTED").length === 1 && /reiniciada 1 vez/.test(restartNote), { ms: restarted.ms, restarts: restarted.run.restarts });
  await doubleClick(adm, "Pular abertura");
  await clickConfirmation(adm, "Pular abertura");
  await sleep(1200);
  const skipped = await elapsed(s3);
  const skipClock = await tv.eval(`${q(".hud-clock")}?.textContent ?? ''`);
  await tv.shot("13_pulo_vai_ao_inicio_da_missao_1_4k.png");
  await adm.shot("painel_apos_pulo.png");
  const skipView = await tv.eval(`({ wave: !!${q(".layer-wave")}, run: document.querySelectorAll('.astro--run').length, log: [...document.querySelectorAll('.hud-log li, .hud-log p')].map((li) => li.textContent).join(' | ') })`);
  check("pular leva ao início da Missão 1 (10:30), registra no log, sem repetir a onda, uma vez só", skipped.phase === "DIAGNOSTIC" && skipped.events.filter((e) => e === "OPENING_SKIPPED").length === 1 && /10:(2\d|30)/.test(skipClock) && !skipView.wave && skipView.run === 0, { phase: skipped.phase, clock: skipClock, log: skipView.log.slice(0, 200) });

  /* ───────────── 3. Full HD: as dez subcenas sem corte */
  const hdLog = [];
  for (const [index, id] of SCENES.entries()) {
    const s4 = await seed({ phase: "OPENING", counts: FIVE, openingElapsedMs: Math.max(0, marks[id] - 1600) });
    await openTv(s4, { w: 1920, h: 1080, settle: 1300 });
    const view = await tvScene();
    const fit = await tv.eval(FIT);
    hdLog.push({ id, scene: view.scene, fit: fitOk(fit) ? "ok" : fit });
    if ([0, 4, 7, 9].includes(index)) await tv.shot(`fullhd_${String(index + 1).padStart(2, "0")}_cena_${id}.png`);
  }
  check("Full HD: texto e HUD sem corte, sem rolagem e sem sobreposição nas dez subcenas", hdLog.every((item) => item.fit === "ok" && item.scene === item.id), hdLog.filter((item) => item.fit !== "ok" || item.scene !== item.id));

  /* ───────────── 4. movimento reduzido e modo econômico */
  await tv.send("Emulation.setEmulatedMedia", { features: [{ name: "prefers-reduced-motion", value: "reduce" }] });
  const reducedLog = [];
  for (const [label, ms] of [["impacto", 28_000], ["cascata", 36_000], ["corrida", 76_000]]) {
    const s5 = await seed({ phase: "OPENING", counts: FIVE, openingElapsedMs: ms - 1600 });
    await openTv(s5);
    await tv.shot(`14_reduzido_${label}_4k.png`);
    reducedLog.push(await tv.eval(`({ label: ${JSON.stringify(label)}, cls: ${q(".living-map")}.className.includes('is-reduced'), flash: !!${q(".opening-flash")}, sweep: !!${q(".opening-sweep")}, run: document.querySelectorAll('.astro--run').length, scene: ${q(".opening-console")}?.dataset.scene, narration: ${q(".opening-console")}?.innerText.length ?? 0, story: [...document.querySelectorAll('.opening-console ol li')].length })`));
  }
  check("movimento reduzido: sem clarão, varredura nem corrida; história completa em texto", reducedLog.every((item) => item.cls && !item.flash && !item.sweep && item.run === 0 && item.narration > 80 && item.story >= 4), reducedLog);
  await tv.send("Emulation.setEmulatedMedia", { features: [{ name: "prefers-reduced-motion", value: "no-preference" }] });
  const s6 = await seed({ phase: "OPENING", counts: FIVE, openingElapsedMs: 36_000, economy: true });
  await openTv(s6);
  await tv.shot("15_economico_cascata_4k.png");
  const eco = await tv.eval(`({ cls: ${q(".living-map")}.className.includes('is-economy'), flash: !!${q(".opening-flash")}, sweep: !!${q(".opening-sweep")}, scene: ${q(".opening-console")}?.dataset.scene, failed: document.querySelectorAll('.plate--falha').length, summary: [...document.querySelectorAll('.opening-console p.is-shown')].map((p) => p.textContent) })`);
  check("modo econômico: estados discretos, setores em falha e texto causal visível", eco.cls && !eco.flash && !eco.sweep && eco.scene === "cascata" && eco.summary.length >= 2, eco);

  /* ───────────── 5. leitor de tela: história causal em ordem */
  const s7 = await seed({ phase: "OPENING", counts: FIVE, openingElapsedMs: 86_000 });
  await openTv(s7);
  const story = await tv.eval(`[...document.querySelectorAll('ol[aria-label="Abertura até aqui"] li')].map((li) => li.textContent)`);
  const ax = await tv.send("Accessibility.getFullAXTree");
  const axText = ax.nodes.map((node) => node.name?.value || "").join(" \n ");
  const order = ["tripulação descansa", "era conhecida", "ejeção precursora", "atinge Marte", "cai em cascata", "indisponível", "ainda está chegando", "contagem regressiva", "corre para os postos", "Missão 1"];
  const positions = order.map((needle) => story.findIndex((line) => line.includes(needle)));
  check("leitor de tela recebe as dez frases causais em ordem", story.length === 10 && positions.every((pos, i) => pos === i) && axText.includes("Abertura até aqui"), { linhas: story.length, positions });
  check("texto nunca diz que a tempestade chegou duas vezes", !/(chegou|atingiu) (de novo|novamente|outra vez|pela segunda vez)/i.test(story.join(" ")));

  /* ───────────── 6. equipes de 0, 1, 5 e 7 pessoas */
  const s8 = await seed({ phase: "OPENING", counts: { life_support: 0, energy: 1, biohabitat: 5, communications: 7 }, openingElapsedMs: 76_000 });
  await openTv(s8);
  await tv.shot("16_equipes_0_1_5_7_corrida_4k.png");
  const mixed = await tv.eval(`(() => { const out = {}; document.querySelectorAll('.layer-crew .astro').forEach((g) => { out[g.dataset.sector] = (out[g.dataset.sector] || 0) + 1; }); return { crew: out, scene: ${q(".opening-console")}?.dataset.scene }; })()`);
  check("0, 1, 5 e 7 por setor: abertura roda e mostra quem está cadastrado", mixed.scene === "corrida" && !mixed.crew.life_support && mixed.crew.energy === 1 && mixed.crew.biohabitat === 5 && mixed.crew.communications === 5, mixed);

  /* ───────────── 7. conclusão autônoma sem painel do administrador */
  await phone.send("Page.navigate", { url: "about:blank" });
  await adm.send("Page.navigate", { url: "about:blank" });
  await sleep(250);
  const s9 = await seed({ phase: "OPENING", counts: FIVE, openingElapsedMs: 88_500 });
  await openTv(s9, { settle: 2_200 });
  const tvOnly = await elapsed(s9);
  check("somente a TV aberta conclui a abertura e inicia a Missão 1", tvOnly.phase === "DIAGNOSTIC" && tvOnly.events.includes("OPENING_COMPLETED") && tvOnly.energy === 85, tvOnly);

  check("console sem erros nas três abas durante o ensaio", errors.length === 0, errors.slice(0, 5));
  if (pauseInfo) perf.pausa = pauseInfo;
} catch (error) {
  check("ensaio terminou sem exceção", false, String(error?.stack || error));
} finally {
  chrome.kill();
  const passed = results.filter((item) => item.ok).length;
  writeFileSync(join(OUT, "resultado_ensaio.json"), JSON.stringify({ quando: new Date().toISOString(), base: BASE, aprovados: passed, total: results.length, desempenho: perf, resultados: results }, null, 2));
  console.log(`\n${passed}/${results.length} verificações aprovadas`);
  process.exitCode = passed === results.length ? 0 : 1;
}
