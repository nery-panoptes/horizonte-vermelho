#!/usr/bin/env python3
"""Gera o relatório final da oficina a partir do modelo acadêmico enviado."""

from __future__ import annotations

import json
import zipfile
from io import BytesIO
from pathlib import Path

from docx import Document
from docx.enum.section import WD_SECTION
from docx.enum.table import WD_CELL_VERTICAL_ALIGNMENT, WD_TABLE_ALIGNMENT
from docx.enum.text import (
    WD_ALIGN_PARAGRAPH,
    WD_BREAK,
    WD_LINE_SPACING,
    WD_TAB_ALIGNMENT,
    WD_TAB_LEADER,
)
from docx.oxml import OxmlElement
from docx.oxml.ns import qn
from docx.shared import Cm, Pt, RGBColor


ROOT = Path(__file__).resolve().parents[2]
TEMPLATE = Path("/Users/inovacao/Downloads/Relatório V2.docx")
OUTPUT = ROOT / "01_DOCUMENTOS" / "05_relatorio_roteiro_final.docx"
TOC_MAP_FILE = ROOT / "02_CODIGO_JOGO" / "tmp" / "relatorio_v2" / "toc_pages.json"
MAP_IMAGE = ROOT / "07_TESTES_E_ENSAIOS" / "capturas_d05_mapa" / "01_visao_geral_4k_28_cadastrados.png"
PHI_IMAGE = ROOT / "07_TESTES_E_ENSAIOS" / "capturas_d05_mapa" / "08b_phi_aproximacao_transmissao.png"

DEFAULT_TOC_PAGES = {
    "1 INTRODUÇÃO": 3,
    "2 CARACTERIZAÇÃO DA OFICINA": 4,
    "2.1 Objetivos a partir da BNCC": 4,
    "2.2 Problema a ser resolvido": 6,
    "2.3 Conteúdo da atividade": 6,
    "2.4 Público-alvo": 7,
    "2.5 Pré-requisitos": 7,
    "2.6 Materiais": 7,
    "3 ETAPAS DA OFICINA": 8,
    "3.1 Aquecimento: aula introdutória": 9,
    "3.2 Aproximação com a tarefa": 9,
    "3.3 Problema investigativo": 10,
    "3.4 Formalização": 11,
    "3.5 Apreciação e projeções": 11,
    "4 ELEMENTOS OBRIGATÓRIOS DO PLANEJAMENTO": 12,
    "5 AVALIAÇÃO DA APRENDIZAGEM": 12,
    "6 ACESSIBILIDADE E CONTINGÊNCIA": 13,
    "7 PAPÉIS DOS APRESENTADORES": 14,
    "8 REFERÊNCIAS VISUAIS DECLARADAS": 14,
    "REFERÊNCIAS": 15,
}


def set_font(element, name="Times New Roman", size=12, bold=None, italic=None):
    element.font.name = name
    element.font.size = Pt(size)
    element.font.color.rgb = RGBColor(0, 0, 0)
    if bold is not None:
        element.font.bold = bold
    if italic is not None:
        element.font.italic = italic
    rpr = element._element.get_or_add_rPr()
    rfonts = rpr.rFonts
    if rfonts is None:
        rfonts = OxmlElement("w:rFonts")
        rpr.insert(0, rfonts)
    for attr in ("ascii", "hAnsi", "eastAsia", "cs"):
        rfonts.set(qn(f"w:{attr}"), name)


def set_style_font(style, name="Times New Roman", size=12, bold=None):
    style.font.name = name
    style.font.size = Pt(size)
    if bold is not None:
        style.font.bold = bold
    rpr = style.element.get_or_add_rPr()
    rfonts = rpr.rFonts
    if rfonts is None:
        rfonts = OxmlElement("w:rFonts")
        rpr.insert(0, rfonts)
    for attr in ("ascii", "hAnsi", "eastAsia", "cs"):
        rfonts.set(qn(f"w:{attr}"), name)


def clear_document_body(doc: Document) -> None:
    body = doc._element.body
    for child in list(body):
        if child.tag != qn("w:sectPr"):
            body.remove(child)


def clear_container(container) -> None:
    for paragraph in list(container.paragraphs):
        paragraph._element.getparent().remove(paragraph._element)
    if not container.paragraphs:
        container.add_paragraph()


