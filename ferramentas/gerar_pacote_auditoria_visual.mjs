#!/usr/bin/env node

import { createHash } from "node:crypto";
import { execFileSync } from "node:child_process";
import {
  copyFileSync,
  cpSync,
  existsSync,
  mkdirSync,
  readFileSync,
  readdirSync,
  statSync,
  writeFileSync,
} from "node:fs";
import { basename, dirname, extname, join, relative } from "node:path";

const ROOT = "/Users/inovacao/Documents/OFICINA ALGEBRA P ENSINO";
const OUT = join(ROOT, "08_AUDITORIA_VISUAL", "PACOTE_REVISAO_VISUAL_COMPLETO_2026-12-07");
const VISUAL = new Set([".png", ".jpg", ".jpeg", ".svg", ".webp", ".gif", ".avif"]);

if (existsSync(OUT)) {
  throw new Error(`O destino já existe: ${OUT}`);
}

const sources = [
  {
    category: "01_ARTES_ATUAIS/identidade_visual",
    root: join(ROOT, "03_ARTE_2D", "identidade"),
    status: "Arte atual ou proposta produzida para o projeto",
  },
  {
    category: "01_ARTES_ATUAIS/mapa_e_sprites",
    root: join(ROOT, "03_ARTE_2D", "mapa_base_viva"),
    status: "Arte atual do mapa e sprites",
  },
  {
    category: "01_ARTES_ATUAIS/arquivos_publicos_do_jogo",
    root: join(ROOT, "02_CODIGO_JOGO", "public"),
    status: "Arquivo publicado e consumido pelo aplicativo",
  },
  {
    category: "01_ARTES_ATUAIS/materiais_impressos",
    root: join(ROOT, "05_MATERIAIS_IMPRESSOS"),
    status: "Arte ou imagem dos materiais impressos",
  },
  {
    category: "02_TELAS_E_CAPTURAS",
    root: join(ROOT, "07_TESTES_E_ENSAIOS"),
    status: "Captura de teste; pode representar estado atual ou histórico",
    accept: (p) => /captur|ensaio_d06/i.test(p),
  },
  {
    category: "03_REFERENCIAS_EXTERNAS",
    root: join(ROOT, "03_ARTE_2D", "referencias"),
    status: "Referência externa; não é arte final do projeto",
  },
  {
    category: "04_SLIDES_RENDERIZADOS",
    root: join(ROOT, "02_CODIGO_JOGO", "tmp", "slides_build_v9"),
    status: "Render da apresentação atual",
    accept: (p) => /slide-\d+\.png$|montage\.(png|webp)$/i.test(p),
  },
];

function walk(root, callback) {
  if (!existsSync(root)) return;
  for (const name of readdirSync(root)) {
    if (["node_modules", "dist", ".git"].includes(name)) continue;
    const path = join(root, name);
    const st = statSync(path);
    if (st.isDirectory()) walk(path, callback);
    else callback(path);
  }
}

function safeCopy(src, dst) {
  mkdirSync(dirname(dst), { recursive: true });
  copyFileSync(src, dst);
}

const originByPackagePath = new Map();
for (const source of sources) {
  walk(source.root, (file) => {
    if (!VISUAL.has(extname(file).toLowerCase())) return;
    if (source.accept && !source.accept(file)) return;
    const rel = relative(source.root, file);
    const packaged = join(OUT, source.category, rel);
    safeCopy(file, packaged);
    originByPackagePath.set(relative(OUT, packaged), { origin: file, status: source.status });
  });
}

const docsDir = join(OUT, "05_DOCUMENTOS_RENDERIZADOS");
mkdirSync(docsDir, { recursive: true });

const documents = [
  join(ROOT, "01_DOCUMENTOS", "output", "pdf", "relatorio_roteiro_final.pdf"),
  join(ROOT, "05_MATERIAIS_IMPRESSOS", "apoio", "fichas_contingencia_setores.pdf"),
  join(ROOT, "05_MATERIAIS_IMPRESSOS", "apoio", "cartao_formulas.pdf"),
  join(ROOT, "05_MATERIAIS_IMPRESSOS", "crachas", "crachas_lideres_impressao.pdf"),
  join(ROOT, "05_MATERIAIS_IMPRESSOS", "envelopes", "etiquetas_envelopes_setores.pdf"),
];

for (const pdf of documents) {
  if (!existsSync(pdf)) continue;
  const stem = basename(pdf, ".pdf");
  const targetDir = join(docsDir, stem);
  mkdirSync(targetDir, { recursive: true });
  safeCopy(pdf, join(targetDir, basename(pdf)));
  execFileSync("pdftoppm", ["-png", "-r", "120", pdf, join(targetDir, "pagina")], { stdio: "ignore" });
  for (const name of readdirSync(targetDir)) {
    if (!name.endsWith(".png")) continue;
    const packaged = join(targetDir, name);
    originByPackagePath.set(relative(OUT, packaged), {
      origin: `${pdf} — página renderizada`,
      status: "Página do documento final",
    });
  }
}

