import fs from "node:fs/promises";
import path from "node:path";
import { pathToFileURL } from "node:url";
import {
  Presentation,
  PresentationFile,
} from "/Users/inovacao/.cache/codex-runtimes/codex-primary-runtime/dependencies/node/node_modules/@oai/artifact-tool/dist/artifact_tool.mjs";

const ROOT = "/Users/inovacao/Documents/OFICINA ALGEBRA P ENSINO";
const CODE = path.join(ROOT, "02_CODIGO_JOGO");
const SKILL_DIR = "/Users/inovacao/.codex/plugins/cache/openai-primary-runtime/presentations/26.1205.12249/skills/presentations";
const RUNTIME_PYTHON = "/Users/inovacao/.cache/codex-runtimes/codex-primary-runtime/dependencies/python/bin/python3";
const BUILD = path.join(CODE, "tmp", "slides_build_v6");
const OUTPUT = path.join(ROOT, "06_SLIDES");
const FINAL = path.join(OUTPUT, "horizonte_vermelho_apresentacao_final_v6.pptx");
const ASSET_TMP = path.join(CODE, "tmp", "slides_v6_assets");

const W = 1280;
const H = 720;
const C = {
  space: "#070A0E",
  night: "#0C1118",
  steel: "#171D25",
  steel2: "#242C37",
  line: "#47515F",
  ivory: "#F2E9CF",
  pale: "#E7ECF3",
  muted: "#AAB4C5",
  mars: "#A8442D",
  mars2: "#682315",
  rust: "#D66A3E",
  cyan: "#3BD7EF",
  amber: "#FFB11B",
  green: "#55D67B",
  violet: "#9C7AFF",
  red: "#FF5F50",
  black: "#000000",
  white: "#FFFFFF",
};

const DISPLAY = "DIN Alternate";
const BODY = "Avenir Next";
const MONO = "Andale Mono";

async function blob(file) {
  return fs.readFile(file);
}

const IMG = {
  map: await blob(path.join(ASSET_TMP, "quicklook", "styleframe-tv-mapa.svg.png")),
  phiFrame: await blob(path.join(ASSET_TMP, "quicklook", "styleframe-tv-contato-phi.svg.png")),
  training: await blob(path.join(ASSET_TMP, "quicklook", "styleframe-treinamento.svg.png")),
  phi: await blob(path.join(CODE, "public", "phi", "phi-conceito.png")),
  tVida: await blob(path.join(ROOT, "07_TESTES_E_ENSAIOS", "capturas_d05_terminais", "01_terminal_vida_390x844.png")),
  tEnergia: await blob(path.join(ROOT, "07_TESTES_E_ENSAIOS", "capturas_d05_terminais", "01_terminal_energia_390x844.png")),
  tBio: await blob(path.join(ROOT, "07_TESTES_E_ENSAIOS", "capturas_d05_terminais", "01_terminal_bio_390x844.png")),
  tCom: await blob(path.join(ROOT, "07_TESTES_E_ENSAIOS", "capturas_d05_terminais", "01_terminal_com_390x844.png")),
  astronauts: await blob(path.join(ROOT, "03_ARTE_2D", "identidade", "propostas_claude", "banco_astronautas", "pranchas", "prancha_enquadramento_25d.png")),
};

function shape(slide, position, fill, line = fill, geometry = "rect", options = {}) {
  const item = slide.shapes.add({
    name: options.name,
    geometry,
    position,
    fill,
    line: { style: "solid", fill: line, width: options.lineWidth ?? 1 },
  });
  if (options.rotation) item.rotation = options.rotation;
  if (options.shadow) item.shadow = options.shadow;
  if (options.className) item.className = options.className;
  return item;
}

function text(slide, value, position, options = {}) {
  const box = slide.shapes.add({
    name: options.name,
    geometry: "textbox",
    position,
    fill: options.fill ?? "none",
    line: { style: "solid", fill: options.line ?? "none", width: options.lineWidth ?? 0 },
  });
  box.text = value;
  box.text.style = {
    typeface: options.typeface ?? BODY,
    fontSize: options.fontSize ?? "18pt",
    color: options.color ?? C.pale,
    bold: options.bold ?? false,
    italic: options.italic ?? false,
    alignment: options.alignment ?? "left",
    verticalAlignment: options.verticalAlignment ?? "middle",
    autoFit: options.autoFit ?? "shrinkText",
    wrap: "square",
    insets: options.insets ?? 0,
  };
  if (options.rotation) box.rotation = options.rotation;
  return box;
}

function addImage(slide, data, position, options = {}) {
  const image = slide.images.add({
    blob: data,
    contentType: "image/png",
    alt: options.alt ?? "Elemento visual do projeto Horizonte Vermelho",
    fit: options.fit ?? "cover",
    position,
  });
  if (options.rotation) image.rotation = options.rotation;
  if (options.flipHorizontal) image.flipHorizontal = true;
  return image;
}

function grid(slide, color = "#2A3642") {
  for (let x = 0; x <= W; x += 64) {
    shape(slide, { left: x, top: 0, width: 1, height: H }, `${color}/18`, `${color}/18`);
  }
  for (let y = 0; y <= H; y += 64) {
    shape(slide, { left: 0, top: y, width: W, height: 1 }, `${color}/18`, `${color}/18`);
  }
}