def set_page_number_start(section, start: int) -> None:
    sect_pr = section._sectPr
    pg_num = sect_pr.find(qn("w:pgNumType"))
    if pg_num is None:
        pg_num = OxmlElement("w:pgNumType")
        sect_pr.append(pg_num)
    pg_num.set(qn("w:start"), str(start))


def add_page_field(paragraph) -> None:
    paragraph.alignment = WD_ALIGN_PARAGRAPH.RIGHT
    run = paragraph.add_run()
    set_font(run, size=10)
    begin = OxmlElement("w:fldChar")
    begin.set(qn("w:fldCharType"), "begin")
    instr = OxmlElement("w:instrText")
    instr.set(qn("xml:space"), "preserve")
    instr.text = " PAGE "
    separate = OxmlElement("w:fldChar")
    separate.set(qn("w:fldCharType"), "separate")
    text = OxmlElement("w:t")
    text.text = "3"
    end = OxmlElement("w:fldChar")
    end.set(qn("w:fldCharType"), "end")
    run._r.extend([begin, instr, separate, text, end])


def configure_section(section, *, page_number=False, start=None) -> None:
    section.page_width = Cm(21)
    section.page_height = Cm(29.7)
    section.top_margin = Cm(3)
    section.bottom_margin = Cm(2)
    section.left_margin = Cm(3)
    section.right_margin = Cm(2)
    section.header_distance = Cm(1.25)
    section.footer_distance = Cm(1.25)
    section.header.is_linked_to_previous = False
    section.footer.is_linked_to_previous = False
    clear_container(section.header)
    clear_container(section.footer)
    if page_number:
        p = section.header.paragraphs[0]
        add_page_field(p)
        if start is not None:
            set_page_number_start(section, start)


def paragraph(doc, text="", *, align=WD_ALIGN_PARAGRAPH.JUSTIFY, first=True,
              size=12, bold=False, italic=False, line=1.5, after=0,
              left=0, right=0, keep=False):
    p = doc.add_paragraph()
    p.alignment = align
    pf = p.paragraph_format
    pf.line_spacing = line
    pf.space_after = Pt(after)
    pf.left_indent = Cm(left)
    pf.right_indent = Cm(right)
    if first:
        pf.first_line_indent = Cm(1.25)
    pf.keep_with_next = keep
    r = p.add_run(text)
    set_font(r, size=size, bold=bold, italic=italic)
    return p


def centered(doc, text, *, size=12, bold=False, after=0, line=1.0):
    return paragraph(doc, text, align=WD_ALIGN_PARAGRAPH.CENTER, first=False,
                     size=size, bold=bold, after=after, line=line)


def spacer(doc, points: float) -> None:
    p = doc.add_paragraph()
    p.paragraph_format.space_after = Pt(points)
    p.paragraph_format.line_spacing = 1


def heading(doc, text: str, level: int = 1):
    p = doc.add_paragraph(style=f"Heading {level}")
    p.paragraph_format.keep_with_next = True
    p.paragraph_format.widow_control = True
    r = p.add_run(text)
    set_font(r, size=12, bold=True)
    return p


def bullet(doc, text: str):
    p = paragraph(doc, text, first=False, left=1.25, line=1.5)
    p.style = doc.styles["List Bullet"]
    p.paragraph_format.left_indent = Cm(1.25)
    p.paragraph_format.first_line_indent = Cm(-0.5)
    return p


def numbered(doc, text: str):
    p = paragraph(doc, text, first=False, left=1.25, line=1.5)
    p.style = doc.styles["List Number"]
    p.paragraph_format.left_indent = Cm(1.25)
    p.paragraph_format.first_line_indent = Cm(-0.5)
    return p


def set_cell_margins(cell, top=90, start=90, bottom=90, end=90):
    tc_pr = cell._tc.get_or_add_tcPr()
    tc_mar = tc_pr.first_child_found_in("w:tcMar")
    if tc_mar is None:
        tc_mar = OxmlElement("w:tcMar")
        tc_pr.append(tc_mar)
    for margin, value in (("top", top), ("start", start), ("bottom", bottom), ("end", end)):
        node = tc_mar.find(qn(f"w:{margin}"))
        if node is None:
            node = OxmlElement(f"w:{margin}")
            tc_mar.append(node)
        node.set(qn("w:w"), str(value))
        node.set(qn("w:type"), "dxa")


