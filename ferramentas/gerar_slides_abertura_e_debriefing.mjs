import fs from "node:fs/promises";
import path from "node:path";
import { pathToFileURL } from "node:url";
import {
  Presentation,
  PresentationFile,
} from "/Users/inovacao/.cache/codex-runtimes/codex-primary-runtime/dependencies/node/node_modules/@oai/artifact-tool/dist/artifact_tool.mjs";

const ROOT = "/Users/inovacao/Documents/OFICINA ALGEBRA P ENSINO";
const CODE = path.join(ROOT, "02_CODIGO_JOGO");
const OUTPUT = path.join(ROOT, "06_SLIDES");
const SKILL_DIR = "/Users/inovacao/.codex/plugins/cache/openai-primary-runtime/presentations/26.1205.12249/skills/presentations";
const RUNTIME_PYTHON = "/Users/inovacao/.cache/codex-runtimes/codex-primary-runtime/dependencies/python/bin/python3";
const ASSET_V6 = path.join(CODE, "tmp", "slides_v6_assets");
const ASSET_V7 = path.join(CODE, "tmp", "slides_v7_assets");
const BUILD = path.join(CODE, "tmp", "slides_build_v11");
const INTRO_BUILD = path.join(BUILD, "abertura");
const FINAL_BUILD = path.join(BUILD, "debriefing");
const INTRO_FINAL = path.join(OUTPUT, "horizonte_vermelho_apresentacao_inicial_sem_spoilers_v3.pptx");
const DEBRIEF_FINAL = path.join(OUTPUT, "horizonte_vermelho_apresentacao_final_desenvolvimento_v11.pptx");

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
  white: "#FFFFFF",
  black: "#000000",
};

const DISPLAY = "DIN Alternate";
const BODY = "Avenir Next";
const MONO = "Andale Mono";

function mime(file) {
  const ext = path.extname(file).toLowerCase();
  if (ext === ".png") return "image/png";
  if (ext === ".webp") return "image/webp";
  return "image/jpeg";
}

async function asset(file) {
  return { data: await fs.readFile(file), type: mime(file) };
}

const IMG = {
  map: await asset(path.join(ASSET_V6, "quicklook", "styleframe-tv-mapa.svg.png")),
  fullMap: await asset(path.join(ROOT, "07_TESTES_E_ENSAIOS", "ensaio_d06_final", "capturas", "depois", "mapa_estabilizacao_4k.png")),
  phiFrame: await asset(path.join(ASSET_V6, "quicklook", "styleframe-tv-contato-phi.svg.png")),
  training: await asset(path.join(ASSET_V6, "quicklook", "styleframe-treinamento.svg.png")),
  phi: await asset(path.join(CODE, "public", "phi", "phi-conceito.png")),
  tVida: await asset(path.join(ROOT, "07_TESTES_E_ENSAIOS", "capturas_d05_terminais", "01_terminal_vida_390x844.png")),
  tEnergia: await asset(path.join(ROOT, "07_TESTES_E_ENSAIOS", "capturas_d05_terminais", "01_terminal_energia_390x844.png")),
  tBio: await asset(path.join(ROOT, "07_TESTES_E_ENSAIOS", "capturas_d05_terminais", "01_terminal_bio_390x844.png")),
  tCom: await asset(path.join(ROOT, "07_TESTES_E_ENSAIOS", "capturas_d05_terminais", "01_terminal_com_390x844.png")),
  result: await asset(path.join(ASSET_V6, "resultado-crop.png")),
  impact: await asset(path.join(ASSET_V6, "impacto-crop.png")),
  covers: {
    re3: await asset(path.join(ASSET_V7, "capas", "re3.jpg")),
    sh1: await asset(path.join(ASSET_V7, "capas", "silent_hill_1.png")),
    sh3: await asset(path.join(ASSET_V7, "capas", "silent_hill_3.png")),
    fatal: await asset(path.join(ASSET_V7, "capas", "fatal_frame.jpg")),
    escapists: await asset(path.join(ASSET_V7, "capas", "the_escapists.jpg")),
    among: await asset(path.join(ASSET_V7, "capas", "among_us.jpg")),
    dead: await asset(path.join(ASSET_V7, "capas", "dead_space.jpg")),
    fallout: await asset(path.join(ASSET_V7, "capas", "fallout_new_vegas.jpg")),
    zelda: await asset(path.join(ASSET_V7, "capas", "zelda_ocarina.png")),
    gta: await asset(path.join(ASSET_V7, "capas", "gta_sa.jpg")),
    alien: await asset(path.join(ASSET_V7, "capas", "alien_1979.jpg")),
  },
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
  return item;
}