function statusDot(slide, x, y, color) {
  shape(slide, { left: x + 5, top: y + 6, width: 18, height: 18 }, `${color}/26`, `${color}/26`, "ellipse");
  shape(slide, { left: x + 10, top: y + 11, width: 8, height: 8 }, color, color, "ellipse");
}

function topBar(slide, section, number, accent = C.cyan) {
  shape(slide, { left: 0, top: 0, width: W, height: 52 }, C.space, C.space);
  shape(slide, { left: 0, top: 51, width: W, height: 2 }, accent, accent);
  shape(slide, { left: 42, top: 13, width: 380, height: 25 }, C.steel, accent, "roundRect", { lineWidth: 1 });
  text(slide, `BASE HORIZONTE · ${section.toUpperCase()}`, { left: 57, top: 14, width: 350, height: 23 }, { fontSize: "9pt", typeface: MONO, bold: true, color: accent });
  statusDot(slide, 1118, 13, C.green);
  text(slide, String(number).padStart(2, "0"), { left: 1150, top: 13, width: 70, height: 24 }, { fontSize: "10pt", typeface: MONO, bold: true, color: C.muted, alignment: "right" });
}

function background(slide, accent = C.cyan, options = {}) {
  slide.background.fill = C.night;
  if (options.grid !== false) grid(slide);
  shape(slide, { left: -180, top: 530, width: 670, height: 260 }, `${C.mars2}/34`, `${C.mars2}/34`, "ellipse", { rotation: -12 });
  shape(slide, { left: 1040, top: -120, width: 360, height: 360 }, `${accent}/10`, `${accent}/10`, "ellipse");
}

function heading(slide, title, subtitle, accent = C.cyan) {
  text(slide, title, { left: 58, top: 72, width: 1120, height: 60 }, { fontSize: "34pt", typeface: DISPLAY, bold: true, color: C.ivory, verticalAlignment: "bottom" });
  if (subtitle) text(slide, subtitle, { left: 60, top: 136, width: 1120, height: 42 }, { fontSize: "14pt", color: C.muted, verticalAlignment: "top" });
  shape(slide, { left: 58, top: 184, width: 520, height: 3 }, accent, accent);
  shape(slide, { left: 584, top: 181, width: 11, height: 9 }, accent, accent, "diamond");
}

function note(slide, value) {
  slide.speakerNotes.text = value;
  slide.speakerNotes.setVisible(true);
}

function panel(slide, position, accent = C.cyan, options = {}) {
  const shadowPos = { left: position.left + 10, top: position.top + 12, width: position.width, height: position.height };
  shape(slide, shadowPos, "#000000/42", "#000000/42", options.geometry ?? "roundRect", { rotation: options.rotation ?? 0 });
  return shape(slide, position, options.fill ?? C.steel, options.line ?? accent, options.geometry ?? "roundRect", { rotation: options.rotation ?? 0, lineWidth: options.lineWidth ?? 2 });
}

function label(slide, value, x, y, width, accent = C.cyan, options = {}) {
  panel(slide, { left: x, top: y, width, height: options.height ?? 34 }, accent, { fill: options.fill ?? C.space, lineWidth: 1, rotation: options.rotation ?? 0 });
  text(slide, value.toUpperCase(), { left: x + 12, top: y + 3, width: width - 24, height: (options.height ?? 34) - 6 }, { fontSize: options.fontSize ?? "10pt", typeface: MONO, bold: true, color: accent, alignment: options.alignment ?? "center", rotation: options.rotation ?? 0 });
}

function chip(slide, x, y, size, accent, symbol, rotation = 0) {
  shape(slide, { left: x + 8, top: y + 10, width: size, height: size }, "#000000/50", "#000000/50", "roundRect", { rotation });
  shape(slide, { left: x, top: y, width: size, height: size }, accent, C.ivory, "roundRect", { rotation, lineWidth: 2 });
  shape(slide, { left: x + 10, top: y + 10, width: size - 20, height: size - 20 }, `${C.space}/28`, `${C.space}/28`, "roundRect", { rotation });
  text(slide, symbol, { left: x + 8, top: y + 5, width: size - 16, height: size - 10 }, { fontSize: `${Math.round(size * 0.32)}pt`, typeface: DISPLAY, bold: true, color: C.ivory, alignment: "center", rotation });
}

function imagePanel(slide, data, position, accent, options = {}) {
  panel(slide, position, accent, { fill: C.space, rotation: options.rotation ?? 0, lineWidth: options.lineWidth ?? 2 });
  const inset = options.inset ?? 10;
  return addImage(slide, data, { left: position.left + inset, top: position.top + inset, width: position.width - inset * 2, height: position.height - inset * 2 }, { fit: options.fit ?? "cover", alt: options.alt, rotation: options.rotation ?? 0 });
}

function consoleCard(slide, x, y, width, height, headingText, body, accent, code) {
  panel(slide, { left: x, top: y, width, height }, accent, { fill: C.steel });
  shape(slide, { left: x, top: y, width: width, height: 38 }, `${accent}/18`, accent, "roundRect", { lineWidth: 1 });
  text(slide, code, { left: x + 14, top: y + 7, width: 60, height: 24 }, { fontSize: "9pt", typeface: MONO, bold: true, color: accent });
  text(slide, headingText, { left: x + 76, top: y + 4, width: width - 92, height: 30 }, { fontSize: "15pt", typeface: DISPLAY, bold: true, color: C.ivory });
  text(slide, body, { left: x + 18, top: y + 52, width: width - 36, height: height - 68 }, { fontSize: "12pt", color: C.pale, verticalAlignment: "top" });
}