const editable = [
  join(ROOT, "01_DOCUMENTOS", "05_relatorio_roteiro_final.docx"),
  join(ROOT, "06_SLIDES", "horizonte_vermelho_apresentacao_inicial_sem_spoilers_v3.pptx"),
  join(ROOT, "06_SLIDES", "horizonte_vermelho_apresentacao_final_desenvolvimento_v9.pptx"),
];
const editDir = join(OUT, "06_ARQUIVOS_EDITAVEIS");
mkdirSync(editDir, { recursive: true });
for (const file of editable) if (existsSync(file)) safeCopy(file, join(editDir, basename(file)));

function pngDimensions(buf) {
  if (buf.length >= 24 && buf.toString("ascii", 1, 4) === "PNG") {
    return [buf.readUInt32BE(16), buf.readUInt32BE(20)];
  }
  return null;
}

function jpegDimensions(buf) {
  if (buf[0] !== 0xff || buf[1] !== 0xd8) return null;
  let i = 2;
  while (i + 9 < buf.length) {
    if (buf[i] !== 0xff) { i += 1; continue; }
    const marker = buf[i + 1];
    const len = buf.readUInt16BE(i + 2);
    if ([0xc0, 0xc1, 0xc2, 0xc3, 0xc5, 0xc6, 0xc7, 0xc9, 0xca, 0xcb, 0xcd, 0xce, 0xcf].includes(marker)) {
      return [buf.readUInt16BE(i + 7), buf.readUInt16BE(i + 5)];
    }
    i += 2 + len;
  }
  return null;
}

