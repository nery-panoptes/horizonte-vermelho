#!/usr/bin/env node
/**
 * Ensaio de navegador do mapa vivo da Base Horizonte na TV (D05).
 *
 * Sem dependências novas: dirige o Google Chrome instalado pelo protocolo DevTools (CDP) e
 * semeia sessões com o domínio real dentro da página. Precisa do servidor de desenvolvimento.
 *
 *   node tests/e2e/ensaio_mapa.mjs [URL_DEV]
 *
 * Saída: capturas e `resultado_ensaio.json` em 07_TESTES_E_ENSAIOS/capturas_d05_mapa/.
 * Não faz parte do `vitest run` (o nome não termina em .test/.spec).
 */
import { mkdirSync, writeFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import { launch, sleep } from "./lib/cdp.mjs";
import { liveCommands, seedSession } from "./lib/mapa_seed.mjs";

const BASE = (process.argv[2] || "http://localhost:5174").replace(/\/$/, "");
const HERE = dirname(fileURLToPath(import.meta.url));
const OUT = join(HERE, "../../../07_TESTES_E_ENSAIOS/capturas_d05_mapa");
mkdirSync(OUT, { recursive: true });

const results = [];
const check = (name, ok, detail = null) => {
  results.push({ name, ok: Boolean(ok), detail });
  console.log(`${ok ? "✓" : "✗"} ${name}${detail !== null ? ` · ${typeof detail === "string" ? detail : JSON.stringify(detail)}` : ""}`);
};
const q = (selector) => `document.querySelector(${JSON.stringify(selector)})`;
const FULL = { life_support: 7, energy: 7, biohabitat: 7, communications: 7 };
const FIVE = { life_support: 5, energy: 5, biohabitat: 5, communications: 5 };

const { chrome, page, errors } = await launch(OUT);
let seq = 0;

async function open(cfg, { w = 3840, h = 2160, settle = 2200 } = {}) {
  await page.viewport(w, h, 1);
  const sid = `mapa-${Date.now().toString(36)}-${seq++}`;
  await page.goto(`${BASE}/`, 250);
  await page.eval(`(sessionStorage.clear(), true)`);
  await page.eval(`(${seedSession.toString()})(${JSON.stringify({ ...cfg, sid })})`);
  await page.goto(`${BASE}/display/${sid}`, settle);
  await page.eval(`([...document.querySelectorAll('button')].find(b=>/sem áudio/i.test(b.textContent))?.click(), true)`);
  await sleep(500);
  return sid;
}
const live = (sid, commands) => page.eval(`(${liveCommands.toString()})(${JSON.stringify(sid)}, ${JSON.stringify(commands)})`);
const team = (sector, participantId, attemptId, correct, attemptNumber, missionId = "ensaio-missao") => ({ type: "SUBMIT_RESPONSE", actor: sector, attemptId, missionId, participantId, answer: correct ? 1 : 0, correct, attemptNumber });
const crewBySector = () => page.eval(`(() => { const out = {}; document.querySelectorAll('.layer-crew .astro').forEach((g) => { (out[g.dataset.sector] ||= []).push({ pid: g.dataset.participant, code: g.dataset.code, leader: g.dataset.leader === 'true' }); }); Object.values(out).forEach((list) => list.sort((a, b) => a.pid.localeCompare(b.pid))); return out; })()`);
const clickZone = (zone) => page.eval(`(${q(`.zone-hit[data-zone="${zone}"]`)}.dispatchEvent(new MouseEvent('click', { bubbles: true })), true)`).then(() => sleep(1000));

try {
  /* ───────────── visão geral 4K, 28 cadastrados e 20 visíveis */
  let sid = await open({ phase: "DIAGNOSTIC", counts: FULL });
  await page.shot("01_visao_geral_4k_28_cadastrados.png");
  const layout = await page.eval(`({ sw: document.documentElement.scrollWidth, sh: document.documentElement.scrollHeight, iw: innerWidth, ih: innerHeight, scale: ${q(".tv-stage")}.dataset.scale, sprites: document.querySelectorAll('.layer-crew .astro').length, leaders: document.querySelectorAll('.layer-crew .astro[data-leader="true"]').length, tags: [...document.querySelectorAll('.offframe-tag')].map((g) => g.textContent) })`);
  check("4K sem rolagem nem corte", layout.sw <= layout.iw && layout.sh <= layout.ih && layout.scale === "1.000", layout);
  check("28 cadastrados → 20 sprites", layout.sprites === 20, layout.sprites);
  check("liderança sempre visível (4 líderes)", layout.leaders === 4, layout.leaders);
  check("+2 fora de quadro em cada setor", layout.tags.length === 4 && layout.tags.every((text) => text.includes("+2")), layout.tags);
  const nodes = await page.eval(`document.querySelectorAll('svg.hv-map *').length`);
  check("nós SVG do mapa", nodes < 9000, nodes);

  /* desempenho em 4K: quadros por segundo com as animações vivas */
  const fps = await page.eval(`new Promise((resolve) => { let frames = 0; const start = performance.now(); const tick = () => { frames += 1; if (performance.now() - start < 4000) requestAnimationFrame(tick); else resolve(Math.round(frames / ((performance.now() - start) / 1000))); }; requestAnimationFrame(tick); })`);
  check("desempenho 4K (rAF, headless)", fps >= 30, `${fps} fps`);

  /* acessibilidade: árvore AX com as 12 áreas e lista textual */
  const ax = await page.send("Accessibility.getFullAXTree");
  const zoneButtons = ax.nodes.filter((node) => node.role?.value === "button" && /: (Operação|Em |Sem |Crítico|Restaurado|Atenção|Quarentena)/.test(node.name?.value || "")).map((node) => node.name.value.split(":")[0]);
  check("leitor de tela: 12 áreas como botões nomeados", new Set(zoneButtons).size === 12, [...new Set(zoneButtons)]);
  const list = await page.eval(`[...document.querySelectorAll('.room-list li')].map((li) => li.textContent.trim().slice(0, 60))`);
  check("lista textual acessível das áreas", list.length === 12, list.slice(0, 3));

  /* Full HD */
  await page.viewport(1920, 1080, 1);
  await sleep(700);
  await page.shot("02_visao_geral_full_hd.png");
  const hd = await page.eval(`({ sw: document.documentElement.scrollWidth, sh: document.documentElement.scrollHeight, iw: innerWidth, ih: innerHeight, scale: ${q(".tv-stage")}.dataset.scale })`);
  check("Full HD: palco em escala 0,5, sem rolagem", hd.scale === "0.500" && hd.sw <= hd.iw && hd.sh <= hd.ih, hd);
  await page.viewport(3840, 2160, 1);
  await sleep(500);

  /* foco e retorno em cada área principal */
  const focusShots = { life_support: "03_foco_suporte_vida.png", energy: "03_foco_energia.png", biohabitat: "03_foco_biohabitat.png", communications: "03_foco_comunicacao.png", dormitorio: "04_foco_dormitorio.png", refeitorio: "04_foco_refeitorio.png", hangar: "04_foco_hangar.png", piscina: "04_foco_piscina.png", bar: "04_foco_bar.png", nucleo: "04_foco_nucleo.png", enfermaria: "04_foco_enfermaria.png", doca: "04_foco_doca.png" };
  const focusResults = {};
  for (const [zone, file] of Object.entries(focusShots)) {
    await clickZone(zone);
    const title = await page.eval(`${q(".focus-panel h2")}?.textContent ?? null`);
    await page.shot(file);
    await page.key("Escape");
    await sleep(800);
    const back = await page.eval(`!${q(".focus-panel")} && ${q(".hv-map .cam")}.style.transform.includes("scale(1)")`);
    focusResults[zone] = { title, back };
  }
  check("foco e retorno nas 12 áreas", Object.values(focusResults).every((item) => item.title && item.back), focusResults);

  /* teclado: Tab, Enter, setas e Esc */
  await page.eval(`(document.activeElement?.blur?.(), document.body.focus(), true)`);
  let reached = null;
  for (let i = 0; i < 12 && !reached; i += 1) {
    await page.key("Tab");
    reached = await page.eval(`document.activeElement?.classList?.contains('zone-hit') ? document.activeElement.dataset.zone : null`);
  }
  await page.key("Enter");
  await sleep(900);
  const first = await page.eval(`${q(".focus-panel h2")}?.textContent ?? null`);
  await page.key("ArrowRight");
  await sleep(900);
  const second = await page.eval(`${q(".focus-panel h2")}?.textContent ?? null`);
  await page.key("Escape");
  await sleep(600);
  const closed = await page.eval(`!${q(".focus-panel")}`);
  check("teclado: Tab chega às áreas, Enter aproxima, → troca de sala sem recarregar, Esc volta", Boolean(reached && first && second && first !== second && closed), { reached, first, second, closed });
  await page.key("l");
  const listVisible = await page.eval(`!${q(".room-list")}.classList.contains('sr-only')`);
  await page.key("l");
  check("tecla L mostra a lista de áreas", listVisible);

  /* contraste: textos HTML do HUD e foco */
  await clickZone("energy");
  const contrast = await page.eval(`(() => {
    const parse = (c) => (c.match(/[\\d.]+/g) || []).map(Number);
    const lum = ([r, g, b]) => { const f = (v) => { v /= 255; return v <= 0.03928 ? v / 12.92 : Math.pow((v + 0.055) / 1.055, 2.4); }; return 0.2126 * f(r) + 0.7152 * f(g) + 0.0722 * f(b); };
    const bgOf = (el) => { while (el) { const c = parse(getComputedStyle(el).backgroundColor); if (c.length >= 3 && (c[3] === undefined || c[3] > 0.5)) return c; el = el.parentElement; } return [7, 9, 12]; };
    const out = [];
    document.querySelectorAll('.hud-phase h1, .hud-eyebrow, .hud-gauge__name, .hud-gauge__value, .hud-log__line span, .hud-storm, .focus-panel h2, .focus-facts dd, .focus-facts dt, .focus-crew__name, .focus-crew__role, .hud-hint, .hud-button').forEach((el) => {
      const a = lum(parse(getComputedStyle(el).color)); const b = lum(bgOf(el));
      out.push({ sel: el.className || el.tagName, ratio: Math.round(((Math.max(a, b) + 0.05) / (Math.min(a, b) + 0.05)) * 10) / 10 });
    });
    return out;
  })()`);
  const minContrast = Math.min(...contrast.map((item) => item.ratio));
  check("contraste mínimo dos textos do HUD ≥ 4,5:1", minContrast >= 4.5, { minimo: minContrast, piores: contrast.sort((a, b) => a.ratio - b.ratio).slice(0, 3) });
  const distinction = await page.eval(`(() => {
    const gauges = [...document.querySelectorAll('.hud-bottom .hud-gauge')].map((g) => ({ icon: g.querySelector('.hud-gauge__icon').textContent, name: g.querySelector('.hud-gauge__name').textContent, pattern: getComputedStyle(g.querySelector('.hud-gauge__fill')).backgroundImage.slice(0, 24) }));
    const plates = [...document.querySelectorAll('.layer-plates .plate')].map((p) => p.textContent);
    return { gauges, patterns: new Set(gauges.map((g) => g.pattern + g.icon)).size, plates };
  })()`);
  check("distinção por cor + símbolo + padrão + nome (recursos e placas)", distinction.patterns === 6 && distinction.plates.every((text) => /[✓⚙⚠⬣⊘●◌⛨◆]/.test(text)), distinction);
  await page.key("Escape");

  /* ───────────── 0, 1, 5 e 7 participantes por setor */
  sid = await open({ phase: "DIAGNOSTIC", counts: { life_support: 0, energy: 1, biohabitat: 5, communications: 7 } });
  const mixed = await crewBySector();
  const mixedTags = await page.eval(`[...document.querySelectorAll('.offframe-tag')].map((g) => g.dataset.sector + ':' + g.textContent)`);
  check("0/1/5/7 → 0/1/5/5 sprites e +2 fora de quadro só em Comunicação", !mixed.life_support && mixed.energy?.length === 1 && mixed.biohabitat?.length === 5 && mixed.communications?.length === 5 && mixedTags.length === 1 && mixedTags[0].startsWith("communications:+2"), { mixed: Object.fromEntries(Object.entries(mixed).map(([k, v]) => [k, v.length])), mixedTags });
  const emptyPlate = await page.eval(`${q('.plate--vazio')}?.textContent ?? null`);
  check("setor sem equipe aparece como “Sem equipe” (símbolo + palavra)", emptyPlate?.includes("Sem equipe"), emptyPlate);
  await page.shot("05_participantes_0_1_5_7.png");

  /* participante 6 ou 7 respondendo */
  const before = JSON.stringify(await crewBySector());
  await live(sid, [team("communications", "communications-p7", "att-p7-1", true, 1)]);
  await sleep(700);
  const p7 = await page.eval(`({ toast: ${q(".hud-toast")}?.textContent ?? null, acting: [...document.querySelectorAll('.layer-crew .astro--acao')].map((g) => g.dataset.sector), badge: ${q(".astro-badge")}?.textContent ?? null })`);
  check("participante 7 responde: nome real no HUD e astronauta visível em ação coletiva", p7.toast?.includes("Nara Silva") && /fora de quadro/i.test(p7.toast) && p7.acting.includes("communications"), p7);
  await page.shot("05b_participante_7_respondendo.png");
  check("sprites não mudam quando alguém fora de quadro responde", JSON.stringify(await crewBySector()) === before);

  /* ───────────── respostas: acerto, erro, erro repetido e tempo esgotado */
  sid = await open({ phase: "DIAGNOSTIC", counts: FIVE });
  const answerCases = [
    ["correct", team("energy", "energy-p2", "att-e-1", true, 1), "06a_resposta_acerto.png", "station-light--correct"],
    ["wrong", team("life_support", "life_support-p1", "att-v-1", false, 1), "06b_resposta_erro.png", "station-light--wrong"],
    ["repeat", team("life_support", "life_support-p1", "att-v-2", false, 2), "06c_resposta_erro_repetido.png", "station-light--repeat"],
    ["timeout", team("biohabitat", "biohabitat-p3", "timeout-r1-q9-biohabitat-p3", false, 3), "06d_resposta_tempo_esgotado.png", "station-light--timeout"],
  ];
  for (const [kind, command, file, lightClass] of answerCases) {
    await live(sid, [command]);
    await sleep(900);
    const seen = await page.eval(`({ light: !!${q("." + lightClass)}, toast: ${q(".hud-toast")}?.className ?? null, text: ${q(".hud-toast")}?.textContent ?? null, emerg: document.querySelectorAll('.astro--emerg').length, beacon: document.querySelectorAll('.beacon').length })`);
    const okKind = kind === "correct" ? seen.toast?.includes("--ok") : kind === "wrong" ? seen.toast?.includes("--warn") && /integridade −3/i.test(seen.text) : seen.toast?.includes("--crit") && seen.emerg > 0 && seen.beacon > 0;
    check(`resposta ${kind}: luz no equipamento, reação e perda no HUD`, seen.light && okKind, seen);
    await page.shot(file);
    await sleep(5400);
  }
  /* movimento uma vez por evento, nunca depois da recarga */
  await live(sid, [team("energy", "energy-p1", "att-e-2", true, 1)]);
  await sleep(500);
  const firedOnce = await page.eval(`!!${q(".hud-toast")}`);
  await page.reload(2200);
  await page.eval(`([...document.querySelectorAll('button')].find(b=>/sem áudio/i.test(b.textContent))?.click(), true)`);
  await sleep(600);
  const afterReload = await page.eval(`({ toast: !!${q(".hud-toast")}, acting: document.querySelectorAll('.astro--acao').length, seen: JSON.parse(sessionStorage.getItem('hv:map:seen:${sid}') || '[]').length })`);
  check("efeito dispara uma vez e não repete após recarregar", firedOnce && !afterReload.toast && afterReload.acting === 0 && afterReload.seen > 0, { firedOnce, ...afterReload });
  const logText = await page.eval(`${q(".hud-log")}.textContent`);
  check("diário da base em português legível (sem nomes técnicos de evento)", !/RESPONSE_SUBMITTED|PHASE_ENTERED/.test(logText) && /reparo/i.test(logText), logText.slice(0, 160));

  /* ───────────── estabilidade de identidade: recarga, remoção e transferência */
  sid = await open({ phase: "DIAGNOSTIC", counts: { life_support: 7, energy: 5, biohabitat: 3, communications: 2 } });
  const codesA = await crewBySector();
  await page.reload(2200);
  await sleep(400);
  const codesB = await crewBySector();
  check("identidades estáveis após recarga", JSON.stringify(codesA) === JSON.stringify(codesB));
  await live(sid, [{ type: "REMOVE_PARTICIPANT", actor: "admin", participantId: "energy-p3", reason: "ensaio" }]);
  await sleep(600);
  const codesC = await crewBySector();
  const keptEnergy = codesA.energy.filter((item) => item.pid !== "energy-p3");
  check("remoção não troca o rosto dos demais", JSON.stringify(codesC.energy) === JSON.stringify(keptEnergy) && JSON.stringify(codesC.life_support) === JSON.stringify(codesA.life_support), { antes: codesA.energy.map((i) => `${i.pid}=${i.code}`), depois: codesC.energy.map((i) => `${i.pid}=${i.code}`) });
  await live(sid, [{ type: "TRANSFER_LEADER", actor: "admin", sectorId: "biohabitat", participantId: "biohabitat-p2", newDeviceId: "aparelho-novo", reason: "ensaio" }]);
  await sleep(600);
  const codesD = await crewBySector();
  const faces = (list) => list.map((item) => `${item.pid}=${item.code}`).join();
  check("transferência de liderança: cada pessoa mantém o rosto, braçadeira muda de dono", faces(codesA.biohabitat) === faces(codesD.biohabitat) && codesD.biohabitat.find((item) => item.leader)?.pid === "biohabitat-p2", { antes: codesA.biohabitat, depois: codesD.biohabitat });

  /* ───────────── sequência da tempestade: antes → onda precursora → emergência */
  sid = await open({ phase: "SETUP", counts: FIVE });
  await page.shot("07a_antes_da_tempestade.png");
  const trainingHidden = await page.eval(`({ board: !!${q(".training-board")}, mapHidden: ${q(".tv-viewport")}?.hidden ?? null })`);
  check("antes do credenciamento a TV mantém somente o mapa, sem quadro didático", !trainingHidden.board && trainingHidden.mapHidden === false, trainingHidden);
  await live(sid, [{ type: "ENTER_PHASE", actor: "admin", phase: "WARMUP", durationMs: 720000 }]);
  await sleep(900);
  const credentials = await page.eval(`({ shield: [...document.querySelectorAll('.layer-shield text')].map((t) => t.textContent).join(), storm: ${q(".hud-storm")}.textContent, qr: !!${q(".setup-panel .qr-dock")} })`);
  check("depois da aula: orientações e credenciamento exibem os QR Codes", credentials.shield.includes("PRONTO") && credentials.storm.includes("prevista") && credentials.qr, credentials);
  await live(sid, [{ type: "ENTER_PHASE", actor: "admin", phase: "OPENING", durationMs: 90000 }]);
  await sleep(1200);
  check("abertura canônica começa no mapa (sequência completa em ensaio_abertura.mjs)", await page.eval(`${q(".living-map")}.className.includes('is-opening') && !!${q(".opening-console")}`));
  await live(sid, [{ type: "SKIP_OPENING", actor: "admin", runId: "@atual", diagnosticDurationMs: 630000 }]);
  await sleep(1500);
  await page.shot("07f_emergencia_setores_trabalhando.png");
  const emergency = await page.eval(`({ shield: [...document.querySelectorAll('.layer-shield text')].map((t) => t.textContent).join(), wave: !!${q(".layer-wave")}, running: document.querySelectorAll('.astro--run').length, storm: ${q(".hud-storm")}.textContent })`);
  check("após pular a abertura: emergência, escudo indisponível, onda não repetida", !emergency.wave && emergency.running === 0 && emergency.shield.includes("INDISPONÍVEL"), emergency);
  await page.reload(2200);
  await page.eval(`([...document.querySelectorAll('button')].find(b=>/sem áudio/i.test(b.textContent))?.click(), true)`);
  await sleep(500);
  check("onda não se repete após recarregar", await page.eval(`!${q(".layer-wave")} && document.querySelectorAll('.astro--run').length === 0`));

  /* ───────────── Phi: detecção, aproximação, votação, Hipátia e os dois ramos */
  await open({ phase: "CONTACT_ARMED", counts: FIVE });
  await page.shot("08a_phi_deteccao_radar.png");
  check("detecção: radar acusa objeto não identificado", await page.eval(`!!${q(".radar .blip")} && !!${q(".layer-phi .epsilon")}`));
  await open({ phase: "PHI_CONTACT", counts: FIVE });
  await sleep(2500);
  await page.shot("08b_phi_aproximacao_transmissao.png");
  const approach = await page.eval(`({ panel: !!${q(".tx-panel")}, art: ${q(".tx-panel .phi-frame img")}?.getAttribute("src"), tension: !!${q(".layer-phi .tension")}, dock: ${q('[data-door="doca-n"]')}?.dataset.state })`);
  check("aproximação: nave perto da doca, tensão, transmissão com a arte aprovada de Phi", approach.panel && approach.art?.endsWith("/phi/phi-conceito.svg") && approach.tension, approach);
  sid = await open({ phase: "VOTING", counts: FIVE, partialVotes: { life_support: "WELCOME", energy: "DENY" } });
  await page.shot("08c_phi_votacao.png");
  const lamps = await page.eval(`[...document.querySelectorAll('.vote-lamp')].map((g) => g.textContent)`);
  check("votação: setores mostram só “voto registrado”, sem revelar a escolha", lamps.filter((text) => text.includes("Voto registrado")).length === 2 && !lamps.join().match(/acolher|negar|WELCOME|DENY/i), lamps);
  await open({ phase: "HIPATIA", counts: FIVE });
  await page.shot("08d_phi_protocolo_hipatia.png");
  sid = await open({ phase: "VOTING", counts: FIVE });
  await live(sid, [
    { type: "CAST_VOTE", actor: "life_support", decision: "WELCOME" }, { type: "CAST_VOTE", actor: "energy", decision: "WELCOME" },
    { type: "CAST_VOTE", actor: "biohabitat", decision: "WELCOME" }, { type: "CAST_VOTE", actor: "communications", decision: "DENY" },
    { type: "RESOLVE_VOTE", actor: "admin" },
  ]);
  await sleep(1200);
  await page.shot("08e_phi_acolhimento.png");
  const welcomed = await page.eval(`({ phase: ${q(".hud-phase h1")}.textContent, art: ${q(".layer-phi .quarantine image")}?.getAttribute('href'), sealed: ${q('[data-door="doca-n"]')}?.dataset.state, enf: [...document.querySelectorAll('[data-door^="enf-"]')].map((d) => d.dataset.state), plate: ${q(".layer-plates")}.textContent.includes("Quarentena ativa"), dome: !!${q(".shield-dome")} })`);
  check("acolhimento: nave acoplada, quarentena ativa e tecnologia ainda lacrada", welcomed.art?.endsWith("/phi/phi-conceito.svg") && welcomed.sealed === "selada" && welcomed.enf.every((s) => s === "selada") && welcomed.plate && !welcomed.dome, welcomed);
  await clickZone("enfermaria");
  await page.shot("08f_phi_acolhimento_quarentena_foco.png");
  await page.key("Escape");
  await live(sid, [
    { type: "ENTER_PHASE", actor: "admin", phase: "STABILIZATION", durationMs: 12 * 60_000 },
    { type: "SUBMIT_RESPONSE", actor: "energy", attemptId: "ensaio-phi-analise", missionId: "EVENT:ENERGY-PHI", participantId: "energy-p1", answer: 1, correct: true, attemptNumber: 1 },
    { type: "SUBMIT_RESPONSE", actor: "energy", attemptId: "ensaio-phi-acoplamento", missionId: "EVENT:ENERGY-SHIELD", participantId: "energy-p1", answer: 1, correct: true, attemptNumber: 1 },
  ]);
  await sleep(800);
  await page.shot("08f2_phi_tecnologia_integrada_energia.png");
  const integrated = await page.eval(`({ dome: !!${q(".shield-dome")}, shield: ${q('.hud-gauge--shield .hud-gauge__value')}.textContent, log: ${q('.hud-log')}.textContent })`);
  check("Energia conclui a rodada exclusiva e integra a tecnologia de Phi", integrated.dome && integrated.shield === "25%" && integrated.log.includes("tecnologia de Phi"), integrated);
  sid = await open({ phase: "VOTING", counts: FIVE });
  await live(sid, [
    { type: "CAST_VOTE", actor: "life_support", decision: "DENY" }, { type: "CAST_VOTE", actor: "energy", decision: "DENY" },
    { type: "CAST_VOTE", actor: "biohabitat", decision: "DENY" }, { type: "CAST_VOTE", actor: "communications", decision: "WELCOME" },
    { type: "RESOLVE_VOTE", actor: "admin" },
  ]);
  await sleep(500);
  await page.shot("08g_phi_recusa_impacto.png");
  await sleep(6500);
  await page.shot("08h_phi_recusa_depois.png");
  const denied = await page.eval(`({ impact: !!${q(".layer-phi .impact")}, cracks: document.querySelectorAll('.crack').length, quarantine: !!${q(".layer-phi .quarantine")}, log: ${q(".hud-log")}.textContent })`);
  check("recusa: impacto externo e dano setorial, sem quarentena e sem morte", denied.impact && denied.cracks >= 3 && !denied.quarantine && !/morte|morreu|morto/i.test(denied.log), denied);

  /* frente da tempestade e desfecho */
  await open({ phase: "STABILIZATION", counts: FIVE });
  await page.shot("09a_frente_da_tempestade.png");
  await open({ phase: "RESULTS", counts: FIVE });
  await page.shot("09b_resultados_estavel.png");
  await open({ phase: "RESULTS", counts: FIVE, adjust: { oxygen: -80, hull: -80 } });
  await page.shot("09c_resultados_critico.png");
  check("desfecho segue o relatório (STABLE/CRITICAL)", await page.eval(`document.querySelector('.living-map').className.includes('outcome--critical')`));

  /* ───────────── pausa pedagógica */
  sid = await open({ phase: "DIAGNOSTIC", counts: FIVE });
  await live(sid, [{ type: "PAUSE_GLOBAL", actor: "admin", reason: "Mediação: revisar a proporção com a turma" }]);
  await sleep(900);
  await page.shot("10_pausa_pedagogica.png");
  const pauseA = await page.eval(`({ frame: ${q(".tv-pause")}?.textContent ?? null, play: getComputedStyle(${q(".radar-sweep")}).animationPlayState, clock: ${q(".hud-clock strong")}.textContent })`);
  await sleep(2200);
  const pauseB = await page.eval(`${q(".hud-clock strong")}.textContent`);
  check("pausa: moldura calma, “nada foi perdido”, relógio e animações congelados", pauseA.frame?.includes("Nada foi perdido") && pauseA.play === "paused" && pauseA.clock === pauseB, { ...pauseA, depois: pauseB });
  await live(sid, [{ type: "RESUME_GLOBAL", actor: "admin" }]);
  await sleep(900);
  check("retomada: moldura some e animações voltam", await page.eval(`!${q(".tv-pause")} && getComputedStyle(${q(".radar-sweep")}).animationPlayState === 'running'`));

  /* ───────────── modo econômico e movimento reduzido */
  await page.key("e");
  await sleep(300);
  const economy = await page.eval(`({ cls: ${q(".living-map")}.className.includes('is-economy'), anim: getComputedStyle(${q(".radar-sweep")}).animationName, decor: getComputedStyle(${q(".decor")}).display, stored: localStorage.getItem('hv:tv:economico') })`);
  check("modo econômico (tecla E): sem animação contínua, sem camadas decorativas, preferência salva", economy.cls && economy.anim === "none" && economy.decor === "none" && economy.stored === "1", economy);
  await page.shot("11a_modo_economico.png");
  await page.key("e");
  await page.send("Emulation.setEmulatedMedia", { features: [{ name: "prefers-reduced-motion", value: "reduce" }] });
  sid = await open({ phase: "SETUP", counts: FIVE });
  await live(sid, [{ type: "ENTER_PHASE", actor: "admin", phase: "WARMUP", durationMs: 720000 }]);
  await sleep(500);
  await live(sid, [{ type: "ENTER_PHASE", actor: "admin", phase: "OPENING", durationMs: 90000 }]);
  await sleep(300);
  await live(sid, [{ type: "SKIP_OPENING", actor: "admin", runId: "@atual", diagnosticDurationMs: 630000 }]);
  await sleep(600);
  const reduced = await page.eval(`({ cls: ${q(".living-map")}.className.includes('is-reduced'), wave: !!${q(".layer-wave")}, run: document.querySelectorAll('.astro--run').length, anim: getComputedStyle(${q(".radar-sweep")}).animationName, transition: getComputedStyle(${q(".hv-map .cam")}).transitionDuration })`);
  check("movimento reduzido: sem clarão nem corrida, tripulação já nos postos, sem animação", reduced.cls && !reduced.wave && reduced.run === 0 && reduced.anim === "none", reduced);
  await page.shot("11b_movimento_reduzido_apos_onda.png");
  await page.send("Emulation.setEmulatedMedia", { features: [{ name: "prefers-reduced-motion", value: "no-preference" }] });

  check("console sem erros durante o ensaio", errors.length === 0, errors.slice(0, 5));
} catch (error) {
  check("ensaio terminou sem exceção", false, String(error?.stack || error));
} finally {
  chrome.kill();
  const passed = results.filter((item) => item.ok).length;
  writeFileSync(join(OUT, "resultado_ensaio.json"), JSON.stringify({ quando: new Date().toISOString(), base: BASE, aprovados: passed, total: results.length, resultados: results }, null, 2));
  console.log(`\n${passed}/${results.length} verificações aprovadas`);
  process.exitCode = passed === results.length ? 0 : 1;
}