function block3d(slide, x, y, width, height, depth, color, labelText) {
  shape(slide, { left: x + depth, top: y - depth, width, height }, `${color}/45`, `${color}/70`, "rect");
  shape(slide, { left: x, top: y, width, height }, color, C.ivory, "rect", { lineWidth: 1 });
  shape(slide, { left: x + width, top: y - depth, width: depth, height: height + depth }, `${color}/64`, `${color}/64`, "parallelogram");
  text(slide, labelText, { left: x + 6, top: y + 4, width: width - 12, height: height - 8 }, { fontSize: "16pt", typeface: MONO, bold: true, color: C.space, alignment: "center" });
}

const presentation = Presentation.create({ slideSize: { width: W, height: H } });

// 1. Capa — cenário do projeto e composição editorial em profundidade.
{
  const s = presentation.slides.add();
  s.background.fill = C.space;
  addImage(s, IMG.map, { left: 560, top: 0, width: 720, height: 720 }, { fit: "cover", alt: "Mapa 2,5D da Base Horizonte" });
  shape(s, { left: 0, top: 0, width: 780, height: H }, C.space, C.space, "rect");
  shape(s, { left: 620, top: 0, width: 240, height: H }, `${C.space}/82`, `${C.space}/82`, "rect");
  shape(s, { left: 0, top: 0, width: 12, height: H }, C.mars, C.mars);
  grid(s, "#24313C");
  label(s, "Missão didática · Marte", 66, 66, 290, C.rust, { alignment: "left" });
  text(s, "HORIZONTE\nVERMELHO", { left: 66, top: 128, width: 560, height: 190 }, { fontSize: "49pt", typeface: DISPLAY, bold: true, color: C.ivory, verticalAlignment: "middle" });
  text(s, "Oficina introdutória de sequências, progressão aritmética e progressão geométrica", { left: 68, top: 330, width: 490, height: 102 }, { fontSize: "19pt", color: C.pale, verticalAlignment: "top" });
  label(s, "1º ano do Ensino Médio", 68, 468, 250, C.cyan);
  label(s, "105 minutos", 334, 468, 170, C.amber);
  text(s, "José Nery · Lucas Oliveira · Isis Rocha", { left: 68, top: 565, width: 500, height: 34 }, { fontSize: "13pt", color: C.ivory });
  text(s, "Universidade de Brasília · Álgebra para o Ensino 1", { left: 68, top: 607, width: 520, height: 28 }, { fontSize: "10pt", typeface: MONO, color: C.muted });
  chip(s, 1080, 44, 84, C.cyan, "O₂", 7);
  chip(s, 1148, 570, 76, C.amber, "⚡", -8);
  chip(s, 585, 548, 70, C.violet, "Φ", 9);
  note(s, "Abra a apresentação antes da chegada do público. Esta capa pode permanecer na TV enquanto a sala é organizada.");
}

// 2. Plano de voo.
{
  const s = presentation.slides.add(); background(s, C.amber); topBar(s, "Plano de voo", 2, C.amber); heading(s, "A rota da oficina", "A matemática vem antes da emergência. A narrativa começa somente após o credenciamento.", C.amber);
  const steps = [
    ["01", "Aula introdutória", "18 min", C.cyan],
    ["02", "Regras e credenciamento", "12 min", C.amber],
    ["03", "Missão em Marte", "45 min", C.rust],
    ["04", "Formalização", "15 min", C.violet],
    ["05", "Apreciação e projeções", "15 min", C.green],
  ];
  shape(s, { left: 78, top: 424, width: 1110, height: 8 }, C.steel2, C.steel2, "roundRect");
  steps.forEach(([n, titleText, duration, color], index) => {
    const x = 70 + index * 232;
    const y = 246 + (index % 2) * 30;
    panel(s, { left: x, top: y, width: 200, height: 206 }, color, { fill: C.steel, rotation: index % 2 ? 1.5 : -1.5 });
    text(s, n, { left: x + 18, top: y + 14, width: 52, height: 44 }, { fontSize: "23pt", typeface: MONO, bold: true, color, rotation: index % 2 ? 1.5 : -1.5 });
    text(s, titleText, { left: x + 18, top: y + 67, width: 164, height: 72 }, { fontSize: "17pt", typeface: DISPLAY, bold: true, color: C.ivory, verticalAlignment: "top", rotation: index % 2 ? 1.5 : -1.5 });
    label(s, duration, x + 28, y + 151, 142, color, { rotation: index % 2 ? 1.5 : -1.5 });
    shape(s, { left: x + 89, top: 411, width: 20, height: 20 }, color, C.ivory, "ellipse", { lineWidth: 2 });
  });
  panel(s, { left: 170, top: 536, width: 940, height: 80 }, C.amber, { fill: C.space });
  text(s, "ENSINAR  →  ORGANIZAR  →  INVESTIGAR  →  SISTEMATIZAR  →  REFLETIR", { left: 192, top: 554, width: 896, height: 42 }, { fontSize: "16pt", typeface: MONO, bold: true, color: C.ivory, alignment: "center" });
  note(s, "Explique a ordem sem antecipar Phi. Informe que a aula introdutória não possui penalidade e que a emergência ainda não começou.");
}