def add_table(doc, headers, rows, widths):
    table = doc.add_table(rows=1, cols=len(headers))
    table.style = "Table Grid"
    table.alignment = WD_TABLE_ALIGNMENT.CENTER
    table.autofit = False
    for i, label in enumerate(headers):
        cell = table.rows[0].cells[i]
        cell.width = Cm(widths[i])
        cell.vertical_alignment = WD_CELL_VERTICAL_ALIGNMENT.CENTER
        set_cell_margins(cell)
        p = cell.paragraphs[0]
        p.alignment = WD_ALIGN_PARAGRAPH.CENTER
        p.paragraph_format.line_spacing = 1.0
        r = p.add_run(label)
        set_font(r, size=10, bold=True)
    header_pr = table.rows[0]._tr.get_or_add_trPr()
    tbl_header = OxmlElement("w:tblHeader")
    tbl_header.set(qn("w:val"), "true")
    header_pr.append(tbl_header)
    header_no_split = OxmlElement("w:cantSplit")
    header_pr.append(header_no_split)
    for values in rows:
        row = table.add_row()
        row_pr = row._tr.get_or_add_trPr()
        row_pr.append(OxmlElement("w:cantSplit"))
        cells = row.cells
        for i, value in enumerate(values):
            cell = cells[i]
            cell.width = Cm(widths[i])
            cell.vertical_alignment = WD_CELL_VERTICAL_ALIGNMENT.TOP
            set_cell_margins(cell)
            p = cell.paragraphs[0]
            p.alignment = WD_ALIGN_PARAGRAPH.LEFT
            p.paragraph_format.line_spacing = 1.0
            p.paragraph_format.space_after = Pt(0)
            r = p.add_run(value)
            set_font(r, size=10)
    paragraph(doc, "", first=False, size=6, line=1.0)
    return table


def add_figure(doc, image: Path, caption_text: str, source_text: str, width=15.5):
    if not image.exists():
        return
    p = doc.add_paragraph()
    p.alignment = WD_ALIGN_PARAGRAPH.CENTER
    p.paragraph_format.keep_with_next = True
    p.add_run().add_picture(str(image), width=Cm(width))
    cap = centered(doc, caption_text, size=10, after=0, line=1.0)
    cap.paragraph_format.keep_with_next = True
    centered(doc, source_text, size=10, after=6, line=1.0)


def add_toc_entry(doc, text: str, page: int, level: int):
    style = "toc 1" if level == 1 else "toc 2"
    p = doc.add_paragraph(style=style)
    pf = p.paragraph_format
    pf.line_spacing = 1.5
    pf.space_after = Pt(0)
    pf.left_indent = Cm(0.75 if level == 2 else 0)
    pf.tab_stops.add_tab_stop(Cm(15.8), WD_TAB_ALIGNMENT.RIGHT, WD_TAB_LEADER.DOTS)
    r = p.add_run(f"{text}\t{page}")
    set_font(r, size=12)


def load_toc_pages():
    if TOC_MAP_FILE.exists():
        return {**DEFAULT_TOC_PAGES, **json.loads(TOC_MAP_FILE.read_text(encoding="utf-8"))}
    return DEFAULT_TOC_PAGES


def add_cover(doc, logo_bytes: bytes):
    p = doc.add_paragraph()
    p.alignment = WD_ALIGN_PARAGRAPH.CENTER
    p.paragraph_format.space_after = Pt(8)
    p.add_run().add_picture(BytesIO(logo_bytes), width=Cm(9.2))
    centered(doc, "UNIVERSIDADE DE BRASÍLIA", bold=True, after=2)
    centered(doc, "INSTITUTO DE CIÊNCIAS EXATAS", bold=True, after=2)
    centered(doc, "DEPARTAMENTO DE MATEMÁTICA", bold=True)
    spacer(doc, 55)
    centered(doc, "JOSÉ NERY", after=6)
    centered(doc, "LUCAS OLIVEIRA", after=6)
    centered(doc, "ISIS ROCHA")
    spacer(doc, 64)
    centered(doc, "HORIZONTE VERMELHO:", size=14, bold=True, after=4)
    centered(doc, "oficina introdutória de sequências, progressão aritmética e progressão geométrica", size=14)
    spacer(doc, 155)
    centered(doc, "BRASÍLIA", after=4)
    centered(doc, "2026")


