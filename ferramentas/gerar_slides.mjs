import fs from "node:fs/promises";
import path from "node:path";
import { pathToFileURL } from "node:url";
import { Presentation, PresentationFile } from "/Users/inovacao/.cache/codex-runtimes/codex-primary-runtime/dependencies/node/node_modules/@oai/artifact-tool/dist/artifact_tool.mjs";

const ROOT = "/Users/inovacao/Documents/OFICINA ALGEBRA P ENSINO";
const CODE = path.join(ROOT, "02_CODIGO_JOGO");
const SKILL_DIR = "/Users/inovacao/.codex/plugins/cache/openai-primary-runtime/presentations/26.1205.12249/skills/presentations";
const RUNTIME_PYTHON = "/Users/inovacao/.cache/codex-runtimes/codex-primary-runtime/dependencies/python/bin/python3";
const BUILD = path.join(CODE, "tmp", "slides_build");
const OUTPUT = path.join(ROOT, "06_SLIDES");
const FINAL = path.join(OUTPUT, "horizonte_vermelho_apresentacao_final_v5.pptx");

const W = 1280;
const H = 720;
const C = {
  ink: "#071019",
  panel: "#101D29",
  panel2: "#162837",
  line: "#375063",
  paper: "#EAF0F2",
  muted: "#A9B9C4",
  oxide: "#C94C32",
  rust: "#8F2E22",
  cyan: "#52D7E8",
  amber: "#F2B33D",
  green: "#5BCB79",
  violet: "#A78BFA",
  white: "#FFFFFF",
};
const FONT = "Avenir Next";
const DISPLAY = FONT;
const MONO = FONT;

const PHI_PNG = await fs.readFile(path.join(CODE, "public/phi/phi-conceito.png"));

function addShape(slide, position, fill = C.panel, lineFill = C.line, geometry = "rect", name) {
  return slide.shapes.add({
    name,
    geometry,
    position,
    fill,
    line: { style: "solid", fill: lineFill, width: 1 },
  });
}

function addText(slide, text, position, options = {}) {
  const shape = slide.shapes.add({
    name: options.name,
    geometry: "textbox",
    position,
    fill: options.fill ?? "none",
    line: { style: "solid", fill: "none", width: 0 },
  });
  shape.text = text;
  shape.text.style = {
    typeface: options.typeface ?? FONT,
    fontSize: options.fontSize ?? "22pt",
    color: options.color ?? C.paper,
    bold: options.bold ?? false,
    italic: options.italic ?? false,
    alignment: options.alignment ?? "left",
    verticalAlignment: options.verticalAlignment ?? "middle",
    autoFit: options.autoFit ?? "shrinkText",
    wrap: "square",
    insets: options.insets ?? 0,
  };
  return shape;
}

function base(slide, section, number, accent = C.cyan) {
  slide.background.fill = C.ink;
  addShape(slide, { left: 0, top: 0, width: W, height: 8 }, accent, accent, "rect", "Top signal rule");
  addText(slide, `BASE HORIZONTE • ${section.toUpperCase()}`, { left: 58, top: 26, width: 650, height: 28 }, { fontSize: "11pt", typeface: MONO, bold: true, color: accent, name: "Section label" });
  addText(slide, String(number).padStart(2, "0"), { left: 1178, top: 26, width: 45, height: 28 }, { fontSize: "11pt", typeface: MONO, color: C.muted, alignment: "right", name: "Slide number" });
  addText(slide, "HORIZONTE VERMELHO • GRUPO 9", { left: 58, top: 684, width: 430, height: 20 }, { fontSize: "8pt", typeface: MONO, color: "#718696", name: "Footer" });
}

function title(slide, text, subtitle, accent = C.cyan) {
  const cleanTitle = text.replace(/[.]$/, "");
  const cleanSubtitle = subtitle?.replace(/[.]$/, "");
  addText(slide, cleanTitle, { left: 58, top: 62, width: 1120, height: 70 }, { fontSize: "34pt", typeface: DISPLAY, bold: true, color: C.white, verticalAlignment: "bottom", name: "Title" });
  if (cleanSubtitle) addText(slide, cleanSubtitle, { left: 60, top: 138, width: 1100, height: 40 }, { fontSize: "15pt", color: C.muted, verticalAlignment: "top", name: "Subtitle" });
  addShape(slide, { left: 58, top: 184, width: 620, height: 2 }, accent, accent, "rect", "Title divider");
}