// 3. Sequências.
{
  const s = presentation.slides.add(); background(s, C.cyan); topBar(s, "Centro de treinamento", 3, C.cyan); heading(s, "Sequência: uma lista ordenada com regra", "Observar termos não basta. Precisamos justificar a regra usada para prever.", C.cyan);
  imagePanel(s, IMG.training, { left: 704, top: 215, width: 516, height: 360 }, C.cyan, { fit: "cover", alt: "Treinamento pré-missão com blocos de PA e PG" });
  label(s, "Módulo 01 · Reconhecimento", 84, 222, 354, C.cyan, { alignment: "left" });
  panel(s, { left: 74, top: 276, width: 560, height: 178 }, C.cyan, { fill: C.space });
  text(s, "1   1   2   3   5   8   …", { left: 100, top: 304, width: 508, height: 62 }, { fontSize: "31pt", typeface: MONO, bold: true, color: C.ivory, alignment: "center" });
  text(s, "Cada termo, a partir do terceiro, soma os dois anteriores.", { left: 112, top: 374, width: 484, height: 48 }, { fontSize: "14pt", color: C.muted, alignment: "center" });
  consoleCard(s, 74, 486, 560, 136, "Pergunta de investigação", "Qual seria o próximo termo? Há outra regra coerente com os mesmos seis valores?", C.amber, "Q-01");
  chip(s, 638, 510, 64, C.amber, "?", 8);
  note(s, "Pergunte antes de explicar. Aceite respostas diferentes se vierem acompanhadas de uma regra coerente. Depois, apresente a regra de Fibonacci como um exemplo, não como a única continuação logicamente possível.");
}

// 4. PA.
{
  const s = presentation.slides.add(); background(s, C.cyan); topBar(s, "Centro de treinamento", 4, C.cyan); heading(s, "PA: o crescimento acontece por adição", "Compare termos consecutivos e procure uma diferença constante.", C.cyan);
  label(s, "Módulo 02 · Progressão aritmética", 72, 210, 384, C.cyan, { alignment: "left" });
  const vals = [[2, 0], [5, 1], [8, 2], [11, 3], [14, 4]];
  vals.forEach(([value, index]) => {
    const h = 58 + index * 28;
    block3d(s, 92 + index * 126, 510 - h, 90, h, 14, C.cyan, String(value));
    if (index < 4) label(s, "+3", 184 + index * 126, 456 - index * 28, 58, C.ivory, { height: 28, fontSize: "9pt" });
  });
  consoleCard(s, 758, 222, 450, 136, "Recorrência", "Próximo termo = termo anterior + razão", C.cyan, "PA-R");
  consoleCard(s, 758, 382, 450, 174, "Termo geral", "aₙ = a₁ + (n − 1)r\n\nNeste exemplo: a₁ = 2 e r = 3.", C.amber, "PA-N");
  label(s, "Diferença constante", 802, 584, 362, C.cyan);
  note(s, "Calcule as quatro diferenças com o grupo. Destaque que a razão da PA pode ser positiva, negativa ou nula.");
}

// 5. PG.
{
  const s = presentation.slides.add(); background(s, C.violet); topBar(s, "Centro de treinamento", 5, C.violet);
  text(s, "PG: o crescimento acontece por multiplicação", { left: 58, top: 72, width: 1120, height: 60 }, { fontSize: "30pt", typeface: DISPLAY, bold: true, color: C.ivory, verticalAlignment: "bottom" });
  text(s, "Compare termos consecutivos e procure um quociente constante.", { left: 60, top: 136, width: 1120, height: 42 }, { fontSize: "14pt", color: C.muted, verticalAlignment: "top" });
  shape(s, { left: 58, top: 184, width: 520, height: 3 }, C.violet, C.violet);
  shape(s, { left: 584, top: 181, width: 11, height: 9 }, C.violet, C.violet, "diamond");
  label(s, "Módulo 03 · Progressão geométrica", 72, 210, 384, C.violet, { alignment: "left" });
  const groups = [1, 2, 4, 8];
  groups.forEach((count, index) => {
    const centerX = 130 + index * 164;
    for (let j = 0; j < count; j++) {
      const row = Math.floor(j / 4);
      const col = j % 4;
      shape(s, { left: centerX + col * 23, top: 420 - row * 42, width: 20, height: 38 }, C.violet, C.ivory, "ellipse", { lineWidth: 1 });
    }
    label(s, String(count), centerX - 8, 486, 114, C.violet);
    if (index < 3) label(s, "×2", centerX + 104, 404, 56, C.ivory, { height: 28, fontSize: "9pt" });
  });
  consoleCard(s, 758, 222, 450, 136, "Recorrência", "Próximo termo = termo anterior × razão", C.violet, "PG-R");
  consoleCard(s, 758, 382, 450, 174, "Termo geral", "aₙ = a₁ · q⁽ⁿ⁻¹⁾\n\nNeste exemplo: a₁ = 1 e q = 2.", C.green, "PG-N");
  label(s, "Quociente constante", 802, 584, 362, C.violet);
  note(s, "Calcule os quocientes com o grupo. Compare o crescimento multiplicativo com o crescimento aditivo da PA.");
}