def add_title_page(doc):
    centered(doc, "JOSÉ NERY", after=5)
    centered(doc, "LUCAS OLIVEIRA", after=5)
    centered(doc, "ISIS ROCHA")
    spacer(doc, 65)
    centered(doc, "HORIZONTE VERMELHO:", size=14, bold=True, after=4)
    centered(doc, "oficina introdutória de sequências, progressão aritmética e progressão geométrica", size=14)
    spacer(doc, 45)
    paragraph(
        doc,
        "Relatório de oficina apresentado à disciplina Álgebra para o Ensino 1, da Universidade de Brasília, como requisito parcial de avaliação. Grupo 9. Tema:\u00a0Sequências e progressões.",
        first=False, size=11, line=1.0, left=8.0, after=8,
    )
    paragraph(doc, "Professor: Cleyton Hércules Gontijo", first=False, size=11,
              line=1.0, left=8.0)
    spacer(doc, 170)
    centered(doc, "BRASÍLIA", after=4)
    centered(doc, "2026")


def add_summary(doc):
    pages = load_toc_pages()
    centered(doc, "SUMÁRIO", bold=True, after=12)
    entries = [
        ("1 INTRODUÇÃO", 1),
        ("2 CARACTERIZAÇÃO DA OFICINA", 1),
        ("2.1 Objetivos a partir da BNCC", 2),
        ("2.2 Problema a ser resolvido", 2),
        ("2.3 Conteúdo da atividade", 2),
        ("2.4 Público-alvo", 2),
        ("2.5 Pré-requisitos", 2),
        ("2.6 Materiais", 2),
        ("3 ETAPAS DA OFICINA", 1),
        ("3.1 Aquecimento: aula introdutória", 2),
        ("3.2 Aproximação com a tarefa", 2),
        ("3.3 Problema investigativo", 2),
        ("3.4 Formalização", 2),
        ("3.5 Apreciação e projeções", 2),
        ("4 ELEMENTOS OBRIGATÓRIOS DO PLANEJAMENTO", 1),
        ("5 AVALIAÇÃO DA APRENDIZAGEM", 1),
        ("6 ACESSIBILIDADE E CONTINGÊNCIA", 1),
        ("7 PAPÉIS DOS APRESENTADORES", 1),
        ("8 REFERÊNCIAS VISUAIS DECLARADAS", 1),
        ("REFERÊNCIAS", 1),
    ]
    for text, level in entries:
        add_toc_entry(doc, text, pages[text], level)


def configure_styles(doc):
    normal = doc.styles["Normal"]
    set_style_font(normal, size=12)
    normal.paragraph_format.alignment = WD_ALIGN_PARAGRAPH.JUSTIFY
    normal.paragraph_format.line_spacing_rule = WD_LINE_SPACING.ONE_POINT_FIVE
    normal.paragraph_format.first_line_indent = Cm(1.25)
    normal.paragraph_format.space_before = Pt(0)
    normal.paragraph_format.space_after = Pt(0)
    for name in ("Heading 1", "Heading 2", "Heading 3"):
        st = doc.styles[name]
        set_style_font(st, size=12, bold=True)
        st.paragraph_format.alignment = WD_ALIGN_PARAGRAPH.LEFT
        st.paragraph_format.first_line_indent = Cm(0)
        st.paragraph_format.space_before = Pt(12 if name == "Heading 1" else 6)
        st.paragraph_format.space_after = Pt(6)
        st.paragraph_format.keep_with_next = True
    for name in ("toc 1", "toc 2"):
        if name in doc.styles:
            set_style_font(doc.styles[name], size=12)
    for name in ("List Bullet", "List Number"):
        set_style_font(doc.styles[name], size=12)