function pill(slide, text, x, y, width, accent) {
  addShape(slide, { left: x, top: y, width, height: 34 }, C.panel2, accent, "roundRect");
  addText(slide, text.toUpperCase(), { left: x + 8, top: y + 1, width: width - 16, height: 31 }, { fontSize: "10pt", typeface: MONO, color: accent, bold: true, alignment: "center" });
}

function card(slide, x, y, width, height, heading, body, accent = C.cyan, icon = "") {
  addShape(slide, { left: x, top: y, width, height }, C.panel, C.line, "roundRect");
  addShape(slide, { left: x, top: y, width: 7, height }, accent, accent, "rect");
  if (icon) addText(slide, icon, { left: x + 20, top: y + 16, width: 54, height: 50 }, { fontSize: "25pt", typeface: MONO, color: accent, bold: true, alignment: "center" });
  addText(slide, heading, { left: x + (icon ? 88 : 24), top: y + 16, width: width - (icon ? 110 : 48), height: 34 }, { fontSize: "17pt", typeface: DISPLAY, color: C.white, bold: true });
  addText(slide, body, { left: x + 24, top: y + 62, width: width - 48, height: height - 80 }, { fontSize: "13pt", color: C.muted, verticalAlignment: "top" });
}

function note(slide, text) {
  slide.speakerNotes.text = text;
  slide.speakerNotes.setVisible(true);
}

const presentation = Presentation.create({ slideSize: { width: W, height: H } });

// 1 — Capa
{
  const s = presentation.slides.add();
  s.background.fill = C.ink;
  addShape(s, { left: 760, top: 78, width: 500, height: 500 }, C.rust, C.oxide, "ellipse");
  addShape(s, { left: 818, top: 130, width: 420, height: 420 }, C.ink, C.amber, "ellipse");
  addShape(s, { left: 872, top: 184, width: 312, height: 312 }, C.panel2, C.oxide, "ellipse");
  for (const [x, y, color, label] of [[890, 230, C.cyan, "VIDA"], [1050, 230, C.amber, "ENERGIA"], [890, 390, C.green, "BIO"], [1050, 390, C.violet, "COM"]]) {
    addShape(s, { left: x, top: y, width: 112, height: 62 }, C.panel, color, "roundRect");
    addText(s, label, { left: x + 8, top: y + 10, width: 96, height: 42 }, { fontSize: "11pt", typeface: MONO, bold: true, color, alignment: "center" });
  }
  addShape(s, { left: 986, top: 318, width: 100, height: 100 }, C.ink, C.white, "ellipse");
  addText(s, "BASE", { left: 995, top: 346, width: 82, height: 42 }, { fontSize: "11pt", typeface: MONO, bold: true, color: C.white, alignment: "center" });
  addShape(s, { left: 0, top: 0, width: 664, height: 720 }, C.ink, C.ink);
  addShape(s, { left: 0, top: 0, width: 12, height: 720 }, C.oxide, C.oxide);
  addText(s, "MISSÃO DIDÁTICA • MARTE", { left: 66, top: 82, width: 470, height: 30 }, { fontSize: "11pt", typeface: MONO, bold: true, color: C.oxide });
  addText(s, "HORIZONTE\nVERMELHO", { left: 62, top: 128, width: 500, height: 190 }, { fontSize: "47pt", typeface: DISPLAY, bold: true, color: C.white, verticalAlignment: "middle" });
  addText(s, "Oficina introdutória de sequências, progressão aritmética e progressão geométrica", { left: 66, top: 326, width: 480, height: 104 }, { fontSize: "20pt", color: C.paper, verticalAlignment: "top" });
  pill(s, "1º ano do Ensino Médio", 66, 468, 252, C.cyan);
  pill(s, "105 minutos", 330, 468, 184, C.amber);
  addText(s, "José Nery • Lucas Oliveira • Isis Rocha", { left: 66, top: 564, width: 500, height: 38 }, { fontSize: "13pt", color: C.muted });
  addText(s, "Universidade de Brasília • Álgebra para o Ensino 1", { left: 66, top: 608, width: 510, height: 34 }, { fontSize: "10pt", typeface: MONO, color: "#718696" });
  note(s, "Abra a apresentação antes da chegada do público. Esta capa pode permanecer na TV enquanto a sala é organizada.");
}