// 6. Diagnóstico.
{
  const s = presentation.slides.add(); background(s, C.amber); topBar(s, "Diagnóstico sem penalidade", 6, C.amber); heading(s, "Três sinais para classificar", "Conversem, registrem a regra no papel e justifiquem o próximo termo.", C.amber);
  const cards = [
    ["SINAL A", "2, 5, 8, 11, …", "PA, PG ou outra?\nRazão? Próximo termo?", C.cyan],
    ["SINAL B", "5, 10, 20, 40, …", "PA, PG ou outra?\nRazão? Próximo termo?", C.violet],
    ["SINAL C", "1, 4, 9, 16, …", "PA, PG ou outra?\nQual regra justifica?", C.amber],
  ];
  cards.forEach(([head, seq, body, color], index) => {
    const x = 62 + index * 404;
    panel(s, { left: x, top: 222, width: 368, height: 300 }, color, { fill: C.steel, rotation: index === 1 ? 0 : index === 0 ? -1.4 : 1.4 });
    label(s, head, x + 24, 244, 160, color, { rotation: index === 1 ? 0 : index === 0 ? -1.4 : 1.4 });
    text(s, seq, { left: x + 28, top: 302, width: 312, height: 70 }, { fontSize: "23pt", typeface: MONO, bold: true, color: C.ivory, alignment: "center", rotation: index === 1 ? 0 : index === 0 ? -1.4 : 1.4 });
    text(s, body, { left: x + 36, top: 390, width: 296, height: 94 }, { fontSize: "14pt", color: C.pale, alignment: "center", rotation: index === 1 ? 0 : index === 0 ? -1.4 : 1.4 });
  });
  panel(s, { left: 210, top: 560, width: 860, height: 68 }, C.green, { fill: C.space });
  text(s, "SEM CRONÔMETRO   ·   SEM PERDA DE INTEGRIDADE   ·   CORREÇÃO COLETIVA", { left: 232, top: 576, width: 816, height: 36 }, { fontSize: "13pt", typeface: MONO, bold: true, color: C.ivory, alignment: "center" });
  note(s, "Respostas: A é PA, r = 3, próximo 14. B é PG, q = 2, próximo 80. C não é PA nem PG; são quadrados perfeitos, próximo 25. Esta etapa não altera recursos.");
}

// 7. Regras.
{
  const s = presentation.slides.add(); background(s, C.amber); topBar(s, "Briefing", 7, C.amber); heading(s, "Antes de assumir o posto", "Cada setor trabalha com um terminal, um Líder e responsabilidades nominais.", C.amber);
  imagePanel(s, IMG.tEnergia, { left: 822, top: 204, width: 262, height: 438 }, C.amber, { fit: "contain", rotation: 2.3, alt: "Terminal setorial inspirado no Pip-Boy" });
  chip(s, 1054, 538, 82, C.amber, "⚡", -8);
  const rules = [
    ["01", "Líder e porta-voz", "Quem escaneia o QR cadastra a equipe e concentra a comunicação operacional.", C.cyan],
    ["02", "Raciocínio no papel", "A equipe discute a estratégia, mas a missão identifica quem responde.", C.green],
    ["03", "Erro gera consequência", "A resposta incorreta reduz tempo e integridade, libera pistas e permite recalcular.", C.red],
    ["04", "Pausa Pedagógica", "Dúvidas coletivas congelam tempo, missões, áudio e eventos.", C.amber],
    ["05", "Sistema interdependente", "A base só sobrevive quando os quatro setores compartilham resultados.", C.violet],
  ];
  rules.forEach(([n, h, b, color], index) => {
    const x = index % 2 === 0 ? 58 : 408;
    const y = 214 + Math.floor(index / 2) * 136;
    consoleCard(s, x, y, index === 4 ? 716 : 322, 112, h, b, color, n);
  });
  note(s, "Somente agora apresente os QR Codes e faça o credenciamento. Reforce que cada setor aceita de um a sete integrantes e que o Líder não responde automaticamente pelas missões dos colegas.");
}

// 8. Setores e terminais.
{
  const s = presentation.slides.add(); background(s, C.cyan); topBar(s, "Credenciamento", 8, C.cyan); heading(s, "Quatro setores. Uma única base.", "Cada terminal tem identidade visual própria, mas todos pertencem ao mesmo sistema.", C.cyan);
  const terminals = [
    [IMG.tVida, C.cyan, "SUPORTE À VIDA", "O₂ · pressão · filtragem", -3],
    [IMG.tEnergia, C.amber, "ENERGIA", "rede · núcleo · escudo", 2],
    [IMG.tBio, C.green, "BIOHABITAT", "cultivo · contenção", -1],
    [IMG.tCom, C.violet, "COMUNICAÇÃO", "radar · enlace · trajetória", 3],
  ];
  terminals.forEach(([data, color, h, b, rot], index) => {
    const x = 58 + index * 302;
    imagePanel(s, data, { left: x, top: 210, width: 236, height: 370 }, color, { fit: "contain", rotation: rot, alt: `Terminal de ${h}` });
    label(s, h, x + 18, 594, 200, color, { rotation: rot });
    text(s, b, { left: x + 22, top: 634, width: 194, height: 26 }, { fontSize: "9pt", typeface: MONO, color: C.muted, alignment: "center", rotation: rot });
  });
  note(s, "Distribua os crachás físicos aos quatro Líderes depois do cadastro. Confirme nomes e quantidade antes de iniciar a abertura narrativa.");
}