def add_body(doc):
    heading(doc, "1 INTRODUÇÃO", 1)
    paragraph(doc,
              "Este relatório apresenta a oficina Horizonte Vermelho, elaborada pelo Grupo 9 para introduzir sequências, progressão aritmética e progressão geométrica a estudantes do 1º ano do Ensino Médio. Em 1 hora e 45 minutos, os participantes assumem quatro setores de uma base em Marte e empregam padrões, razões e termos gerais para restaurar sistemas atingidos por uma onda precursora de uma tempestade solar.")
    paragraph(doc,
              "A proposta articula aula introdutória, investigação gamificada, tecnologia digital, storytelling, formalização posterior e recursos de acessibilidade. A narrativa distribui responsabilidades entre as equipes, torna os resultados interdependentes e introduz um dilema de cooperação quando o viajante Phi solicita abrigo. O aplicativo sincroniza a Estação exibida na TV, o Controle do administrador e um terminal por setor.")
    paragraph(doc,
              "O banco possui 142 questões validadas. Cada missão operacional concede pelo menos 120 segundos para leitura, discussão e cálculo em papel. A organização da oficina segue a Base Nacional Comum Curricular e o Currículo em Movimento do Distrito Federal, sem incluir soma dos termos de PA e PG, pois a experiência foi concebida como introdução ao conteúdo.")

    heading(doc, "2 CARACTERIZAÇÃO DA OFICINA", 1)
    heading(doc, "2.1 Objetivos a partir da BNCC", 2)
    paragraph(doc,
              "A oficina mobiliza especialmente as competências específicas 1, 3 e 5 de Matemática e suas Tecnologias: interpretar situações em diferentes contextos, resolver problemas por meio de modelos e investigar conjecturas com observação de padrões e tecnologias digitais.")
    add_table(doc, ["Documento", "Código", "Relação com a oficina"], [
        ["BNCC", "EM13MAT507", "Associar PA a funções afins em domínio discreto, deduzir fórmulas e resolver problemas."],
        ["BNCC", "EM13MAT508", "Associar PG a funções exponenciais em domínio discreto, deduzir fórmulas e resolver problemas."],
        ["Currículo em Movimento do DF", "MAT19FG", "Reconhecer o padrão de uma PA e sua razão positiva ou negativa."],
        ["Currículo em Movimento do DF", "MAT20FG", "Associar PA a funções afins em domínio discreto."],
        ["Currículo em Movimento do DF", "MAT21FG", "Reconhecer o padrão de uma PG e a relação multiplicativa entre os termos."],
        ["Currículo em Movimento do DF", "MAT26FG", "Associar PG a funções exponenciais em domínio discreto."],
    ], [3.8, 3.0, 9.2])
    heading(doc, "Objetivos de aprendizagem", 3)
    for item in [
        "Descrever verbalmente a regra de formação de uma sequência.",
        "Distinguir PA, PG e sequências que não pertencem a essas classes.",
        "Identificar a razão aditiva de uma PA e a razão multiplicativa de uma PG.",
        "Prever termos por recorrência e reconhecer os termos gerais aₙ = a₁ + (n − 1)r e aₙ = a₁ · q⁽ⁿ⁻¹⁾.",
        "Relacionar PA ao crescimento linear discreto e PG ao crescimento exponencial discreto.",
        "Justificar uma estratégia, revisar uma hipótese e cooperar com outras equipes.",
        "Reconhecer que resultados matemáticos informam decisões, mas não eliminam suas dimensões éticas.",
    ]:
        bullet(doc, item)

    heading(doc, "2.2 Problema a ser resolvido", 2)
    paragraph(doc,
              "Uma onda precursora da tempestade solar chega antes do previsto, derruba a energia e impede a ativação do Escudo Helios. Os setores devem interpretar sequências e progressões para restaurar a base antes da chegada da frente principal. No meio da operação, Phi pede abrigo. A decisão abre uma ramificação de quarentena e transferência de tecnologia ou uma ramificação de impacto externo. Em ambos os casos, a base só sobrevive quando os quatro setores concluem o protocolo integrado.")
    add_figure(doc, MAP_IMAGE, "Figura 1 – Mapa operacional da Base Horizonte na exibição da TV.",
               "Fonte: elaboração do Grupo 9 (2026).")

    heading(doc, "2.3 Conteúdo da atividade", 2)
    for item in [
        "Noção de sequência, termo, índice, regra de formação e recorrência.",
        "Progressão aritmética: diferença constante, razão, termo próximo e termo geral.",
        "Progressão geométrica: quociente constante, razão, termo próximo e termo geral.",
        "Comparação entre crescimento aditivo e multiplicativo em domínio discreto.",
        "Leitura de tabelas e interpretação do resultado em contexto.",
        "Soma dos termos de PA e PG não integra esta oficina introdutória.",
    ]:
        bullet(doc, item)

    heading(doc, "2.4 Público-alvo", 2)
    paragraph(doc,
              "A oficina destina-se curricularmente a estudantes do 1º ano do Ensino Médio. Na apresentação acadêmica, estudantes da graduação em Matemática atuarão como público simulado. A aplicação admite até quatro setores, com um a sete participantes cadastrados por setor.")

    heading(doc, "2.5 Pré-requisitos", 2)
    paragraph(doc,
              "A oficina não pressupõe conhecimento prévio de PA e PG. Operações com números inteiros, leitura de expressões e comparação entre termos são suficientes. Conhecimentos de função afim e exponencial ajudam na formalização, mas a aula introdutória fornece as ferramentas necessárias para iniciar.")

    heading(doc, "2.6 Materiais", 2)
    add_table(doc, ["Categoria", "Materiais"], [
        ["Exibição", "Mac, carregador, adaptador, cabo HDMI, TV ou projetor e saída de áudio."],
        ["Interação", "Um celular para o administrador e um celular por setor, com internet ou dados móveis."],
        ["Raciocínio", "Folhas de rascunho, lápis, borracha e calculadora somente quando o mediador autorizar."],
        ["Contingência", "Fichas impressas dos setores, cartões conceituais, gabarito e checklist operacional."],
        ["Aplicativo", "Firebase Hosting, Authentication anônima e Realtime Database no plano gratuito."],
    ], [4.0, 12.0])

    heading(doc, "3 ETAPAS DA OFICINA", 1)
    add_table(doc, ["Etapa exigida", "Tempo", "Execução"], [
        ["Aquecimento", "18 min", "Aula introdutória sobre sequência, PA e PG, seguida de diagnóstico coletivo sem penalidade."],
        ["Aproximação com a tarefa", "12 min", "Apresentação da oficina, regras, escolha dos Líderes, leitura dos QR Codes e credenciamento."],
        ["Problema investigativo", "45 min", "Abertura de 90 s, missões setoriais, contato com Phi, votação, estabilização e protocolo integrado."],
        ["Formalização de conceitos", "15 min", "Retomada das estratégias usadas e sistematização das fórmulas e relações funcionais."],
        ["Apreciação", "10 min", "Relatório final, discussão das escolhas, experiência de cooperação e avaliação oral."],
        ["Projeções", "5 min", "Aplicações em finanças, população, tecnologia e resposta de saída."],
        ["Total", "105 min", "Duração planejada de 1 hora e 45 minutos."],
    ], [4.0, 2.2, 9.8])

    heading(doc, "3.1 Aquecimento: aula introdutória", 2)
    paragraph(doc, "A aula ocorre antes da apresentação da dinâmica e antes do credenciamento.")
    for item in [
        "0–3 min: discutir 1, 1, 2, 3, 5, 8 e mostrar que nem toda sequência é PA ou PG.",
        "3–7 min: definir sequência com 2, 5, 8, 11 e discutir a necessidade de justificar a regra.",
        "7–12 min: calcular diferenças em 20, 25, 30, 35 e construir aₙ = a₁ + (n − 1)r.",
        "12–16 min: calcular quocientes em 3, 6, 12, 24 e construir aₙ = a₁ · q⁽ⁿ⁻¹⁾.",
        "16–18 min: corrigir coletivamente três itens de diagnóstico, sem cronômetro individual ou penalidade.",
    ]:
        numbered(doc, item)

    heading(doc, "3.2 Aproximação com a tarefa", 2)
    paragraph(doc,
              "Os apresentadores explicam que cada setor responde por um sistema da base. A pessoa que escaneia o QR Code torna-se Líder, cadastra a equipe e atua como porta-voz. Cada missão indica um tripulante responsável, mas o setor pode discutir a estratégia. Os participantes calculam no papel antes de responder. A Pausa Pedagógica suspende toda a simulação quando uma dúvida coletiva exige mediação.")

    heading(doc, "3.3 Problema investigativo", 2)
    add_table(doc, ["Momento", "Ação dos participantes", "Conceito mobilizado"], [
        ["Abertura", "Acompanhar a primeira frente da tempestade e assumir os postos.", "Leitura de situação e organização."],
        ["Diagnóstico", "Resolver quatro missões por setor com carga igual entre as equipes.", "Sequência, classificação, razão e previsão."],
        ["Contato", "Comunicação restaura radar e traduz a mensagem de Phi.", "PA, PG e interpretação de dados."],
        ["Votação", "Cada setor avalia uma informação exclusiva e registra seu voto.", "Argumentação e decisão com informação distribuída."],
        ["Quarentena", "Biohabitat controla a contaminação acidental se Phi entrar.", "Previsão e termo geral."],
        ["Tecnologia", "Energia integra a tecnologia cedida por Phi após a contenção.", "PG e crescimento multiplicativo."],
        ["Integração", "Os quatro setores enviam resultados para carregar o escudo.", "Comparação de modelos e cooperação."],
    ], [2.8, 7.7, 5.5])
    add_figure(doc, PHI_IMAGE, "Figura 2 – Contato inesperado com Phi durante o problema investigativo.",
               "Fonte: elaboração do Grupo 9 (2026).")

    heading(doc, "3.4 Formalização", 2)
    for item in [
        "Comparar os termos consecutivos antes de classificar uma sequência.",
        "Definir PA pela diferença constante e PG pelo quociente constante.",
        "Construir os termos gerais e explicar o papel de cada símbolo.",
        "Relacionar PA a uma função afim de domínio discreto e PG a uma função exponencial de domínio discreto.",
        "Discutir por que poucos termos podem admitir mais de uma regra coerente.",
    ]:
        bullet(doc, item)

    heading(doc, "3.5 Apreciação e projeções", 2)
    paragraph(doc,
              "O relatório final apresenta precisão, missões concluídas, integridade final e prêmios humorísticos por setor, sem expor individualmente quem errou. Os participantes comentam a estratégia que mudaram, a contribuição de outro setor e o efeito do dilema de Phi. No encerramento, o grupo projeta PA e PG para juros, crescimento populacional, produção e tecnologia e responde: ‘Como reconhecer PA, PG ou outra sequência sem usar apenas as siglas?’")

    heading(doc, "4 ELEMENTOS OBRIGATÓRIOS DO PLANEJAMENTO", 1)
    add_table(doc, ["Elemento", "Como aparece"], [
        ["Atividade gamificada", "Recursos globais, cronômetros, consequências, pistas, ramificações e desfechos."],
        ["Atividade com tecnologias", "TV 4K, Estação no Mac, Controle móvel, terminais por QR Code e sincronização Firebase."],
        ["História da Matemática ou storytelling", "Missão marciana, tempestade solar, dilema de Phi e sequência de Fibonacci no aquecimento."],
        ["Atividade inclusiva", "Legendas, alto contraste, movimento reduzido, ícones com texto, pausa, tempo ajustável, leitura mediada e versão impressa."],
    ], [5.0, 11.0])

    heading(doc, "5 AVALIAÇÃO DA APRENDIZAGEM", 1)
    paragraph(doc, "A avaliação é formativa e combina evidências do sistema com observação dos mediadores.")
    for item in [
        "Diagnóstico inicial sem penalidade.",
        "Classificação correta de PA, PG ou outra sequência.",
        "Identificação da razão e previsão de termos.",
        "Reconhecimento ou construção do termo geral.",
        "Justificativa oral durante a formalização.",
        "Revisão da estratégia após pistas ou erro.",
        "Qualidade da cooperação na missão integrada.",
        "Resposta de saída no encerramento.",
    ]:
        bullet(doc, item)
    paragraph(doc,
              "O primeiro erro retira 3 pontos de integridade e 15 segundos e libera a primeira pista. O segundo retira mais 5 pontos e 30 segundos e libera a segunda pista. O mediador pode anular uma penalidade causada por digitação, aceitar uma estratégia equivalente ou transformar a solução em demonstração guiada.")

    heading(doc, "6 ACESSIBILIDADE E CONTINGÊNCIA", 1)
    add_table(doc, ["Necessidade ou risco", "Resposta prevista"], [
        ["Baixa visão ou daltonismo", "Alto contraste, texto associado às cores, padrões, símbolos e possibilidade de ampliação."],
        ["Deficiência auditiva", "Legendas e transcrição integral dos alarmes e da fala de Phi."],
        ["Sensibilidade a movimento", "Modo de movimento reduzido e modo econômico com estados discretos."],
        ["Dificuldade de leitura", "Enunciados curtos, leitura pelo mediador, pistas graduais e papéis variados."],
        ["Necessidade de mais tempo", "Pausa Pedagógica Global e acréscimo de tempo pelo administrador."],
        ["Falha de internet", "Pausa, tentativa de reconexão por até 2 minutos e migração integral para fichas impressas."],
        ["Falha da TV ou do Controle", "Continuidade pelo Mac, narração dos mediadores e pareamento de outro celular."],
    ], [5.2, 10.8])

    heading(doc, "7 PAPÉIS DOS APRESENTADORES", 1)
    add_table(doc, ["Integrante", "Responsabilidade principal"], [
        ["José Nery", "Administrador técnico: Estação, Controle, tempo, eventos, relatório e contingência."],
        ["Lucas Oliveira", "Mediador de Suporte à Vida e Energia: dúvidas, acessibilidade e fichas impressas."],
        ["Isis Rocha", "Mediadora de Biohabitat e Comunicação/Navegação: dúvidas, votação e Protocolo Hipátia."],
    ], [4.0, 12.0])

    heading(doc, "8 REFERÊNCIAS VISUAIS DECLARADAS", 1)
    paragraph(doc,
              "Resident Evil 3: Nemesis, Silent Hill 1, Silent Hill 3 e Fatal Frame orientam enquadramentos fixos e oblíquos. The Escapists e Among Us orientam legibilidade espacial e funções por setores. Dead Space e Alien: O Oitavo Passageiro orientam isolamento, maquinaria e tensão do contato. Fallout: New Vegas orienta somente o princípio de terminal portátil diegético do Pip-Boy. O projeto não reutiliza interfaces, personagens, mapas, sons ou recursos dessas obras.")

    heading(doc, "REFERÊNCIAS", 1)
    references = [
        "BRASIL. Ministério da Educação. Base Nacional Comum Curricular: Ensino Médio. Brasília, DF: MEC, 2018. Disponível em: https://www.gov.br/mec/pt-br/cne/bncc_ensino_medio.pdf. Acesso em: 7 dez. 2026.",
        "COSTA, Ildenice Lima; GONTIJO, Cleyton Hércules. Oficinas de criatividade: o desafio de inovar no ensino-aprendizagem da Matemática. Revista de Ensino de Ciências e Matemática, v. 12, n. 6, p. 1–21, 2021.",
        "DISTRITO FEDERAL. Secretaria de Estado de Educação. Currículo em Movimento do Novo Ensino Médio. Brasília, DF: SEEDF, 2020. Disponível em: https://www.educacao.df.gov.br/wp-conteudo/uploads/2019/08/Curriculo-em-Movimento-do-Novo-Ensino-Medio-V4.pdf. Acesso em: 7 dez. 2026.",
        "FONSECA, Mateus Gianni; GONTIJO, Cleyton Hércules. Estímulo à criatividade, à motivação e ao desempenho em matemática de estudantes do ensino médio a partir de aulas baseadas em técnicas de criatividade. Acta Scientiae, v. 24, n. 2, p. 1–36, 2022.",
        "GONTIJO, Cleyton Hércules. Estímulo do pensamento crítico e criativo em matemática: uma proposta de oficinas. Revista de Educação Pública, v. 32, p. 300–324, 2023.",
        "GONTIJO, Cleyton Hércules; FONSECA, Mateus Gianni. O lugar do pensamento crítico e criativo na formação de professores que ensinam matemática. Revista Brasileira de Ensino de Ciências e Matemática, v. 3, n. 3, p. 732–747, 2020.",
    ]
    for item in references:
        paragraph(doc, item, first=False, align=WD_ALIGN_PARAGRAPH.LEFT,
                  size=12, line=1.0, after=12)