// 2 — Rota
{
  const s = presentation.slides.add(); base(s, "plano de voo", 2, C.amber); title(s, "A rota da oficina", "A matemática vem antes da emergência; a narrativa começa somente após o credenciamento.", C.amber);
  const steps = [
    ["01", "Aula introdutória", "18 min", C.cyan],
    ["02", "Regras e credenciamento", "12 min", C.amber],
    ["03", "Missão em Marte", "45 min", C.oxide],
    ["04", "Formalização", "15 min", C.violet],
    ["05", "Apreciação e projeções", "15 min", C.green],
  ];
  let x = 58;
  for (const [n, label, time, color] of steps) {
    const w = 214;
    addShape(s, { left: x, top: 250, width: w, height: 238 }, C.panel, C.line, "roundRect");
    addText(s, n, { left: x + 18, top: 270, width: 54, height: 44 }, { fontSize: "22pt", typeface: MONO, bold: true, color });
    addText(s, label, { left: x + 18, top: 330, width: w - 36, height: 70 }, { fontSize: "17pt", typeface: DISPLAY, bold: true, color: C.white, verticalAlignment: "top" });
    addText(s, time, { left: x + 18, top: 432, width: w - 36, height: 34 }, { fontSize: "13pt", typeface: MONO, color });
    x += 232;
  }
  addText(s, "A sequência operacional é fixa: ensinar → organizar → investigar → sistematizar → refletir.", { left: 58, top: 546, width: 1164, height: 54 }, { fontSize: "19pt", color: C.paper, alignment: "center" });
  note(s, "Explique a ordem sem antecipar Phi. Informe que a aula introdutória não possui penalidade e que a emergência ainda não começou.");
}

// 3 — Sequências
{
  const s = presentation.slides.add(); base(s, "aula introdutória", 3, C.cyan); title(s, "Sequência: uma lista ordenada com regra", "Observar termos não basta; precisamos justificar a regra usada para prever.", C.cyan);
  addText(s, "1, 1, 2, 3, 5, 8, …", { left: 80, top: 230, width: 570, height: 86 }, { fontSize: "38pt", typeface: MONO, bold: true, color: C.white, alignment: "center" });
  addText(s, "Cada termo, a partir do terceiro, soma os dois anteriores.", { left: 110, top: 322, width: 510, height: 56 }, { fontSize: "17pt", color: C.muted, alignment: "center" });
  card(s, 700, 218, 470, 168, "Pergunta de investigação", "Qual seria o próximo termo? Há outra regra coerente com os mesmos seis valores?", C.amber, "?");
  card(s, 80, 430, 1090, 150, "Ideia central", "Uma sequência é uma função cujo domínio é um conjunto ordenado de índices. Poucos termos podem admitir continuações diferentes; a previsão precisa declarar a regra.", C.cyan, "Σ");
  note(s, "Pergunte antes de explicar. Aceite respostas diferentes se vierem acompanhadas de uma regra coerente. Depois, apresente a regra de Fibonacci como um exemplo, não como a única continuação logicamente possível.");
}