// 9. Abertura da emergência.
{
  const s = presentation.slides.add();
  s.background.fill = C.space;
  addImage(s, IMG.map, { left: 0, top: 0, width: W, height: H }, { fit: "cover", alt: "Base Horizonte vista em corte" });
  shape(s, { left: 0, top: 0, width: W, height: H }, `${C.space}/58`, `${C.space}/58`);
  shape(s, { left: 0, top: 0, width: 510, height: H }, `${C.space}/94`, `${C.space}/94`);
  shape(s, { left: 0, top: 0, width: 12, height: H }, C.rust, C.rust);
  label(s, "Início da operação", 58, 70, 250, C.rust, { alignment: "left" });
  text(s, "A ONDA\nPRECURSORA\nCHEGOU.", { left: 58, top: 136, width: 430, height: 245 }, { fontSize: "44pt", typeface: DISPLAY, bold: true, color: C.ivory, verticalAlignment: "middle" });
  text(s, "A primeira descarga queimou sistemas críticos. A frente principal está a caminho.", { left: 60, top: 412, width: 392, height: 92 }, { fontSize: "18pt", color: C.pale, verticalAlignment: "top" });
  label(s, "Assumam seus postos", 60, 556, 330, C.amber, { alignment: "left", height: 46, fontSize: "14pt" });
  panel(s, { left: 836, top: 82, width: 360, height: 166 }, C.red, { fill: `${C.space}/88` });
  text(s, "T − 43:30", { left: 862, top: 106, width: 308, height: 78 }, { fontSize: "36pt", typeface: MONO, bold: true, color: C.amber, alignment: "center" });
  text(s, "FRENTE PRINCIPAL", { left: 874, top: 190, width: 284, height: 30 }, { fontSize: "10pt", typeface: MONO, bold: true, color: C.red, alignment: "center" });
  chip(s, 1095, 552, 88, C.red, "!", -7);
  note(s, "A partir daqui, não use os slides como tela principal. Ative a Estação na TV e deixe a cinemática contar a emergência. A tempestade era prevista, mas a onda precursora chegou antes, derrubou energia e impediu a ativação do escudo.");
}

// 10. Apoio ao trio durante a missão.
{
  const s = presentation.slides.add(); background(s, C.rust, { grid: false }); topBar(s, "Apoio do apresentador", 10, C.rust); heading(s, "Durante a missão", "A TV permanece no mapa. O trio se distribui sem fornecer respostas prontas.", C.rust);
  imagePanel(s, IMG.map, { left: 58, top: 210, width: 720, height: 414 }, C.rust, { fit: "cover", alt: "Mapa da Base Horizonte" });
  label(s, "TV · mapa operacional", 82, 232, 250, C.rust, { alignment: "left" });
  consoleCard(s, 820, 212, 400, 116, "Administrador", "Controla pelo celular e aciona a Pausa Pedagógica quando a dúvida é coletiva.", C.amber, "ADM");
  consoleCard(s, 820, 350, 400, 116, "Mediador 1", "Acompanha Suporte à Vida e Energia sem fornecer respostas prontas.", C.cyan, "M-1");
  consoleCard(s, 820, 488, 400, 136, "Mediador 2", "Acompanha Biohabitat e Comunicação; observa argumentação e acessibilidade.", C.green, "M-2");
  note(s, "Não projete este slide sobre o mapa durante a partida. Ele serve para o ensaio e para orientar a divisão das falas.");
}

// 11. Phi.
{
  const s = presentation.slides.add();
  s.background.fill = C.space;
  addImage(s, IMG.phi, { left: 0, top: 0, width: 688, height: H }, { fit: "cover", alt: "Conceito visual original do viajante Phi" });
  shape(s, { left: 0, top: 0, width: 610, height: 72 }, `${C.space}/96`, `${C.space}/96`);
  label(s, "Phi · Navegador da Épsilon-21", 34, 22, 370, C.violet, { alignment: "left" });
  shape(s, { left: 500, top: 0, width: 260, height: H }, `${C.space}/82`, `${C.space}/82`);
  shape(s, { left: 610, top: 0, width: 670, height: H }, C.night, C.night);
  grid(s, "#302A47");
  label(s, "Evento narrativo · Contato", 654, 52, 310, C.violet, { alignment: "left" });
  text(s, "UM PEDIDO DE ABRIGO\nINTERROMPE A ROTINA", { left: 654, top: 104, width: 546, height: 120 }, { fontSize: "31pt", typeface: DISPLAY, bold: true, color: C.ivory, verticalAlignment: "middle" });
  text(s, "Phi não é hostil. A informação chega fragmentada, e cada setor enxerga um risco diferente.", { left: 656, top: 238, width: 510, height: 72 }, { fontSize: "15pt", color: C.pale, verticalAlignment: "top" });
  imagePanel(s, IMG.phiFrame, { left: 654, top: 330, width: 280, height: 222 }, C.violet, { fit: "cover", alt: "Contato de Phi dentro do mapa" });
  consoleCard(s, 958, 330, 264, 222, "Decisão distribuída", "Cada setor recebe uma preocupação exclusiva e registra um voto. Em empate, o Protocolo Hipátia exige cooperação.", C.violet, "Φ");
  panel(s, { left: 654, top: 582, width: 568, height: 72 }, C.rust, { fill: C.space });
  text(s, "Acolher: contenção + tecnologia   ·   Negar: colisão + danos externos", { left: 676, top: 600, width: 524, height: 34 }, { fontSize: "12pt", typeface: MONO, bold: true, color: C.ivory, alignment: "center" });
  note(s, "Só mostre este slide depois que Phi já tiver aparecido na TV, se for necessário retomar a lógica da decisão. A fala usa bipes sintetizados originais e legendas integrais.");
}