function text(slide, value, position, options = {}) {
  const box = slide.shapes.add({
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

function image(slide, img, position, options = {}) {
  const item = slide.images.add({
    blob: img.data,
    contentType: img.type,
    alt: options.alt ?? "Imagem do projeto Horizonte Vermelho",
    fit: options.fit ?? "cover",
    position,
  });
  if (options.rotation) item.rotation = options.rotation;
  return item;
}

function grid(slide, color = "#2A3642") {
  for (let x = 0; x <= W; x += 64) shape(slide, { left: x, top: 0, width: 1, height: H }, `${color}/18`, `${color}/18`);
  for (let y = 0; y <= H; y += 64) shape(slide, { left: 0, top: y, width: W, height: 1 }, `${color}/18`, `${color}/18`);
}

function background(slide, accent = C.cyan, options = {}) {
  slide.background.fill = C.night;
  if (options.grid !== false) grid(slide);
  shape(slide, { left: -180, top: 545, width: 660, height: 250 }, `${C.mars2}/34`, `${C.mars2}/34`, "ellipse", { rotation: -12 });
  shape(slide, { left: 1035, top: -130, width: 370, height: 370 }, `${accent}/10`, `${accent}/10`, "ellipse");
}

function panel(slide, position, accent = C.cyan, options = {}) {
  shape(slide, { left: position.left + 9, top: position.top + 11, width: position.width, height: position.height }, "#000000/42", "#000000/42", options.geometry ?? "roundRect", { rotation: options.rotation ?? 0 });
  return shape(slide, position, options.fill ?? C.steel, options.line ?? accent, options.geometry ?? "roundRect", { rotation: options.rotation ?? 0, lineWidth: options.lineWidth ?? 2 });
}

function label(slide, value, x, y, width, accent = C.cyan, options = {}) {
  panel(slide, { left: x, top: y, width, height: options.height ?? 34 }, accent, { fill: options.fill ?? C.space, lineWidth: 1, rotation: options.rotation ?? 0 });
  text(slide, value.toUpperCase(), { left: x + 12, top: y + 3, width: width - 24, height: (options.height ?? 34) - 6 }, { fontSize: options.fontSize ?? "10pt", typeface: MONO, bold: true, color: accent, alignment: options.alignment ?? "center", rotation: options.rotation ?? 0 });
}

function topBar(slide, section, number, accent = C.cyan) {
  shape(slide, { left: 0, top: 0, width: W, height: 52 }, C.space, C.space);
  shape(slide, { left: 0, top: 51, width: W, height: 2 }, accent, accent);
  shape(slide, { left: 42, top: 13, width: 420, height: 25 }, C.steel, accent, "roundRect", { lineWidth: 1 });
  text(slide, `BASE HORIZONTE · ${section.toUpperCase()}`, { left: 57, top: 14, width: 390, height: 23 }, { fontSize: "9pt", typeface: MONO, bold: true, color: accent });
  shape(slide, { left: 1120, top: 19, width: 12, height: 12 }, C.green, C.green, "ellipse");
  text(slide, String(number).padStart(2, "0"), { left: 1150, top: 13, width: 70, height: 24 }, { fontSize: "10pt", typeface: MONO, bold: true, color: C.muted, alignment: "right" });
}

function heading(slide, title, subtitle, accent = C.cyan) {
  text(slide, title, { left: 58, top: 72, width: 1130, height: 60 }, { fontSize: "34pt", typeface: DISPLAY, bold: true, color: C.ivory, verticalAlignment: "bottom" });
  if (subtitle) text(slide, subtitle, { left: 60, top: 138, width: 1120, height: 38 }, { fontSize: "14pt", color: C.muted, verticalAlignment: "top" });
  shape(slide, { left: 58, top: 184, width: 520, height: 3 }, accent, accent);
  shape(slide, { left: 584, top: 181, width: 11, height: 9 }, accent, accent, "diamond");
}

function note(slide, value) {
  slide.speakerNotes.text = value;
  slide.speakerNotes.setVisible(true);
}

function imagePanel(slide, img, position, accent, options = {}) {
  panel(slide, position, accent, { fill: C.space, rotation: options.rotation ?? 0, lineWidth: options.lineWidth ?? 2 });
  const inset = options.inset ?? 9;
  return image(slide, img, { left: position.left + inset, top: position.top + inset, width: position.width - inset * 2, height: position.height - inset * 2 }, { fit: options.fit ?? "cover", alt: options.alt, rotation: options.rotation ?? 0 });
}

function consoleCard(slide, x, y, width, height, headingText, body, accent, code, options = {}) {
  panel(slide, { left: x, top: y, width, height }, accent, { fill: options.fill ?? C.steel, rotation: options.rotation ?? 0 });
  shape(slide, { left: x, top: y, width, height: 38 }, `${accent}/18`, accent, "roundRect", { lineWidth: 1, rotation: options.rotation ?? 0 });
  text(slide, code, { left: x + 14, top: y + 7, width: 62, height: 24 }, { fontSize: "9pt", typeface: MONO, bold: true, color: accent, rotation: options.rotation ?? 0 });
  text(slide, headingText, { left: x + 78, top: y + 4, width: width - 94, height: 30 }, { fontSize: options.headingSize ?? "15pt", typeface: DISPLAY, bold: true, color: C.ivory, rotation: options.rotation ?? 0 });
  text(slide, body, { left: x + 18, top: y + 50, width: width - 36, height: height - 64 }, { fontSize: options.bodySize ?? "12pt", color: C.pale, verticalAlignment: "top", rotation: options.rotation ?? 0 });
}

function block3d(slide, x, y, width, height, depth, color, labelText) {
  shape(slide, { left: x + depth, top: y - depth, width, height }, `${color}/45`, `${color}/70`, "rect");
  shape(slide, { left: x, top: y, width, height }, color, C.ivory, "rect", { lineWidth: 1 });
  shape(slide, { left: x + width, top: y - depth, width: depth, height: height + depth }, `${color}/64`, `${color}/64`, "parallelogram");
  text(slide, labelText, { left: x + 6, top: y + 4, width: width - 12, height: height - 8 }, { fontSize: "16pt", typeface: MONO, bold: true, color: C.space, alignment: "center" });
}

function chip(slide, x, y, size, accent, symbol, rotation = 0) {
  shape(slide, { left: x + 8, top: y + 10, width: size, height: size }, "#000000/50", "#000000/50", "roundRect", { rotation });
  shape(slide, { left: x, top: y, width: size, height: size }, accent, C.ivory, "roundRect", { rotation, lineWidth: 2 });
  shape(slide, { left: x + 10, top: y + 10, width: size - 20, height: size - 20 }, `${C.space}/28`, `${C.space}/28`, "roundRect", { rotation });
  text(slide, symbol, { left: x + 8, top: y + 5, width: size - 16, height: size - 10 }, { fontSize: `${Math.round(size * 0.32)}pt`, typeface: DISPLAY, bold: true, color: C.ivory, alignment: "center", rotation });
}

function coverCard(slide, img, x, y, width, height, titleText, body, accent, rotation = 0) {
  panel(slide, { left: x, top: y, width, height }, accent, { fill: C.steel, rotation });
  image(slide, img, { left: x + 12, top: y + 12, width: 126, height: height - 24 }, { fit: "cover", alt: `Capa de ${titleText}`, rotation });
  text(slide, titleText, { left: x + 156, top: y + 18, width: width - 174, height: 48 }, { fontSize: "17pt", typeface: DISPLAY, bold: true, color: C.ivory, verticalAlignment: "top", rotation });
  text(slide, body, { left: x + 156, top: y + 70, width: width - 174, height: height - 88 }, { fontSize: "11pt", color: C.pale, verticalAlignment: "top", rotation });
}

function newDeck() {
  return Presentation.create({ slideSize: { width: W, height: H } });
}

function addIntroDeck() {
  const presentation = newDeck();

  {
    const s = presentation.slides.add();
    s.background.fill = C.space;
    image(s, IMG.training, { left: 626, top: 0, width: 654, height: 720 }, { fit: "cover", alt: "Centro de treinamento matemático da Base Horizonte" });
    shape(s, { left: 0, top: 0, width: 760, height: 720 }, C.space, C.space);
    shape(s, { left: 600, top: 0, width: 250, height: 720 }, `${C.space}/82`, `${C.space}/82`);
    grid(s, "#24313C");
    shape(s, { left: 0, top: 0, width: 12, height: 720 }, C.cyan, C.cyan);
    label(s, "Centro de treinamento aeroespacial", 66, 66, 368, C.cyan, { alignment: "left" });
    text(s, "HORIZONTE\nVERMELHO", { left: 66, top: 140, width: 555, height: 190 }, { fontSize: "49pt", typeface: DISPLAY, bold: true, color: C.ivory });
    text(s, "Aula introdutória de sequências, progressão aritmética e progressão geométrica", { left: 68, top: 346, width: 485, height: 100 }, { fontSize: "19pt", color: C.pale, verticalAlignment: "top" });
    label(s, "1º ano do Ensino Médio", 68, 480, 250, C.cyan);
    label(s, "Modo de treinamento", 336, 480, 214, C.green);
    text(s, "José Nery · Lucas Oliveira · Isis Rocha", { left: 68, top: 572, width: 500, height: 34 }, { fontSize: "13pt", color: C.ivory });
    text(s, "Universidade de Brasília · Álgebra para o Ensino 1", { left: 68, top: 614, width: 520, height: 28 }, { fontSize: "10pt", typeface: MONO, color: C.muted });
    note(s, "Deixe esta tela aberta durante a chegada. Diga apenas: 'Hoje vocês participarão de uma simulação colaborativa em Marte. Antes disso, faremos um treinamento matemático rápido.' Não mencione tempestade, Phi, votação, contaminação ou finais.");
  }

  {
    const s = presentation.slides.add(); background(s, C.cyan); topBar(s, "Treinamento", 2, C.cyan); heading(s, "Sequência é uma lista ordenada por uma regra", "A regra precisa justificar os termos e permitir previsões.", C.cyan);
    imagePanel(s, IMG.training, { left: 704, top: 216, width: 516, height: 360 }, C.cyan, { fit: "cover", alt: "Painel do treinamento matemático" });
    label(s, "Módulo 01 · Reconhecimento", 84, 222, 354, C.cyan, { alignment: "left" });
    panel(s, { left: 74, top: 276, width: 560, height: 178 }, C.cyan, { fill: C.space });
    text(s, "1   1   2   3   5   8   …", { left: 100, top: 304, width: 508, height: 62 }, { fontSize: "31pt", typeface: MONO, bold: true, color: C.ivory, alignment: "center" });
    text(s, "Cada termo, a partir do terceiro, soma os dois anteriores.", { left: 112, top: 374, width: 484, height: 48 }, { fontSize: "14pt", color: C.muted, alignment: "center" });
    consoleCard(s, 74, 486, 560, 136, "Pergunta de investigação", "Qual seria o próximo termo? Existe outra regra coerente com os mesmos seis valores?", C.amber, "Q-01");
    note(s, "Pergunte antes de explicar. Aceite outra continuação quando vier acompanhada de uma regra coerente. Depois, apresente a regra de Fibonacci como um exemplo possível.");
  }

  {
    const s = presentation.slides.add(); background(s, C.cyan); topBar(s, "Treinamento", 3, C.cyan); heading(s, "Na PA, o padrão se repete por adição", "Compare termos consecutivos e procure uma diferença constante.", C.cyan);
    label(s, "Módulo 02 · Progressão aritmética", 72, 210, 384, C.cyan, { alignment: "left" });
    [2, 5, 8, 11, 14].forEach((value, index) => {
      const h = 58 + index * 28;
      block3d(s, 92 + index * 126, 510 - h, 90, h, 14, C.cyan, String(value));
      if (index < 4) label(s, "+3", 184 + index * 126, 456 - index * 28, 58, C.ivory, { height: 28, fontSize: "9pt" });
    });
    consoleCard(s, 758, 222, 450, 136, "Recorrência", "O próximo termo é o termo anterior somado à razão.", C.cyan, "PA-R");
    consoleCard(s, 758, 382, 450, 174, "Termo geral", "aₙ = a₁ + (n − 1)r\n\nNeste exemplo: a₁ = 2 e r = 3.", C.amber, "PA-N");
    label(s, "Diferença constante", 802, 584, 362, C.cyan);
    note(s, "Calcule as quatro diferenças com o grupo. Destaque que a razão de uma PA pode ser positiva, negativa ou nula.");
  }

  {
    const s = presentation.slides.add(); background(s, C.violet); topBar(s, "Treinamento", 4, C.violet); heading(s, "Na PG, o padrão se repete por multiplicação", "Compare termos consecutivos e procure um quociente constante.", C.violet);
    label(s, "Módulo 03 · Progressão geométrica", 72, 210, 384, C.violet, { alignment: "left" });
    [1, 2, 4, 8].forEach((count, index) => {
      const centerX = 130 + index * 164;
      for (let j = 0; j < count; j++) {
        const row = Math.floor(j / 4);
        const col = j % 4;
        shape(s, { left: centerX + col * 23, top: 420 - row * 42, width: 20, height: 38 }, C.violet, C.ivory, "ellipse", { lineWidth: 1 });
      }
      label(s, String(count), centerX - 8, 486, 114, C.violet);
      if (index < 3) label(s, "×2", centerX + 104, 404, 56, C.ivory, { height: 28, fontSize: "9pt" });
    });
    consoleCard(s, 758, 222, 450, 136, "Recorrência", "O próximo termo é o termo anterior multiplicado pela razão.", C.violet, "PG-R");
    consoleCard(s, 758, 382, 450, 174, "Termo geral", "aₙ = a₁ · q⁽ⁿ⁻¹⁾\n\nNeste exemplo: a₁ = 1 e q = 2.", C.green, "PG-N");
    label(s, "Quociente constante", 802, 584, 362, C.violet);
    note(s, "Calcule os quocientes com o grupo. Compare o crescimento multiplicativo com o crescimento aditivo da PA.");
  }

  {
    const s = presentation.slides.add(); background(s, C.amber); topBar(s, "Diagnóstico", 5, C.amber); heading(s, "Classifiquem os três sinais", "Conversem, registrem a regra no papel e justifiquem o próximo termo.", C.amber);
    const cards = [
      ["SINAL A", "2, 5, 8, 11, …", "PA, PG ou outra?\nRazão? Próximo termo?", C.cyan],
      ["SINAL B", "5, 10, 20, 40, …", "PA, PG ou outra?\nRazão? Próximo termo?", C.violet],
      ["SINAL C", "1, 4, 9, 16, …", "PA, PG ou outra?\nQual regra justifica?", C.amber],
    ];
    cards.forEach(([head, seq, body, color], index) => {
      const x = 62 + index * 404;
      const rot = index === 1 ? 0 : index === 0 ? -1.2 : 1.2;
      panel(s, { left: x, top: 222, width: 368, height: 300 }, color, { fill: C.steel, rotation: rot });
      label(s, head, x + 24, 244, 160, color, { rotation: rot });
      text(s, seq, { left: x + 28, top: 302, width: 312, height: 70 }, { fontSize: "23pt", typeface: MONO, bold: true, color: C.ivory, alignment: "center", rotation: rot });
      text(s, body, { left: x + 36, top: 390, width: 296, height: 94 }, { fontSize: "14pt", color: C.pale, alignment: "center", rotation: rot });
    });
    panel(s, { left: 210, top: 560, width: 860, height: 68 }, C.green, { fill: C.space });
    text(s, "SEM CRONÔMETRO   ·   SEM PENALIDADE   ·   CORREÇÃO COLETIVA", { left: 232, top: 576, width: 816, height: 36 }, { fontSize: "13pt", typeface: MONO, bold: true, color: C.ivory, alignment: "center" });
    note(s, "Respostas: A é PA, r = 3, próximo 14. B é PG, q = 2, próximo 80. C não é PA nem PG; são quadrados perfeitos, próximo 25. Esta etapa não altera a simulação.");
  }

  {
    const s = presentation.slides.add(); background(s, C.amber); topBar(s, "Briefing", 6, C.amber); heading(s, "Como participar da simulação", "A organização evita ruído e mantém todos envolvidos.", C.amber);
    const rules = [
      ["01", "Um terminal por setor", "O celular do Líder é o único aparelho usado para enviar respostas.", C.cyan],
      ["02", "Decisão em equipe", "A missão nominal é resolvida por uma pessoa, com discussão do setor.", C.violet],
      ["03", "Papel liberado", "Registrem cálculos, padrões e justificativas antes de responder.", C.green],
      ["04", "Líder como porta-voz", "Dúvidas e pedidos ao Controle passam pelo Líder do setor.", C.amber],
      ["05", "Pausa pedagógica", "O tempo pode ser congelado para explicações sem prejudicar ninguém.", C.rust],
      ["06", "Acompanhem a TV", "O sistema reage às respostas e mostra o estado coletivo da base.", C.cyan],
    ];
    rules.forEach(([code, titleText, body, color], index) => {
      const x = 58 + (index % 2) * 590;
      const y = 216 + Math.floor(index / 2) * 132;
      consoleCard(s, x, y, 548, 112, titleText, body, color, code, { bodySize: "11pt" });
    });
    note(s, "Explique as regras sem mencionar danos, contaminação ou qualquer evento futuro. Reforce que o erro faz parte da investigação e que o objetivo é justificar o raciocínio.");
  }

  {
    const s = presentation.slides.add(); background(s, C.cyan); topBar(s, "Credenciamento", 7, C.cyan); heading(s, "Quatro setores. Uma única base.", "Escolham o Líder, leiam o QR da sessão e aguardem a confirmação.", C.cyan);
    const sectors = [
      ["O₂", "Suporte à Vida", C.cyan],
      ["⚡", "Energia", C.amber],
      ["◉", "Biohabitat", C.green],
      ["⌁", "Comunicação e Navegação", C.violet],
    ];
    sectors.forEach(([symbol, name, color], index) => {
      const x = 54 + index * 304;
      panel(s, { left: x, top: 232, width: 276, height: 220 }, color, { fill: C.steel, rotation: index % 2 ? 1.2 : -1.2 });
      chip(s, x + 88, 252, 90, color, symbol, index % 2 ? 4 : -4);
      text(s, name, { left: x + 22, top: 358, width: 232, height: 60 }, { fontSize: "17pt", typeface: DISPLAY, bold: true, color: C.ivory, alignment: "center" });
    });
    panel(s, { left: 116, top: 504, width: 1048, height: 104 }, C.cyan, { fill: C.space });
    text(s, "1. Definam o Líder   2. Informem os nomes   3. Leiam o QR   4. Aguardem na tela do setor", { left: 146, top: 528, width: 988, height: 34 }, { fontSize: "15pt", typeface: MONO, bold: true, color: C.ivory, alignment: "center" });
    text(s, "Quando os quatro terminais estiverem prontos, a apresentação termina e a simulação começa.", { left: 186, top: 570, width: 908, height: 24 }, { fontSize: "11pt", color: C.muted, alignment: "center" });
    note(s, "Enquanto Lucas e Isis ajudam os grupos, José abre o Controle no celular. Depois de todos os setores aparecerem como prontos, feche a apresentação, abra a Estação na TV, clique uma vez em 'Ativar áudio e entrar em tela cheia' e inicie a abertura pelo Controle. Não conte a história: a cinemática do jogo fará isso.");
  }

  return presentation;
}

function addDebriefDeck() {
  const presentation = newDeck();

  {
    const s = presentation.slides.add();
    s.background.fill = C.space;
    image(s, IMG.fullMap, { left: 560, top: 0, width: 720, height: 720 }, { fit: "cover", alt: "Visão geral 2,5D da Base Horizonte" });
    shape(s, { left: 0, top: 0, width: 780, height: 720 }, C.space, C.space);
    shape(s, { left: 620, top: 0, width: 240, height: 720 }, `${C.space}/82`, `${C.space}/82`);
    shape(s, { left: 0, top: 0, width: 12, height: 720 }, C.rust, C.rust);
    grid(s, "#24313C");
    label(s, "Debriefing · Desenvolvimento", 66, 66, 330, C.rust, { alignment: "left" });
    text(s, "HORIZONTE\nVERMELHO", { left: 66, top: 132, width: 560, height: 188 }, { fontSize: "49pt", typeface: DISPLAY, bold: true, color: C.ivory });
    text(s, "Como a oficina foi concebida, programada e transformada em uma experiência colaborativa", { left: 68, top: 338, width: 500, height: 100 }, { fontSize: "19pt", color: C.pale, verticalAlignment: "top" });
    label(s, "1 mês e 2 semanas", 68, 480, 230, C.amber);
    label(s, "20 dias de programação", 316, 480, 254, C.cyan);
    text(s, "José Nery · Lucas Oliveira · Isis Rocha", { left: 68, top: 572, width: 500, height: 34 }, { fontSize: "13pt", color: C.ivory });
    text(s, "Universidade de Brasília · Álgebra para o Ensino 1", { left: 68, top: 614, width: 520, height: 28 }, { fontSize: "10pt", typeface: MONO, color: C.muted });
    note(s, "Mostre esta apresentação somente depois da oficina. Abra dizendo que agora vocês revelarão como o projeto foi pensado e desenvolvido. Informe que a produção completa levou aproximadamente um mês e duas semanas, com os detalhes finais ajustados nos últimos dias.");
  }

  {
    const s = presentation.slides.add(); background(s, C.amber); topBar(s, "Origem", 2, C.amber); heading(s, "A pergunta que iniciou o projeto", "A ideia nasceu da pesquisa por oficinas matemáticas que fossem realmente participativas.", C.amber);
    consoleCard(s, 72, 226, 344, 250, "Pesquisa inicial", "Buscamos experiências de diferentes conteúdos matemáticos e encontramos propostas inspiradas em escape rooms.", C.cyan, "01");
    consoleCard(s, 468, 226, 344, 250, "A adaptação", "Em vez de reproduzir uma sala de fuga, perguntamos: “Escapar de quê?”", C.amber, "02");
    consoleCard(s, 864, 226, 344, 250, "A resposta", "Uma base em Marte ameaçada por uma tempestade solar transformou o conteúdo em responsabilidade coletiva.", C.rust, "03");
    panel(s, { left: 150, top: 536, width: 980, height: 76 }, C.ivory, { fill: C.space });
    text(s, "ESCAPE ROOM MATEMÁTICO  →  SOBREVIVER, COOPERAR E JUSTIFICAR DECISÕES", { left: 176, top: 555, width: 928, height: 38 }, { fontSize: "16pt", typeface: MONO, bold: true, color: C.ivory, alignment: "center" });
    note(s, "Explique que a inspiração veio de uma modalidade de brincadeira bastante usada em oficinas: o escape room. O grupo não copiou uma oficina específica; adaptou a lógica de fuga para uma emergência espacial própria.");
  }

  {
    const s = presentation.slides.add(); background(s, C.cyan); topBar(s, "Concepção", 3, C.cyan); heading(s, "Da fuga individual à dependência entre setores", "Cada equipe precisava ser necessária para que a base funcionasse.", C.cyan);
    imagePanel(s, IMG.fullMap, { left: 58, top: 214, width: 670, height: 414 }, C.cyan, { fit: "contain", alt: "Visão geral 2,5D completa e centralizada da Base Horizonte" });
    const items = [
      ["Suporte à Vida", "Mantém oxigênio, pressão e filtragem.", C.cyan],
      ["Energia", "Alimenta sistemas e integra tecnologia externa.", C.amber],
      ["Biohabitat", "Cuida de cultivos e contenção biológica.", C.green],
      ["Comunicação", "Restaura radar, tradução e navegação.", C.violet],
    ];
    items.forEach(([titleText, body, color], index) => consoleCard(s, 770, 218 + index * 98, 438, 82, titleText, body, color, String(index + 1).padStart(2, "0"), { bodySize: "10pt", headingSize: "13pt" }));
    note(s, "A divisão em setores resolveu um problema pedagógico: todos participam ao mesmo tempo nas rotinas centrais, mas eventos especiais colocam um setor em evidência para que os demais reconheçam sua importância.");
  }

  {
    const s = presentation.slides.add(); background(s, C.amber); topBar(s, "Cronologia", 4, C.amber); heading(s, "Seis semanas de desenvolvimento", "O código ocupou cerca de vinte dias; os detalhes foram refinados até os últimos dias.", C.amber);
    const steps = [
      ["Semana 1", "Pesquisa e conceito", "Oficinas, escape rooms e definição do cenário marciano.", C.cyan],
      ["Semana 2", "Roteiro e pedagogia", "Setores, responsabilidades, Phi e matriz de missões.", C.violet],
      ["20 dias", "Programação", "Domínio, interfaces, sincronização, áudio e testes.", C.amber],
      ["Últimos dias", "Acabamento", "Mapa, terminais, acessibilidade, ensaios e correções visuais.", C.rust],
    ];
    shape(s, { left: 100, top: 432, width: 1080, height: 8 }, C.steel2, C.steel2, "roundRect");
    steps.forEach(([time, titleText, body, color], index) => {
      const x = 70 + index * 298;
      const y = 236 + (index % 2) * 28;
      panel(s, { left: x, top: y, width: 264, height: 250 }, color, { fill: C.steel, rotation: index % 2 ? 1.2 : -1.2 });
      label(s, time, x + 22, y + 20, 142, color, { alignment: "left", rotation: index % 2 ? 1.2 : -1.2 });
      text(s, titleText, { left: x + 22, top: y + 72, width: 220, height: 56 }, { fontSize: "18pt", typeface: DISPLAY, bold: true, color: C.ivory, verticalAlignment: "top", rotation: index % 2 ? 1.2 : -1.2 });
      text(s, body, { left: x + 22, top: y + 136, width: 220, height: 82 }, { fontSize: "11pt", color: C.pale, verticalAlignment: "top", rotation: index % 2 ? 1.2 : -1.2 });
      shape(s, { left: x + 118, top: 421, width: 20, height: 20 }, color, C.ivory, "ellipse", { lineWidth: 2 });
    });
    note(s, "Os tempos são aproximados. Diga que a oficina completa levou cerca de um mês e duas semanas, enquanto a construção do programa concentrou aproximadamente vinte dias de trabalho.");
  }

  {
    const s = presentation.slides.add(); background(s, C.cyan); topBar(s, "Sistema", 5, C.cyan); heading(s, "O programa é a máquina principal da oficina", "A narrativa, o tempo, as respostas e o estado da base passam pelo mesmo sistema.", C.cyan);
    imagePanel(s, IMG.fullMap, { left: 55, top: 220, width: 500, height: 330 }, C.cyan, { fit: "contain", alt: "Tela principal com visão geral completa e centralizada da Base Horizonte" });
    label(s, "TV · Estação", 186, 570, 236, C.cyan);
    const terminalImgs = [IMG.tVida, IMG.tEnergia, IMG.tBio, IMG.tCom];
    terminalImgs.forEach((img, index) => imagePanel(s, img, { left: 610 + index * 126, top: 246 + (index % 2) * 22, width: 110, height: 238 }, [C.cyan, C.amber, C.green, C.violet][index], { fit: "cover", alt: "Terminal móvel de setor" }));
    label(s, "Celulares dos Líderes", 684, 526, 326, C.violet);
    panel(s, { left: 580, top: 584, width: 590, height: 62 }, C.amber, { fill: C.space });
    text(s, "Controle móvel  →  Firebase  →  TV e terminais sincronizados", { left: 602, top: 599, width: 546, height: 32 }, { fontSize: "12pt", typeface: MONO, bold: true, color: C.ivory, alignment: "center" });
    note(s, "Explique que o Mac ligado à TV exibe apenas a Estação. O administrador pode usar o celular para avançar fases, pausar o tempo e controlar a sessão. Cada setor usa um único terminal móvel.");
  }

  {
    const s = presentation.slides.add(); background(s, C.violet); topBar(s, "Tecnologia", 6, C.violet); heading(s, "Linguagens, serviços e desenvolvimento conjunto", "A aplicação foi construída como um sistema web responsivo e sincronizado.", C.violet);
    consoleCard(s, 58, 216, 356, 226, "Interface e lógica", "TypeScript, React, HTML, CSS e SVG formam as telas, o mapa 2,5D, os terminais e a máquina de estados.", C.cyan, "FRONT");
    consoleCard(s, 462, 216, 356, 226, "Back end sem servidor", "Firebase Authentication, Realtime Database, Hosting e regras de segurança mantêm as sessões sincronizadas.", C.amber, "BACK");
    consoleCard(s, 866, 216, 356, 226, "Construção e testes", "Node.js, Vite e Vitest apoiam geração, compilação, validação e testes automatizados.", C.green, "TOOL");
    panel(s, { left: 118, top: 512, width: 1044, height: 112 }, C.violet, { fill: C.space });
    text(s, "CODEX", { left: 154, top: 530, width: 160, height: 40 }, { fontSize: "22pt", typeface: DISPLAY, bold: true, color: C.cyan, alignment: "center" });
    text(s, "Arquitetura, integração, programação e verificação", { left: 120, top: 574, width: 430, height: 30 }, { fontSize: "11pt", color: C.pale, alignment: "center" });
    text(s, "+", { left: 610, top: 540, width: 60, height: 42 }, { fontSize: "25pt", typeface: DISPLAY, bold: true, color: C.ivory, alignment: "center" });
    text(s, "CLAUDE", { left: 754, top: 530, width: 190, height: 40 }, { fontSize: "22pt", typeface: DISPLAY, bold: true, color: C.violet, alignment: "center" });
    text(s, "Prototipação visual, identidade e iterações de arte", { left: 700, top: 574, width: 430, height: 30 }, { fontSize: "11pt", color: C.pale, alignment: "center" });
    note(s, "Diga com precisão: o front end foi feito em TypeScript, React, HTML, CSS e SVG. O back end é serverless, com Firebase Authentication, Realtime Database, Hosting e regras de segurança. Codex e Claude trabalharam em conjunto, com responsabilidades complementares.");
  }

  {
    const s = presentation.slides.add(); background(s, C.green); topBar(s, "Pedagogia", 7, C.green); heading(s, "Decisões pedagógicas do projeto", "O espetáculo só funciona porque existe mediação pedagógica.", C.green);
    const cards = [
      ["Aula antes do credenciamento", "O conteúdo é introduzido sem cronômetro ou penalidade.", C.cyan, "01"],
      ["Um Líder por setor", "O porta-voz organiza a comunicação com o administrador.", C.amber, "02"],
      ["Raciocínio no papel", "O celular registra a decisão; a matemática acontece no grupo.", C.violet, "03"],
      ["Pausa pedagógica", "O tempo congela para dúvidas sem prejudicar as equipes.", C.green, "04"],
      ["Eventos setoriais", "Cada departamento assume pelo menos um momento decisivo.", C.rust, "05"],
      ["Acessibilidade", "Cor, símbolo, texto, legendas e alto contraste trabalham juntos.", C.cyan, "06"],
    ];
    cards.forEach(([h, b, color, code], index) => {
      const x = 58 + (index % 2) * 590;
      const y = 216 + Math.floor(index / 2) * 132;
      consoleCard(s, x, y, 548, 112, h, b, color, code, { bodySize: "11pt" });
    });
    note(s, "Não volte a ensinar PA e PG nesta apresentação. O objetivo aqui é mostrar por que a oficina foi organizada dessa forma.");
  }

  {
    const s = presentation.slides.add(); background(s, C.rust); topBar(s, "Referências", 8, C.rust); heading(s, "Câmera, enquadramento e tensão ambiental", "", C.rust);
    coverCard(s, IMG.covers.re3, 48, 214, 566, 184, "Resident Evil 3: Nemesis", "Câmera fixa elevada e leitura dramática de espaços em emergência.", C.rust, -0.8);
    coverCard(s, IMG.covers.sh1, 666, 214, 566, 184, "Silent Hill 1", "Névoa, silêncio e sensação de isolamento em um lugar vulnerável.", C.cyan, 0.8);
    coverCard(s, IMG.covers.sh3, 48, 426, 566, 184, "Silent Hill 3", "Interferência, materialidade industrial e desconforto visual controlado.", C.violet, 0.8);
    coverCard(s, IMG.covers.fatal, 666, 426, 566, 184, "Fatal Frame", "Composição oblíqua e atenção a corredores, salas e aparições.", C.amber, -0.8);
    note(s, "Fontes das capas: Resident Evil 3: psxdatacenter.com; Silent Hill 1: Wikipedia; Silent Hill 3: The Exchange; Fatal Frame: Sebo dos Games.");
  }

  {
    const s = presentation.slides.add(); background(s, C.cyan); topBar(s, "Referências", 9, C.cyan); heading(s, "Mapa, papéis, horror espacial e interface", "Cada referência resolveu uma necessidade diferente do projeto.", C.cyan);
    coverCard(s, IMG.covers.escapists, 48, 214, 566, 184, "The Escapists", "Mapa legível visto de cima e rotina visual dos ambientes.", C.cyan, -0.8);
    coverCard(s, IMG.covers.among, 666, 214, 566, 184, "Among Us", "Setores coloridos, tarefas distribuídas e dependência entre equipes.", C.green, 0.8);
    coverCard(s, IMG.covers.dead, 48, 426, 566, 184, "Dead Space", "Clima do contato alienígena, falhas de sistemas e tensão audiovisual.", C.rust, 0.8);
    coverCard(s, IMG.covers.fallout, 666, 426, 566, 184, "Fallout: New Vegas", "Pip-Boy como referência para os terminais diegéticos dos Líderes.", C.amber, -0.8);
    note(s, "As quatro capas desta página vieram das imagens oficiais de biblioteca da Steam. Explique que o projeto usou princípios, sem copiar mapas, personagens ou interfaces.");
  }

  {
    const s = presentation.slides.add(); background(s, C.violet); topBar(s, "Referências", 10, C.violet); heading(s, "Detalhes de som, biologia e cenário", "Pequenas referências ajudaram a dar coerência ao universo.", C.violet);
    const refs = [
      [IMG.covers.alien, "Alien: O Oitavo Passageiro", "Isolamento, risco biológico e contato com uma vida desconhecida.", C.rust],
      [IMG.covers.zelda, "Zelda: Ocarina of Time", "Bipes de fala inspiraram a cadência sonora da tradução de Phi.", C.green],
      [IMG.covers.gta, "GTA: San Andreas", "A cápsula luminosa inspirou o aspecto do núcleo energético.", C.amber],
    ];
    refs.forEach(([img, titleText, body, color], index) => {
      const x = 58 + index * 404;
      panel(s, { left: x, top: 218, width: 368, height: 364 }, color, { fill: C.steel, rotation: index === 1 ? 0 : index === 0 ? -1 : 1 });
      image(s, img, { left: x + 24, top: 238, width: 150, height: 214 }, { fit: "cover", alt: `Capa de ${titleText}`, rotation: index === 1 ? 0 : index === 0 ? -1 : 1 });
      text(s, titleText, { left: x + 190, top: 246, width: 150, height: 88 }, { fontSize: "17pt", typeface: DISPLAY, bold: true, color: C.ivory, verticalAlignment: "top", rotation: index === 1 ? 0 : index === 0 ? -1 : 1 });
      text(s, body, { left: x + 190, top: 342, width: 150, height: 104 }, { fontSize: "11pt", color: C.pale, verticalAlignment: "top", rotation: index === 1 ? 0 : index === 0 ? -1 : 1 });
      shape(s, { left: x + 22, top: 482, width: 320, height: 3 }, color, color);
      text(s, index === 0 ? "FILME · 1979" : "JOGO", { left: x + 24, top: 510, width: 318, height: 34 }, { fontSize: "10pt", typeface: MONO, bold: true, color, alignment: "center" });
    });
    note(s, "Também houve referências pontuais a naves de Star Wars para o hangar e a ambientes reais de pesquisa e habitação. Fontes visuais desta página: Wikipedia, LaunchBox e loja de jogos com a capa original de GTA.");
  }

  {
    const s = presentation.slides.add(); background(s, C.violet); topBar(s, "Narrativa", 11, C.violet); heading(s, "Uma decisão muda o percurso da missão", "Phi não é um inimigo; o conflito nasce da incerteza e do risco.", C.violet);
    imagePanel(s, IMG.phiFrame, { left: 56, top: 214, width: 458, height: 390 }, C.violet, { fit: "cover", alt: "Contato com Phi" });
    consoleCard(s, 558, 222, 648, 160, "Autorizar o acolhimento", "A base recebe +120 segundos e +25 de Escudo. A entrada causa +15 de contaminação, que precisa ser contida pelo Biohabitat antes de a Energia integrar a tecnologia.", C.green, "RAMO A", { bodySize: "11pt" });
    consoleCard(s, 558, 414, 648, 160, "Negar o acolhimento", "O desespero leva a nave de Phi a colidir com a base. Todos os setores recebem danos e a missão perde 90 segundos.", C.rust, "RAMO B", { bodySize: "11pt" });
    label(s, "Base Horizonte · Narrativa", 42, 13, 420, C.violet, { alignment: "left", height: 25, fontSize: "9pt" });
    note(s, "Explique que cada setor vota com informações diferentes. Em caso de empate, o Protocolo Hipátia exige cooperação dos quatro setores antes da decisão final.");
  }

  {
    const s = presentation.slides.add(); background(s, C.rust); topBar(s, "Desfechos", 12, C.rust); heading(s, "O estado da base determina o desfecho", "O motor consolida dois finais, independentemente do ramo escolhido para Phi.", C.rust);
    panel(s, { left: 58, top: 218, width: 548, height: 364 }, C.cyan, { fill: C.space, rotation: -0.7 });
    shape(s, { left: 176, top: 294, width: 310, height: 236 }, "none", C.cyan, "ellipse", { lineWidth: 8 });
    shape(s, { left: 160, top: 416, width: 342, height: 130 }, C.space, C.space);
    shape(s, { left: 322, top: 314, width: 18, height: 18 }, C.white, C.white, "ellipse");
    text(s, "ESCUDO HELIOS RESISTIU", { left: 104, top: 246, width: 456, height: 52 }, { fontSize: "25pt", typeface: DISPLAY, bold: true, color: C.cyan, alignment: "center" });
    text(s, "A Base Horizonte permanece operacional e em contato.", { left: 116, top: 506, width: 432, height: 44 }, { fontSize: "13pt", color: C.pale, alignment: "center" });
    panel(s, { left: 674, top: 218, width: 548, height: 364 }, C.red, { fill: C.space, rotation: 0.7 });
    for (let i = 0; i < 28; i++) {
      const y = 250 + i * 10;
      shape(s, { left: 704 + (i % 3) * 18, top: y, width: 480 - (i % 4) * 26, height: 3 }, i % 2 ? "#D7DCE5/36" : "#FFFFFF/18", "none");
    }
    text(s, "SINAL PERDIDO", { left: 736, top: 330, width: 424, height: 74 }, { fontSize: "31pt", typeface: MONO, bold: true, color: C.white, alignment: "center", fill: "#000000/72" });
    text(s, "O escudo não alcança a condição mínima e a comunicação com a base é interrompida.", { left: 742, top: 486, width: 412, height: 62 }, { fontSize: "13pt", color: C.pale, alignment: "center" });
    note(s, "O final estável exige integridade média suficiente, nenhum recurso essencial abaixo do piso crítico e Escudo Helios com carga mínima. Caso contrário, o jogo apresenta a perda de sinal.");
  }

  {
    const s = presentation.slides.add(); background(s, C.amber); topBar(s, "Síntese", 13, C.amber); heading(s, "Aprendizados da produção", "A experiência final nasceu da combinação entre matemática, narrativa, design e programação.", C.amber);
    const insights = [
      ["1 mês e 2 semanas", "Da pesquisa inicial ao pacote completo.", C.amber],
      ["20 dias", "Concentrados na programação do sistema.", C.cyan],
      ["Últimos dias", "Reservados para testes, ensaios e detalhes.", C.rust],
      ["3 integrantes", "Com responsabilidades complementares na aplicação.", C.green],
    ];
    insights.forEach(([big, body, color], index) => {
      const x = 62 + index * 302;
      panel(s, { left: x, top: 234, width: 270, height: 214 }, color, { fill: C.steel, rotation: index % 2 ? 1 : -1 });
      text(s, big, { left: x + 20, top: 266, width: 230, height: 70 }, { fontSize: "25pt", typeface: DISPLAY, bold: true, color, alignment: "center", rotation: index % 2 ? 1 : -1 });
      text(s, body, { left: x + 24, top: 350, width: 222, height: 66 }, { fontSize: "12pt", color: C.pale, alignment: "center", rotation: index % 2 ? 1 : -1 });
    });
    panel(s, { left: 134, top: 520, width: 1012, height: 92 }, C.ivory, { fill: C.space });
    text(s, "O jogo não substitui a oficina. Ele organiza o tempo, distribui responsabilidades e torna visíveis as consequências das decisões matemáticas.", { left: 170, top: 540, width: 940, height: 50 }, { fontSize: "16pt", typeface: DISPLAY, bold: true, color: C.ivory, alignment: "center" });
    note(s, "Encerre agradecendo a participação e abra espaço para perguntas. Esta apresentação é formativa: ela explica o processo de criação, sem repetir a aula de PA e PG nem recontar toda a oficina.");
  }

  return presentation;
}

async function exportAndValidate(presentation, buildDir, finalPath, receiptName) {
  await fs.mkdir(buildDir, { recursive: true });
  await fs.mkdir(OUTPUT, { recursive: true });
  for (const [index, slide] of presentation.slides.items.entries()) {
    const png = await presentation.export({ slide, format: "png", scale: 1 });
    await fs.writeFile(path.join(buildDir, `slide-${String(index + 1).padStart(2, "0")}.png`), new Uint8Array(await png.arrayBuffer()));
  }
  const montage = await presentation.export({ format: "webp", montage: true });
  await fs.writeFile(path.join(buildDir, "montage.webp"), new Uint8Array(await montage.arrayBuffer()));
  const candidatePath = path.join(buildDir, "candidate.pptx");
  await (await PresentationFile.exportPptx(presentation)).save(candidatePath);
  const { finalizePresentation } = await import(pathToFileURL(path.join(SKILL_DIR, "container_tools", "artifact_tool_utils.mjs")).href);
  const result = await finalizePresentation({
    explicitTotalSlideCount: presentation.slides.items.length,
    workspaceDir: ROOT,
    candidatePath,
    finalPath,
    pythonExecutable: RUNTIME_PYTHON,
    integrityValidatorPath: path.join(SKILL_DIR, "container_tools", "inspect_presentation_package_integrity.py"),
    layoutValidatorPath: path.join(SKILL_DIR, "container_tools", "inspect_presentation_layout_geometry.py"),
    layoutArgs: ["--expected-slide-size-emu", "12192000,6858000", "--validate-bullet-geometry"],
    requiredNativeTableOwnerSlides: [],
    requiredNativeChartOwnerSlides: [],
    fontPolicy: {
      basis: "user_request",
      families: [BODY, DISPLAY, MONO],
      requestQuote: "A apresentação deve seguir a mesma linha visual do jogo e começar cada frase com letra maiúscula.",
    },
    verifyArtifactToolImport: true,
    receiptPath: path.join(buildDir, receiptName),
  });
  return result;
}

const debriefOnly = process.argv.includes("--debrief-only");
const result = {};

if (!debriefOnly) {
  const intro = addIntroDeck();
  const introResult = await exportAndValidate(intro, INTRO_BUILD, INTRO_FINAL, "apresentacao_inicial.validation.json");
  result.initial = { slides: intro.slides.items.length, file: INTRO_FINAL, validation: introResult };
}

const debrief = addDebriefDeck();
const debriefResult = await exportAndValidate(debrief, FINAL_BUILD, DEBRIEF_FINAL, "apresentacao_final.validation.json");
result.debriefing = { slides: debrief.slides.items.length, file: DEBRIEF_FINAL, validation: debriefResult };

console.log(JSON.stringify(result, null, 2));