// 4 — PA
{
  const s = presentation.slides.add(); base(s, "aula introdutória", 4, C.amber); title(s, "PA: o crescimento acontece por adição", "Compare termos consecutivos e procure uma diferença constante.", C.amber);
  addText(s, "20  →  25  →  30  →  35", { left: 90, top: 230, width: 1100, height: 84 }, { fontSize: "35pt", typeface: MONO, bold: true, color: C.white, alignment: "center" });
  for (const x of [278, 526, 774]) {
    addText(s, "+5", { left: x, top: 307, width: 90, height: 36 }, { fontSize: "15pt", typeface: MONO, bold: true, color: C.amber, alignment: "center" });
  }
  card(s, 90, 396, 500, 154, "Recorrência", "Próximo termo = termo anterior + razão", C.amber, "+");
  card(s, 620, 396, 570, 154, "Termo geral", "aₙ = a₁ + (n − 1)r", C.amber, "n");
  addText(s, "Neste exemplo: a₁ = 20 e r = 5.", { left: 90, top: 580, width: 1100, height: 44 }, { fontSize: "17pt", color: C.paper, alignment: "center" });
  note(s, "Calcule as três diferenças com o grupo. Destaque que a razão da PA pode ser positiva, negativa ou nula.");
}

// 5 — PG
{
  const s = presentation.slides.add(); base(s, "aula introdutória", 5, C.green); title(s, "PG: o crescimento acontece por multiplicação", "Compare termos consecutivos e procure um quociente constante.", C.green);
  addText(s, "3  →  6  →  12  →  24", { left: 90, top: 230, width: 1100, height: 84 }, { fontSize: "35pt", typeface: MONO, bold: true, color: C.white, alignment: "center" });
  for (const x of [278, 526, 774]) {
    addText(s, "×2", { left: x, top: 307, width: 90, height: 36 }, { fontSize: "15pt", typeface: MONO, bold: true, color: C.green, alignment: "center" });
  }
  card(s, 90, 396, 500, 154, "Recorrência", "Próximo termo = termo anterior × razão", C.green, "×");
  card(s, 620, 396, 570, 154, "Termo geral", "aₙ = a₁ · q⁽ⁿ⁻¹⁾", C.green, "n");
  addText(s, "Neste exemplo: a₁ = 3 e q = 2.", { left: 90, top: 580, width: 1100, height: 44 }, { fontSize: "17pt", color: C.paper, alignment: "center" });
  note(s, "Calcule os quocientes com o grupo. Compare o crescimento multiplicativo com o crescimento aditivo da PA.");
}

// 6 — Diagnóstico
{
  const s = presentation.slides.add(); base(s, "diagnóstico sem penalidade", 6, C.violet); title(s, "Três sinais para classificar", "Conversem, registrem a regra no papel e justifiquem o próximo termo.", C.violet);
  card(s, 58, 220, 362, 240, "Sinal A", "2, 5, 8, 11, …\n\nPA, PG ou outra?\nRazão? Próximo termo?", C.cyan, "A");
  card(s, 458, 220, 362, 240, "Sinal B", "5, 10, 20, 40, …\n\nPA, PG ou outra?\nRazão? Próximo termo?", C.green, "B");
  card(s, 858, 220, 362, 240, "Sinal C", "1, 4, 9, 16, …\n\nPA, PG ou outra?\nQual regra justifica?", C.amber, "C");
  addShape(s, { left: 198, top: 514, width: 884, height: 74 }, C.panel2, C.line, "roundRect");
  addText(s, "Sem cronômetro • sem perda de integridade • correção coletiva", { left: 220, top: 526, width: 840, height: 48 }, { fontSize: "17pt", typeface: MONO, bold: true, color: C.paper, alignment: "center" });
  note(s, "Respostas: A é PA, r = 3, próximo 14. B é PG, q = 2, próximo 80. C não é PA nem PG; são quadrados perfeitos, próximo 25. Esta etapa não altera recursos.");
}