// 12. Formalização.
{
  const s = presentation.slides.add(); background(s, C.cyan); topBar(s, "Após a missão", 12, C.cyan); heading(s, "Formalizar é nomear o que já foi usado", "Retomem estratégias reais das equipes antes de apresentar as expressões gerais.", C.cyan);
  const modules = [
    ["SEQUÊNCIA", "Qual regra organiza os termos?\n\nA regra foi recorrente, explícita ou contextual?", C.violet, "S"],
    ["PROGRESSÃO ARITMÉTICA", "Diferença constante\n\nr = aₙ − aₙ₋₁\n\naₙ = a₁ + (n − 1)r", C.cyan, "+"],
    ["PROGRESSÃO GEOMÉTRICA", "Quociente constante\n\nq = aₙ ÷ aₙ₋₁\n\naₙ = a₁ · q⁽ⁿ⁻¹⁾", C.green, "×"],
  ];
  modules.forEach(([h, b, color, icon], index) => {
    const x = 60 + index * 404;
    panel(s, { left: x, top: 218, width: 364, height: 334 }, color, { fill: C.steel, rotation: index === 1 ? 0 : index === 0 ? -1.2 : 1.2 });
    chip(s, x + 22, 240, 62, color, icon, index === 1 ? 0 : index === 0 ? -4 : 4);
    text(s, h, { left: x + 98, top: 246, width: 238, height: 54 }, { fontSize: "17pt", typeface: DISPLAY, bold: true, color, verticalAlignment: "middle", rotation: index === 1 ? 0 : index === 0 ? -1.2 : 1.2 });
    text(s, b, { left: x + 30, top: 326, width: 304, height: 194 }, { fontSize: "15pt", color: C.ivory, verticalAlignment: "top", alignment: "center", rotation: index === 1 ? 0 : index === 0 ? -1.2 : 1.2 });
  });
  panel(s, { left: 186, top: 584, width: 908, height: 58 }, C.amber, { fill: C.space });
  text(s, "PA ↔ crescimento linear discreto   ·   PG ↔ crescimento exponencial discreto", { left: 208, top: 598, width: 864, height: 30 }, { fontSize: "13pt", typeface: MONO, bold: true, color: C.ivory, alignment: "center" });
  note(s, "Escolha pelo menos uma missão resolvida por cada setor. Mostre como diferenças ou quocientes justificaram a classificação. Não introduza soma dos termos.");
}

// 13. Apreciação.
{
  const s = presentation.slides.add(); background(s, C.green); topBar(s, "Apreciação", 13, C.green); heading(s, "O que aprendemos com a operação?", "O relatório final é um ponto de partida para conversa, não um placar de pessoas.", C.green);
  panel(s, { left: 58, top: 212, width: 650, height: 412 }, C.green, { fill: C.space });
  label(s, "Relatório de sobrevivência", 84, 236, 362, C.green, { alignment: "left" });
  const metrics = [["Missões concluídas", "48"], ["Tentativas incorretas", "14"], ["Escudo Helios", "ESTÁVEL"], ["Estado da base", "OPERACIONAL"]];
  metrics.forEach(([h, v], index) => {
    const y = 296 + index * 65;
    shape(s, { left: 86, top: y, width: 594, height: 50 }, C.steel, C.line, "roundRect");
    text(s, h, { left: 102, top: y + 8, width: 340, height: 34 }, { fontSize: "12pt", color: C.muted });
    text(s, v, { left: 450, top: y + 8, width: 206, height: 34 }, { fontSize: "13pt", typeface: MONO, bold: true, color: C.ivory, alignment: "right" });
  });
  text(s, "Prêmios humorísticos pertencem aos setores, nunca a pessoas.", { left: 96, top: 566, width: 574, height: 28 }, { fontSize: "10pt", color: C.muted, italic: true, alignment: "center" });
  const prompts = ["Qual estratégia vocês revisaram?", "Que contribuição de outro setor foi indispensável?", "Como a decisão sobre Phi alterou o problema?", "Onde a matemática informou — mas não decidiu sozinha?"];
  prompts.forEach((value, index) => {
    consoleCard(s, 754, 212 + index * 101, 468, 82, `Debriefing ${index + 1}`, value, [C.cyan, C.amber, C.violet, C.green][index], `0${index + 1}`);
  });
  note(s, "Proteja a exposição individual: fale por setor, não por pessoa. Precisão deve aparecer junto do número de tentativas. Valorize revisão, cooperação e justificativa.");
}