def build():
    if not TEMPLATE.exists():
        raise FileNotFoundError(TEMPLATE)
    with zipfile.ZipFile(TEMPLATE) as archive:
        logo_bytes = archive.read("word/media/image1.png")

    doc = Document(TEMPLATE)
    clear_document_body(doc)
    configure_styles(doc)

    cover_section = doc.sections[0]
    configure_section(cover_section)
    add_cover(doc, logo_bytes)

    title_section = doc.add_section(WD_SECTION.NEW_PAGE)
    configure_section(title_section)
    add_title_page(doc)

    summary_section = doc.add_section(WD_SECTION.NEW_PAGE)
    configure_section(summary_section)
    add_summary(doc)

    body_section = doc.add_section(WD_SECTION.NEW_PAGE)
    configure_section(body_section, page_number=True, start=3)
    add_body(doc)

    core = doc.core_properties
    core.title = "Horizonte Vermelho: oficina introdutória de sequências, PA e PG"
    core.subject = "Relatório de oficina – Grupo 9"
    core.author = "José Nery; Lucas Oliveira; Isis Rocha"
    core.keywords = "sequências; progressão aritmética; progressão geométrica; oficina; matemática"

    OUTPUT.parent.mkdir(parents=True, exist_ok=True)
    doc.save(OUTPUT)
    print(OUTPUT)


if __name__ == "__main__":
    build()