// 7 — Regras
{
  const s = presentation.slides.add(); base(s, "briefing", 7, C.amber); title(s, "Antes de assumir o posto", "Cada setor trabalha com um terminal, um Líder e responsabilidades nominais.", C.amber);
  card(s, 58, 214, 365, 165, "1. Líder e porta-voz", "Quem escaneia o QR cadastra a equipe e concentra a comunicação operacional com o administrador.", C.cyan, "L");
  card(s, 458, 214, 365, 165, "2. Raciocínio no papel", "O terminal indica a pessoa responsável; toda a equipe pode discutir a estratégia antes do envio.", C.green, "✎");
  card(s, 858, 214, 365, 165, "3. Erro gera consequência", "A resposta incorreta reduz tempo e integridade, libera pistas e permite recalcular.", C.oxide, "!");
  card(s, 258, 418, 365, 165, "4. Pausa Pedagógica", "Dúvidas coletivas congelam tempo, missões, áudio e eventos até a mediação terminar.", C.amber, "Ⅱ");
  card(s, 658, 418, 365, 165, "5. Um sistema interdependente", "A base só sobrevive quando os quatro setores compartilham resultados.", C.violet, "4");
  note(s, "Somente agora apresente os QR Codes e faça o credenciamento. Reforce que cada setor aceita de um a sete integrantes e que o Líder não responde automaticamente pelas missões dos colegas.");
}

// 8 — Setores
{
  const s = presentation.slides.add(); base(s, "credenciamento", 8, C.cyan); title(s, "Quatro setores. Uma única base.", "As identidades usam cor, símbolo, padrão e nome; nenhuma função depende apenas da cor.", C.cyan);
  const sectors = [
    ["SUPORTE À VIDA", "O₂", "Atmosfera, pressão e filtragem", C.cyan],
    ["ENERGIA", "⚡", "Rede elétrica, núcleo e escudo", C.amber],
    ["BIOHABITAT", "⌬", "Cultivo, contenção e ecossistema", C.green],
    ["COMUNICAÇÃO E NAVEGAÇÃO", "⌁", "Radar, enlace e trajetória", C.violet],
  ];
  sectors.forEach(([name, icon, desc, color], i) => {
    const x = 58 + (i % 2) * 590;
    const y = 222 + Math.floor(i / 2) * 190;
    card(s, x, y, 558, 154, name, desc, color, icon);
  });
  addText(s, "Escaneiem o QR do setor indicado. A primeira pessoa será identificada como Líder.", { left: 120, top: 588, width: 1040, height: 44 }, { fontSize: "17pt", color: C.paper, alignment: "center" });
  note(s, "Distribua os crachás físicos aos quatro Líderes depois do cadastro. Confirme nomes e quantidade antes de iniciar a abertura narrativa.");
}

// 9 — Divider mission
{
  const s = presentation.slides.add();
  s.background.fill = C.ink;
  addShape(s, { left: 610, top: 54, width: 610, height: 610 }, C.rust, C.oxide, "ellipse");
  addShape(s, { left: 676, top: 120, width: 478, height: 478 }, C.oxide, C.amber, "ellipse");
  addShape(s, { left: 746, top: 190, width: 338, height: 338 }, C.ink, C.oxide, "ellipse");
  addText(s, "T − 43:30", { left: 792, top: 302, width: 248, height: 82 }, { fontSize: "32pt", typeface: MONO, bold: true, color: C.amber, alignment: "center" });
  addText(s, "FRENTE PRINCIPAL", { left: 790, top: 394, width: 252, height: 42 }, { fontSize: "11pt", typeface: MONO, bold: true, color: C.oxide, alignment: "center" });
  addShape(s, { left: 0, top: 0, width: 526, height: H }, C.ink, C.ink);
  addShape(s, { left: 0, top: 0, width: 12, height: H }, C.oxide, C.oxide);
  addText(s, "INÍCIO DA OPERAÇÃO", { left: 58, top: 110, width: 380, height: 36 }, { fontSize: "11pt", typeface: MONO, bold: true, color: C.oxide });
  addText(s, "A ONDA\nPRECURSORA\nCHEGOU.", { left: 58, top: 168, width: 390, height: 240 }, { fontSize: "43pt", typeface: DISPLAY, bold: true, color: C.white, verticalAlignment: "middle" });
  addText(s, "A primeira descarga queimou sistemas críticos. A frente principal está a caminho.", { left: 58, top: 436, width: 370, height: 100 }, { fontSize: "18pt", color: C.paper, verticalAlignment: "top" });
  addText(s, "Assumam seus postos.", { left: 58, top: 582, width: 370, height: 48 }, { fontSize: "17pt", typeface: MONO, bold: true, color: C.amber });
  note(s, "A partir daqui, não use os slides como tela principal. Ative a Estação na TV e deixe a cinemática contar a emergência. A tempestade era prevista, mas a onda precursora chegou antes, derrubou energia e impediu a ativação do escudo.");
}