// 14. Projeções.
{
  const s = presentation.slides.add(); background(s, C.amber); topBar(s, "Projeções", 14, C.amber); heading(s, "Sequências além da sala", "A mesma estrutura matemática atravessa contextos muito diferentes.", C.amber);
  const projections = [
    ["FINANÇAS", "Depósitos periódicos e juros compostos.", C.amber, "$"],
    ["POPULAÇÕES", "Variações constantes e taxas proporcionais.", C.green, "P"],
    ["TECNOLOGIA", "Capacidade, propagação e desempenho.", C.cyan, "T"],
    ["DECISÕES", "Hipóteses, limites e consequências.", C.violet, "?"],
  ];
  projections.forEach(([h, b, color, icon], index) => {
    const x = 70 + index * 300;
    const y = 238 + (index % 2) * 36;
    chip(s, x + 82, y, 92, color, icon, index % 2 ? 7 : -7);
    panel(s, { left: x, top: y + 118, width: 256, height: 196 }, color, { fill: C.steel, rotation: index % 2 ? 1.5 : -1.5 });
    text(s, h, { left: x + 18, top: y + 136, width: 220, height: 42 }, { fontSize: "18pt", typeface: DISPLAY, bold: true, color, alignment: "center", rotation: index % 2 ? 1.5 : -1.5 });
    text(s, b, { left: x + 24, top: y + 190, width: 208, height: 86 }, { fontSize: "13pt", color: C.pale, alignment: "center", verticalAlignment: "top", rotation: index % 2 ? 1.5 : -1.5 });
  });
  panel(s, { left: 170, top: 586, width: 940, height: 62 }, C.amber, { fill: C.space });
  text(s, "Como reconhecer PA, PG ou outra sequência sem usar apenas as siglas?", { left: 194, top: 600, width: 892, height: 34 }, { fontSize: "17pt", typeface: DISPLAY, bold: true, color: C.ivory, alignment: "center" });
  note(s, "Peça uma resposta oral curta ou em papel. A resposta deve mencionar diferença constante, quociente constante ou outra regra explicitada.");
}

// 15. Referências declaradas.
{
  const s = presentation.slides.add(); background(s, C.rust); topBar(s, "Encerramento", 15, C.rust); heading(s, "Referências visuais declaradas", "Princípios de câmera, legibilidade, isolamento e interface — sem copiar assets ou composições.", C.rust);
  const refs = [
    ["CÂMERA E ENQUADRAMENTO", "Resident Evil 3: Nemesis · Silent Hill 1 e 3 · Fatal Frame (PS2)", C.rust, "CAM-01"],
    ["LEITURA ESPACIAL E SETORES", "The Escapists · Among Us", C.cyan, "MAP-02"],
    ["TENSÃO E CONTATO", "Dead Space · Alien: O Oitavo Passageiro", C.violet, "EVT-03"],
    ["TERMINAL DIEGÉTICO", "Fallout: New Vegas — princípio do Pip-Boy", C.green, "UI-04"],
  ];
  refs.forEach(([h, b, color, code], index) => {
    const x = 58 + (index % 2) * 590;
    const y = 214 + Math.floor(index / 2) * 176;
    consoleCard(s, x, y, 548, 146, h, b, color, code);
    chip(s, x + 474, y + 84, 54, color, String(index + 1), index % 2 ? 6 : -6);
  });
  panel(s, { left: 126, top: 584, width: 1028, height: 58 }, C.ivory, { fill: C.space });
  text(s, "BNCC: EM13MAT507 e EM13MAT508  ·  Currículo em Movimento do DF: MAT19FG, MAT20FG, MAT21FG e MAT26FG", { left: 148, top: 598, width: 984, height: 30 }, { fontSize: "11pt", typeface: MONO, color: C.muted, alignment: "center" });
  note(s, "Fontes curriculares: https://www.gov.br/mec/pt-br/cne/bncc_ensino_medio.pdf e https://www.educacao.df.gov.br/wp-conteudo/uploads/2019/08/Curriculo-em-Movimento-do-Novo-Ensino-Medio-V4.pdf");
}

await fs.mkdir(BUILD, { recursive: true });
await fs.mkdir(OUTPUT, { recursive: true });

for (const [index, slide] of presentation.slides.items.entries()) {
  const png = await presentation.export({ slide, format: "png", scale: 1 });
  await fs.writeFile(path.join(BUILD, `slide-${String(index + 1).padStart(2, "0")}.png`), new Uint8Array(await png.arrayBuffer()));
}
const montage = await presentation.export({ format: "webp", montage: true });
await fs.writeFile(path.join(BUILD, "montage.webp"), new Uint8Array(await montage.arrayBuffer()));

const candidatePath = path.join(BUILD, "candidate.pptx");
await (await PresentationFile.exportPptx(presentation)).save(candidatePath);

const { finalizePresentation } = await import(pathToFileURL(path.join(SKILL_DIR, "container_tools", "artifact_tool_utils.mjs")).href);
const result = await finalizePresentation({
  explicitTotalSlideCount: 15,
  workspaceDir: ROOT,
  candidatePath,
  finalPath: FINAL,
  pythonExecutable: RUNTIME_PYTHON,
  integrityValidatorPath: path.join(SKILL_DIR, "container_tools", "inspect_presentation_package_integrity.py"),
  layoutValidatorPath: path.join(SKILL_DIR, "container_tools", "inspect_presentation_layout_geometry.py"),
  layoutArgs: ["--expected-slide-size-emu", "12192000,6858000", "--validate-bullet-geometry"],
  requiredNativeTableOwnerSlides: [],
  requiredNativeChartOwnerSlides: [],
  fontPolicy: {
    basis: "user_request",
    families: [BODY, DISPLAY, MONO],
    requestQuote: "Tem que seguir a mesma linha de design do jogo. Use como exemplo a montagem de slide que o Claude fez aqui, já que ele usou algumas coisas 3D que eu quero que tenha nesse outro.",
  },
  verifyArtifactToolImport: true,
  receiptPath: path.join(BUILD, "horizonte_vermelho_apresentacao_v6.validation.json"),
});

console.log(JSON.stringify({ slides: presentation.slides.items.length, final: FINAL, result }, null, 2));