function svgDimensions(buf) {
  const text = buf.toString("utf8", 0, Math.min(buf.length, 12000));
  const vb = text.match(/viewBox=["']\s*[-\d.]+\s+[-\d.]+\s+([\d.]+)\s+([\d.]+)["']/i);
  if (vb) return [Number(vb[1]), Number(vb[2])];
  const w = text.match(/<svg[^>]*\bwidth=["']([\d.]+)/i);
  const h = text.match(/<svg[^>]*\bheight=["']([\d.]+)/i);
  return w && h ? [Number(w[1]), Number(h[1])] : null;
}

const records = [];
walk(OUT, (file) => {
  const ext = extname(file).toLowerCase();
  if (!VISUAL.has(ext)) return;
  const buf = readFileSync(file);
  const packaged = relative(OUT, file);
  const meta = originByPackagePath.get(packaged) ?? {
    origin: file,
    status: packaged.startsWith("05_DOCUMENTOS") ? "Página do documento final" : "Arquivo visual",
  };
  const dims = ext === ".png" ? pngDimensions(buf) : [".jpg", ".jpeg"].includes(ext) ? jpegDimensions(buf) : ext === ".svg" ? svgDimensions(buf) : null;
  records.push({
    packaged,
    category: packaged.split("/")[0],
    status: meta.status,
    origin: meta.origin,
    ext: ext.slice(1),
    bytes: buf.length,
    width: dims?.[0] ?? "",
    height: dims?.[1] ?? "",
    sha256: createHash("sha256").update(buf).digest("hex"),
  });
});
records.sort((a, b) => a.packaged.localeCompare(b.packaged, "pt-BR"));

const groups = new Map();
for (const record of records) {
  const list = groups.get(record.sha256) ?? [];
  list.push(record);
  groups.set(record.sha256, list);
}
let duplicateGroup = 0;
for (const list of groups.values()) {
  if (list.length < 2) continue;
  duplicateGroup += 1;
  for (const item of list) item.duplicateGroup = `D${String(duplicateGroup).padStart(3, "0")}`;
}

const csvEscape = (value) => `"${String(value ?? "").replaceAll('"', '""')}"`;
const csv = [
  ["arquivo_no_pacote", "categoria", "situacao", "origem", "extensao", "largura", "altura", "bytes", "sha256", "grupo_duplicata"],
  ...records.map((r) => [r.packaged, r.category, r.status, r.origin, r.ext, r.width, r.height, r.bytes, r.sha256, r.duplicateGroup ?? ""]),
].map((row) => row.map(csvEscape).join(",")).join("\n");
writeFileSync(join(OUT, "inventario_visual.csv"), csv, "utf8");

const categories = [...new Set(records.map((r) => r.category))];
const totalBytes = records.reduce((sum, r) => sum + r.bytes, 0);
const summary = categories.map((cat) => ({ cat, count: records.filter((r) => r.category === cat).length }));

const cards = records.map((r, index) => {
  const path = r.packaged.split("/").map(encodeURIComponent).join("/");
  const dims = r.width && r.height ? `${r.width} × ${r.height}` : "dimensões não identificadas";
  return `<article class="card" data-cat="${r.category}" data-search="${(r.packaged + " " + r.origin + " " + r.status).toLowerCase().replaceAll('"', "&quot;")}">
    <a class="preview" href="${path}" target="_blank"><img loading="lazy" src="${path}" alt="${basename(r.packaged).replaceAll('"', "&quot;")}"></a>
    <div class="meta"><b>${String(index + 1).padStart(4, "0")} · ${basename(r.packaged)}</b><span>${r.category}</span><span>${dims} · ${(r.bytes / 1024).toFixed(0)} KiB${r.duplicateGroup ? ` · duplicata ${r.duplicateGroup}` : ""}</span><small>${r.status}</small><code>${r.packaged}</code><details><summary>Origem</summary><code>${r.origin}</code></details></div>
  </article>`;
}).join("\n");

const buttons = ["TODAS", ...categories].map((cat) => `<button data-filter="${cat}">${cat === "TODAS" ? `TODAS (${records.length})` : `${cat} (${records.filter((r) => r.category === cat).length})`}</button>`).join("");

const html = `<!doctype html><html lang="pt-BR"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><title>Auditoria visual — Horizonte Vermelho</title><style>
:root{color-scheme:dark;font-family:system-ui;background:#070b14;color:#eaf2ff}*{box-sizing:border-box}body{margin:0}header{position:sticky;top:0;z-index:3;background:#090f1eeF;border-bottom:1px solid #31405d;padding:18px 24px;backdrop-filter:blur(12px)}h1{margin:0 0 6px;font-size:26px}p{margin:4px 0;color:#b5c0d0}.filters{display:flex;gap:8px;overflow:auto;margin-top:14px;padding-bottom:4px}button{background:#10192b;color:#dce8ff;border:1px solid #405272;padding:8px 12px;border-radius:8px;white-space:nowrap;cursor:pointer}button.active{border-color:#ff9447;color:#ffd2b1}input{width:100%;margin-top:12px;background:#050912;color:white;border:1px solid #405272;border-radius:8px;padding:11px 13px;font-size:16px}main{display:grid;grid-template-columns:repeat(auto-fill,minmax(280px,1fr));gap:14px;padding:20px}.card{background:#0e1626;border:1px solid #293956;border-radius:12px;overflow:hidden}.preview{display:flex;height:220px;background:#03060c;align-items:center;justify-content:center}.preview img{max-width:100%;max-height:100%;object-fit:contain}.meta{padding:12px;display:grid;gap:5px}.meta span,.meta small{color:#aebbd0}.meta code{font-size:11px;word-break:break-all;color:#8293b0}.meta details code{color:#a9b8d2}.hidden{display:none!important}</style></head><body><header><h1>Horizonte Vermelho — pacote completo de auditoria visual</h1><p>${records.length} arquivos visuais · ${(totalBytes / 1024 / 1024).toFixed(1)} MiB · ${groups.size} conteúdos únicos · ${duplicateGroup} grupos de duplicatas.</p><p>“Artes atuais” são fontes e arquivos publicados. “Telas e capturas” inclui ensaios atuais e históricos. “Referências externas” não deve ser corrigida como se fosse arte do projeto.</p><div class="filters">${buttons}</div><input id="search" placeholder="Pesquisar nome, caminho, origem ou situação"></header><main>${cards}</main><script>
let filter='TODAS';const q=document.querySelector('#search');const cards=[...document.querySelectorAll('.card')];function apply(){const s=q.value.trim().toLowerCase();for(const c of cards)c.classList.toggle('hidden',(filter!=='TODAS'&&c.dataset.cat!==filter)||(s&&!c.dataset.search.includes(s)))}document.querySelectorAll('button').forEach((b,i)=>{if(i===0)b.classList.add('active');b.onclick=()=>{document.querySelectorAll('button').forEach(x=>x.classList.remove('active'));b.classList.add('active');filter=b.dataset.filter;apply()}});q.oninput=apply;
</script></body></html>`;
writeFileSync(join(OUT, "ABRIR_INDICE_VISUAL.html"), html, "utf8");

const readme = `# Pacote completo de auditoria visual — Horizonte Vermelho

Abra \`ABRIR_INDICE_VISUAL.html\` no navegador. Ele permite filtrar e pesquisar ${records.length} imagens, artes e capturas.

## Organização

${summary.map((s) => `- **${s.cat}:** ${s.count} arquivos.`).join("\n")}

## Como registrar uma correção

Use o número mostrado no cartão, o nome do arquivo e uma descrição objetiva do problema. Exemplo: “0042 — cabelo atravessa o rosto; reposicionar a mecha sem alterar o uniforme”. Para uma tela, informe também se o defeito aparece no celular, na TV, no Controle ou na Estação.

O arquivo \`inventario_visual.csv\` contém caminho original, dimensões, hash e grupos de duplicatas. Corrigir a origem evita consertar apenas uma cópia exportada.
`;
writeFileSync(join(OUT, "LEIA-ME.md"), readme, "utf8");

console.log(JSON.stringify({ out: OUT, records: records.length, unique: groups.size, duplicateGroups: duplicateGroup, totalBytes }, null, 2));