// 10 — dinâmica durante game
{
  const s = presentation.slides.add(); base(s, "apoio do apresentador", 10, C.oxide); title(s, "Durante a missão", "Este slide é de apoio ao trio; a TV deve permanecer na Estação durante o jogo.", C.oxide);
  addShape(s, { left: 58, top: 210, width: 704, height: 402 }, C.panel, C.line, "roundRect");
  const rooms = [[84, 238, C.cyan, "SUPORTE À VIDA"], [422, 238, C.amber, "ENERGIA"], [84, 426, C.green, "BIOHABITAT"], [422, 426, C.violet, "COMUNICAÇÃO"]];
  for (const [x, y, color, label] of rooms) {
    addShape(s, { left: x, top: y, width: 314, height: 154 }, C.ink, color, "roundRect");
    addText(s, label, { left: x + 18, top: y + 16, width: 278, height: 32 }, { fontSize: "11pt", typeface: MONO, bold: true, color });
    addShape(s, { left: x + 22, top: y + 72, width: 72, height: 48 }, C.panel2, color, "rect");
    addShape(s, { left: x + 118, top: y + 72, width: 72, height: 48 }, C.panel2, color, "rect");
    addShape(s, { left: x + 214, top: y + 72, width: 72, height: 48 }, C.panel2, color, "rect");
  }
  addShape(s, { left: 376, top: 365, width: 68, height: 68 }, C.oxide, C.white, "ellipse");
  addText(s, "NÚCLEO", { left: 379, top: 383, width: 62, height: 30 }, { fontSize: "8pt", typeface: MONO, bold: true, color: C.white, alignment: "center" });
  card(s, 800, 210, 422, 116, "Administrador", "Controla pelo celular; usa Pausa Pedagógica quando a dúvida é coletiva.", C.amber, "A");
  card(s, 800, 344, 422, 116, "Mediador 1", "Acompanha Suporte à Vida e Energia sem fornecer respostas prontas.", C.cyan, "1");
  card(s, 800, 478, 422, 134, "Mediador 2", "Acompanha Biohabitat e Comunicação; observa argumentação e acessibilidade.", C.green, "2");
  note(s, "Não projete este slide sobre o mapa durante a partida. Ele serve para o ensaio e para orientar a divisão das falas.");
}

// 11 — Phi (after reveal)
{
  const s = presentation.slides.add(); base(s, "evento narrativo", 11, C.violet); title(s, "Um pedido de abrigo interrompe a rotina", "Phi não é hostil. A informação chega fragmentada, e cada setor enxerga um risco diferente.", C.violet);
  addShape(s, { left: 58, top: 212, width: 746, height: 420 }, C.panel, C.violet, "roundRect");
  s.images.add({ blob: PHI_PNG, contentType: "image/png", alt: "Conceito visual original do viajante Phi", fit: "contain", position: { left: 82, top: 226, width: 698, height: 392 } });
  card(s, 836, 212, 386, 184, "Decisão distribuída", "Cada setor recebe uma preocupação exclusiva e registra um voto. Em empate, o Protocolo Hipátia exige cooperação.", C.violet, "Φ");
  card(s, 836, 418, 386, 214, "Consequências coerentes", "Acolher: contaminação acidental, contenção e tecnologia.\n\nNegar: colisão desesperada e danos externos.\n\nPhi jamais vira vilão.", C.oxide, "↯");
  note(s, "Só mostre este slide depois que Phi já tiver aparecido na TV, se for necessário retomar a lógica da decisão. A fala usa bipes sintetizados originais e legendas integrais.");
}

// 12 — Formalização
{
  const s = presentation.slides.add(); base(s, "após a missão", 12, C.cyan); title(s, "Formalizar é nomear o que já foi usado", "Retomem estratégias reais das equipes antes de apresentar as expressões gerais.", C.cyan);
  card(s, 58, 218, 356, 300, "Sequência", "Pergunta-chave\n\nQual regra organiza os termos?\n\nA regra foi recorrente, explícita ou contextual?", C.violet, "S");
  card(s, 462, 218, 356, 300, "Progressão aritmética", "Diferença constante\n\nr = aₙ − aₙ₋₁\n\naₙ = a₁ + (n − 1)r", C.amber, "+");
  card(s, 866, 218, 356, 300, "Progressão geométrica", "Quociente constante\n\nq = aₙ ÷ aₙ₋₁\n\naₙ = a₁ · q⁽ⁿ⁻¹⁾", C.green, "×");
  addText(s, "PA ↔ crescimento linear discreto   •   PG ↔ crescimento exponencial discreto", { left: 92, top: 558, width: 1096, height: 54 }, { fontSize: "19pt", typeface: MONO, bold: true, color: C.paper, alignment: "center" });
  note(s, "Escolha pelo menos uma missão resolvida por cada setor. Mostre como diferenças ou quocientes justificaram a classificação. Não introduza soma dos termos.");
}

// 13 — Apreciação
{
  const s = presentation.slides.add(); base(s, "apreciação", 13, C.green); title(s, "O que aprendemos com a operação?", "O relatório final é um ponto de partida para conversa, não um placar de pessoas.", C.green);
  addShape(s, { left: 58, top: 214, width: 660, height: 384 }, C.panel, C.green, "roundRect");
  addText(s, "RELATÓRIO DE SOBREVIVÊNCIA", { left: 84, top: 238, width: 608, height: 38 }, { fontSize: "15pt", typeface: MONO, bold: true, color: C.green });
  const metricas = [["Missões concluídas", "48"], ["Tentativas incorretas", "14"], ["Escudo Helios", "ESTÁVEL"], ["Estado da base", "OPERACIONAL"]];
  metricas.forEach(([rotulo, valor], i) => {
    const y = 292 + i * 66;
    addShape(s, { left: 84, top: y, width: 608, height: 52 }, C.ink, C.line, "roundRect");
    addText(s, rotulo, { left: 102, top: y + 8, width: 310, height: 36 }, { fontSize: "12pt", color: C.muted });
    addText(s, valor, { left: 430, top: y + 8, width: 240, height: 36 }, { fontSize: "13pt", typeface: MONO, bold: true, color: C.paper, alignment: "right" });
  });
  addText(s, "Prêmios humorísticos pertencem aos setores, nunca a pessoas.", { left: 86, top: 562, width: 604, height: 26 }, { fontSize: "10pt", color: C.muted, italic: true, alignment: "center" });
  const prompts = ["Qual estratégia vocês revisaram?", "Que contribuição de outro setor foi indispensável?", "Como a decisão sobre Phi alterou o problema?", "Onde a matemática informou — mas não decidiu sozinha?"];
  prompts.forEach((p, i) => {
    addShape(s, { left: 760, top: 214 + i * 96, width: 462, height: 76 }, C.panel, C.line, "roundRect");
    addText(s, `${i + 1}`, { left: 776, top: 229 + i * 96, width: 42, height: 42 }, { fontSize: "17pt", typeface: MONO, bold: true, color: C.green, alignment: "center" });
    addText(s, p, { left: 828, top: 223 + i * 96, width: 374, height: 58 }, { fontSize: "14pt", color: C.paper });
  });
  note(s, "Proteja a exposição individual: fale por setor, não por pessoa. Precisão deve aparecer junto do número de tentativas. Valorize revisão, cooperação e justificativa.");
}

// 14 — Projeções
{
  const s = presentation.slides.add(); base(s, "projeções", 14, C.amber); title(s, "Sequências além da sala", "A estrutura matemática atravessa contextos muito diferentes.", C.amber);
  card(s, 58, 220, 268, 230, "Finanças", "Depósitos periódicos podem formar PA; juros compostos modelam crescimento multiplicativo.", C.amber, "$");
  card(s, 356, 220, 268, 230, "Populações", "Variações constantes e taxas proporcionais produzem modelos discretos distintos.", C.green, "P");
  card(s, 654, 220, 268, 230, "Tecnologia", "Capacidade, propagação e desempenho podem ser descritos termo a termo.", C.cyan, "T");
  card(s, 952, 220, 268, 230, "Decisões", "O modelo ajuda a prever, mas hipóteses, limites e consequências precisam ser discutidos.", C.violet, "?");
  addShape(s, { left: 164, top: 500, width: 952, height: 92 }, C.panel2, C.amber, "roundRect");
  addText(s, "Resposta de saída: como reconhecer PA, PG ou outra sequência sem usar apenas as siglas?", { left: 190, top: 516, width: 900, height: 60 }, { fontSize: "19pt", typeface: DISPLAY, bold: true, color: C.white, alignment: "center" });
  note(s, "Peça uma resposta oral curta ou em papel. A resposta deve mencionar diferença constante, quociente constante ou outra regra explicitada.");
}

// 15 — Referências e fechamento
{
  const s = presentation.slides.add(); base(s, "encerramento", 15, C.oxide); title(s, "Referências visuais declaradas", "Princípios de câmera, legibilidade, isolamento e interface — sem copiar assets ou composições.", C.oxide);
  const refs = [
    ["CÂMERA E ENQUADRAMENTO", "Resident Evil 3: Nemesis • Silent Hill 1 e 3 • Fatal Frame (PS2)", C.oxide],
    ["LEITURA ESPACIAL E SETORES", "The Escapists • Among Us", C.cyan],
    ["TENSÃO E CONTATO", "Dead Space • Alien: O Oitavo Passageiro", C.violet],
    ["TERMINAL DIEGÉTICO", "Fallout: New Vegas — princípio do Pip-Boy", C.green],
  ];
  refs.forEach(([h, b, color], i) => {
    const y = 214 + i * 90;
    addShape(s, { left: 58, top: y, width: 1164, height: 72 }, C.panel, C.line, "roundRect");
    addShape(s, { left: 58, top: y, width: 8, height: 72 }, color, color, "rect");
    addText(s, h, { left: 84, top: y + 10, width: 340, height: 48 }, { fontSize: "11pt", typeface: MONO, bold: true, color });
    addText(s, b, { left: 430, top: y + 10, width: 760, height: 48 }, { fontSize: "16pt", color: C.paper });
  });
  addText(s, "BNCC: EM13MAT507 e EM13MAT508 • Currículo em Movimento do DF: MAT19FG, MAT20FG, MAT21FG e MAT26FG", { left: 74, top: 590, width: 1132, height: 44 }, { fontSize: "12pt", typeface: MONO, color: C.muted, alignment: "center" });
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

const { finalizePresentation } = await import(pathToFileURL(path.join(SKILL_DIR, "container_tools/artifact_tool_utils.mjs")).href);
const requirements = {
  explicitTotalSlideCount: 15,
  requiredNativeTableOwnerSlides: [],
  requiredNativeChartOwnerSlides: [],
};
const fontPolicy = { basis: "design", families: [FONT] };
const result = await finalizePresentation({
  ...requirements,
  workspaceDir: ROOT,
  candidatePath,
  finalPath: FINAL,
  pythonExecutable: RUNTIME_PYTHON,
  integrityValidatorPath: path.join(SKILL_DIR, "container_tools/inspect_presentation_package_integrity.py"),
  layoutValidatorPath: path.join(SKILL_DIR, "container_tools/inspect_presentation_layout_geometry.py"),
  layoutArgs: ["--expected-slide-size-emu", "12192000,6858000", "--validate-bullet-geometry"],
  requiredNativeTableOwnerSlides: [],
  fontPolicy,
  verifyArtifactToolImport: true,
  receiptPath: path.join(BUILD, "horizonte_vermelho_apresentacao_v5.validation.json"),
});

console.log(JSON.stringify({ slides: presentation.slides.items.length, final: FINAL, result }, null, 2));
