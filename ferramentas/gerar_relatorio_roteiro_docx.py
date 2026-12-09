#!/usr/bin/env python3
"""Gera o relatório/roteiro acadêmico final da oficina Horizonte Vermelho."""

from pathlib import Path

from docx import Document
from docx.enum.section import WD_SECTION
from docx.enum.table import WD_CELL_VERTICAL_ALIGNMENT, WD_TABLE_ALIGNMENT
from docx.enum.text import WD_ALIGN_PARAGRAPH
from docx.oxml import OxmlElement
from docx.oxml.ns import qn
from docx.shared import Cm, Pt, RGBColor


ROOT = Path(__file__).resolve().parents[2]
OUTPUT = ROOT / "01_DOCUMENTOS" / "05_relatorio_roteiro_final.docx"
MAP_IMAGE = ROOT / "07_TESTES_E_ENSAIOS" / "capturas_d05_mapa" / "01_visao_geral_4k_28_cadastrados.png"
PHI_IMAGE = ROOT / "07_TESTES_E_ENSAIOS" / "capturas_d05_mapa" / "08b_phi_aproximacao_transmissao.png"

NAVY = "132033"
RED = "B73C2F"
PALE = "E8EDF3"
GREEN = "174E36"


def set_cell_shading(cell, fill: str) -> None:
    tc_pr = cell._tc.get_or_add_tcPr()
    shd = tc_pr.find(qn("w:shd"))
    if shd is None:
        shd = OxmlElement("w:shd")
        tc_pr.append(shd)
    shd.set(qn("w:fill"), fill)


def set_cell_margins(cell, top=100, start=110, bottom=100, end=110) -> None:
    tc = cell._tc
    tc_pr = tc.get_or_add_tcPr()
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


def add_hyperlink(paragraph, text: str, url: str) -> None:
    part = paragraph.part
    rel_id = part.relate_to(url, "http://schemas.openxmlformats.org/officeDocument/2006/relationships/hyperlink", is_external=True)
    hyperlink = OxmlElement("w:hyperlink")
    hyperlink.set(qn("r:id"), rel_id)
    run = OxmlElement("w:r")
    run_pr = OxmlElement("w:rPr")
    color = OxmlElement("w:color")
    color.set(qn("w:val"), "1F4E79")
    underline = OxmlElement("w:u")
    underline.set(qn("w:val"), "single")
    run_pr.append(color)
    run_pr.append(underline)
    text_node = OxmlElement("w:t")
    text_node.text = text
    run.append(run_pr)
    run.append(text_node)
    hyperlink.append(run)
    paragraph._p.append(hyperlink)


def add_page_number(paragraph) -> None:
    paragraph.alignment = WD_ALIGN_PARAGRAPH.CENTER
    run = paragraph.add_run()
    begin = OxmlElement("w:fldChar")
    begin.set(qn("w:fldCharType"), "begin")
    instr = OxmlElement("w:instrText")
    instr.set(qn("xml:space"), "preserve")
    instr.text = " PAGE "
    end = OxmlElement("w:fldChar")
    end.set(qn("w:fldCharType"), "end")
    run._r.extend([begin, instr, end])


def add_bullet(doc: Document, text: str, level: int = 0) -> None:
    style = "List Bullet" if level == 0 else "List Bullet 2"
    paragraph = doc.add_paragraph(style=style)
    paragraph.add_run(text)


def add_numbered(doc: Document, text: str) -> None:
    paragraph = doc.add_paragraph(style="List Number")
    paragraph.add_run(text)


def add_table(doc: Document, headers: list[str], rows: list[list[str]], widths: list[float] | None = None):
    table = doc.add_table(rows=1, cols=len(headers))
    table.alignment = WD_TABLE_ALIGNMENT.CENTER
    table.style = "Table Grid"
    table.autofit = False
    for index, header in enumerate(headers):
        cell = table.rows[0].cells[index]
        cell.text = header
        set_cell_shading(cell, NAVY)
        cell.vertical_alignment = WD_CELL_VERTICAL_ALIGNMENT.CENTER
        for run in cell.paragraphs[0].runs:
            run.font.color.rgb = RGBColor(255, 255, 255)
            run.font.bold = True
            run.font.size = Pt(9.5)
        set_cell_margins(cell)
        if widths:
            cell.width = Cm(widths[index])
    for row_index, values in enumerate(rows):
        cells = table.add_row().cells
        for column_index, value in enumerate(values):
            cell = cells[column_index]
            cell.text = value
            cell.vertical_alignment = WD_CELL_VERTICAL_ALIGNMENT.TOP
            set_cell_margins(cell)
            if row_index % 2 == 1:
                set_cell_shading(cell, "F4F7FA")
            for paragraph in cell.paragraphs:
                for run in paragraph.runs:
                    run.font.size = Pt(9.2)
            if widths:
                cell.width = Cm(widths[column_index])
    table.rows[0]._tr.get_or_add_trPr().append(OxmlElement("w:tblHeader"))
    return table


def caption(doc: Document, text: str) -> None:
    p = doc.add_paragraph()
    p.alignment = WD_ALIGN_PARAGRAPH.CENTER
    r = p.add_run(text)
    r.italic = True
    r.font.size = Pt(9)
    r.font.color.rgb = RGBColor(83, 98, 119)


def build() -> None:
    doc = Document()
    section = doc.sections[0]
    section.page_width = Cm(21)
    section.page_height = Cm(29.7)
    section.top_margin = Cm(2.2)
    section.bottom_margin = Cm(2.0)
    section.left_margin = Cm(2.5)
    section.right_margin = Cm(2.2)

    normal = doc.styles["Normal"]
    normal.font.name = "Times New Roman"
    normal.font.size = Pt(11.5)
    normal.paragraph_format.line_spacing = 1.15
    normal.paragraph_format.space_after = Pt(6)

    for style_name, size, color in (("Title", 20, NAVY), ("Heading 1", 15, NAVY), ("Heading 2", 13, RED), ("Heading 3", 11.5, GREEN)):
        style = doc.styles[style_name]
        style.font.name = "Times New Roman"
        style.font.size = Pt(size)
        style.font.bold = True
        style.font.color.rgb = RGBColor.from_string(color)
        style.paragraph_format.keep_with_next = True
        style.paragraph_format.space_before = Pt(10)
        style.paragraph_format.space_after = Pt(5)

    header = section.header.paragraphs[0]
    header.text = "UNIVERSIDADE DE BRASÍLIA — ÁLGEBRA PARA O ENSINO 1"
    header.alignment = WD_ALIGN_PARAGRAPH.RIGHT
    for run in header.runs:
        run.font.name = "Times New Roman"
        run.font.size = Pt(8)
        run.font.color.rgb = RGBColor.from_string(NAVY)
    add_page_number(section.footer.paragraphs[0])

    # Capa
    p = doc.add_paragraph()
    p.alignment = WD_ALIGN_PARAGRAPH.CENTER
    p.add_run("UNIVERSIDADE DE BRASÍLIA\n").bold = True
    p.add_run("Instituto de Ciências Exatas\nDepartamento de Matemática\nÁlgebra para o Ensino 1")
    doc.add_paragraph()
    title = doc.add_paragraph(style="Title")
    title.alignment = WD_ALIGN_PARAGRAPH.CENTER
    title.add_run("HORIZONTE VERMELHO\n")
    subtitle = title.add_run("Oficina introdutória de sequências, progressão aritmética e progressão geométrica")
    subtitle.font.size = Pt(14)
    subtitle.font.color.rgb = RGBColor.from_string(RED)
    doc.add_paragraph()
    info = doc.add_paragraph()
    info.alignment = WD_ALIGN_PARAGRAPH.CENTER
    info.add_run("Grupo 9\n").bold = True
    info.add_run("José Nery\nLucas Oliveira\nIsis Rocha\n\n")
    info.add_run("Professor: Cleyton Hércules Gontijo\n2º semestre de 2026")
    doc.add_paragraph()
    p = doc.add_paragraph()
    p.alignment = WD_ALIGN_PARAGRAPH.CENTER
    p.add_run("Brasília\n2026")
    doc.add_page_break()

    doc.add_heading("Resumo da proposta", level=1)
    doc.add_paragraph(
        "Horizonte Vermelho é uma oficina de 1 hora e 45 minutos destinada curricularmente ao 1º ano do Ensino Médio. "
        "Os participantes assumem quatro setores de uma base em Marte e aplicam sequências, progressão aritmética e progressão geométrica para restaurar sistemas atingidos por uma onda precursora de uma tempestade solar. A narrativa distribui responsabilidades, torna os resultados interdependentes e introduz um dilema de cooperação quando o viajante Phi solicita abrigo."
    )
    doc.add_paragraph(
        "A proposta combina aula introdutória, investigação gamificada, tecnologia digital, storytelling, formalização posterior e recursos de acessibilidade. O aplicativo sincroniza a Estação da TV, o Controle do administrador e um terminal por setor. O banco possui 142 questões validadas, e cada missão operacional concede pelo menos 120 segundos para leitura, discussão e cálculo em papel."
    )
    if MAP_IMAGE.exists():
        p = doc.add_paragraph()
        p.alignment = WD_ALIGN_PARAGRAPH.CENTER
        p.add_run().add_picture(str(MAP_IMAGE), width=Cm(16.0))
        caption(doc, "Figura 1 — Mapa operacional da Base Horizonte na exibição da TV.")

    doc.add_heading("1. Caracterização da oficina", level=1)
    doc.add_heading("1.1 Objetivos a partir da BNCC", level=2)
    doc.add_paragraph(
        "A oficina mobiliza especialmente as competências específicas 1, 3 e 5 de Matemática e suas Tecnologias: interpretar situações em diferentes contextos, resolver problemas por meio de modelos e investigar conjecturas com observação de padrões e tecnologias digitais."
    )
    add_table(doc, ["Documento", "Código", "Relação com a oficina"], [
        ["BNCC", "EM13MAT507", "Associar PA a funções afins em domínio discreto, deduzir fórmulas e resolver problemas."],
        ["BNCC", "EM13MAT508", "Associar PG a funções exponenciais em domínio discreto, deduzir fórmulas e resolver problemas."],
        ["Currículo em Movimento do DF", "MAT19FG", "Reconhecer o padrão de uma PA e sua razão positiva ou negativa."],
        ["Currículo em Movimento do DF", "MAT20FG", "Associar PA a funções afins em domínio discreto."],
        ["Currículo em Movimento do DF", "MAT21FG", "Reconhecer o padrão de uma PG e a relação multiplicativa entre os termos."],
        ["Currículo em Movimento do DF", "MAT26FG", "Associar PG a funções exponenciais em domínio discreto."],
    ], [4.0, 3.1, 9.0])

    doc.add_heading("Objetivos de aprendizagem", level=3)
    for item in [
        "Descrever verbalmente a regra de formação de uma sequência.",
        "Distinguir PA, PG e sequências que não pertencem a essas classes.",
        "Identificar a razão aditiva de uma PA e a razão multiplicativa de uma PG.",
        "Prever termos por recorrência e reconhecer os termos gerais aₙ = a₁ + (n − 1)r e aₙ = a₁ · q⁽ⁿ⁻¹⁾.",
        "Relacionar PA ao crescimento linear discreto e PG ao crescimento exponencial discreto.",
        "Justificar uma estratégia, revisar uma hipótese e cooperar com outras equipes.",
        "Reconhecer que resultados matemáticos informam decisões, mas não eliminam suas dimensões éticas.",
    ]:
        add_bullet(doc, item)

    doc.add_heading("1.2 Problema a ser resolvido", level=2)
    doc.add_paragraph(
        "Uma onda precursora da tempestade solar chega antes do previsto, derruba a energia e impede a ativação do Escudo Helios. Os setores devem interpretar sequências e progressões para restaurar a base antes da chegada da frente principal. No meio da operação, Phi pede abrigo. A decisão abre uma ramificação de quarentena e transferência de tecnologia ou uma ramificação de impacto externo. Em ambos os casos, a base só sobrevive quando os quatro setores concluem o protocolo integrado."
    )

    doc.add_heading("1.3 Conteúdo da atividade", level=2)
    for item in [
        "Noção de sequência, termo, índice, regra de formação e recorrência.",
        "Progressão aritmética: diferença constante, razão, termo próximo e termo geral.",
        "Progressão geométrica: quociente constante, razão, termo próximo e termo geral.",
        "Comparação entre crescimento aditivo e multiplicativo em domínio discreto.",
        "Leitura de tabelas e interpretação do resultado em contexto.",
        "Soma dos termos de PA e PG não integra esta oficina introdutória.",
    ]:
        add_bullet(doc, item)

    doc.add_heading("1.4 Público-alvo", level=2)
    doc.add_paragraph(
        "Estudantes do 1º ano do Ensino Médio. Na apresentação acadêmica, estudantes da graduação em Matemática atuarão como público simulado. A aplicação admite até quatro setores, com um a sete participantes cadastrados por setor."
    )

    doc.add_heading("1.5 Pré-requisitos", level=2)
    doc.add_paragraph(
        "A oficina não pressupõe conhecimento prévio de PA e PG. Operações com números inteiros, leitura de expressões e comparação entre termos são suficientes. Conhecimentos de função afim e exponencial ajudam na formalização, mas a aula introdutória fornece as ferramentas necessárias para iniciar."
    )

    doc.add_heading("1.6 Materiais", level=2)
    add_table(doc, ["Categoria", "Materiais"], [
        ["Exibição", "Mac, carregador, adaptador, cabo HDMI, TV ou projetor e saída de áudio."],
        ["Interação", "Um celular para o administrador e um celular por setor, com internet ou dados móveis."],
        ["Raciocínio", "Folhas de rascunho, lápis, borracha e calculadora somente quando o mediador autorizar."],
        ["Contingência", "Fichas impressas dos setores, cartões conceituais, gabarito e checklist operacional."],
        ["Aplicativo", "Firebase Hosting, Authentication anônima e Realtime Database no plano gratuito."],
    ], [4.0, 12.1])

    doc.add_page_break()
    doc.add_heading("2. Etapas da oficina", level=1)
    add_table(doc, ["Etapa exigida", "Tempo", "Execução"], [
        ["Aquecimento", "18 min", "Aula introdutória sobre sequência, PA e PG, seguida de diagnóstico coletivo sem penalidade."],
        ["Aproximação com a tarefa", "12 min", "Apresentação da oficina, regras, escolha dos Líderes, leitura dos QR Codes e credenciamento."],
        ["Problema investigativo", "45 min", "Abertura de 90 s, missões setoriais, contato com Phi, votação, estabilização e protocolo integrado."],
        ["Formalização de conceitos", "15 min", "Retomada das estratégias usadas e sistematização das fórmulas e relações funcionais."],
        ["Apreciação", "10 min", "Relatório final, discussão das escolhas, experiência de cooperação e avaliação oral."],
        ["Projeções", "5 min", "Aplicações em finanças, população, tecnologia e resposta de saída."],
        ["Total", "105 min", "Duração planejada de 1 hora e 45 minutos."],
    ], [4.0, 2.0, 10.1])

    doc.add_heading("2.1 Aquecimento: aula introdutória", level=2)
    doc.add_paragraph("A aula ocorre antes da apresentação da dinâmica e antes do credenciamento.")
    for item in [
        "0–3 min: discutir 1, 1, 2, 3, 5, 8 e mostrar que nem toda sequência é PA ou PG.",
        "3–7 min: definir sequência com 2, 5, 8, 11 e discutir a necessidade de justificar a regra.",
        "7–12 min: calcular diferenças em 20, 25, 30, 35 e construir aₙ = a₁ + (n − 1)r.",
        "12–16 min: calcular quocientes em 3, 6, 12, 24 e construir aₙ = a₁ · q⁽ⁿ⁻¹⁾.",
        "16–18 min: corrigir coletivamente três itens de diagnóstico, sem cronômetro individual ou penalidade.",
    ]:
        add_numbered(doc, item)

    doc.add_heading("2.2 Aproximação com a tarefa", level=2)
    doc.add_paragraph(
        "Os apresentadores explicam que cada setor responde por um sistema da base. A pessoa que escaneia o QR Code torna-se Líder, cadastra a equipe e atua como porta-voz. Cada missão indica um tripulante responsável, mas o setor pode discutir a estratégia. Os participantes calculam no papel antes de responder. A Pausa Pedagógica suspende toda a simulação quando uma dúvida coletiva exige mediação."
    )

    doc.add_heading("2.3 Problema investigativo", level=2)
    add_table(doc, ["Momento", "Ação dos participantes", "Conceito mobilizado"], [
        ["Abertura", "Acompanhar a primeira frente da tempestade e assumir os postos.", "Leitura de situação e organização."],
        ["Diagnóstico", "Resolver quatro missões por setor com carga igual entre as equipes.", "Sequência, classificação, razão e previsão."],
        ["Contato", "Comunicação restaura radar e traduz a mensagem de Phi.", "PA, PG e interpretação de dados."],
        ["Votação", "Cada setor avalia uma informação exclusiva e registra seu voto.", "Argumentação e decisão com informação distribuída."],
        ["Quarentena", "Biohabitat controla a contaminação acidental se Phi entrar.", "Previsão e termo geral."],
        ["Tecnologia", "Energia integra a tecnologia cedida por Phi após a contenção.", "PG e crescimento multiplicativo."],
        ["Integração", "Os quatro setores enviam resultados para carregar o escudo.", "Comparação de modelos e cooperação."],
    ], [3.0, 7.5, 5.6])
    if PHI_IMAGE.exists():
        p = doc.add_paragraph()
        p.alignment = WD_ALIGN_PARAGRAPH.CENTER
        p.add_run().add_picture(str(PHI_IMAGE), width=Cm(16.0))
        caption(doc, "Figura 2 — Contato inesperado com Phi durante o problema investigativo.")

    doc.add_heading("2.4 Formalização", level=2)
    for item in [
        "Comparar os termos consecutivos antes de classificar uma sequência.",
        "Definir PA pela diferença constante e PG pelo quociente constante.",
        "Construir os termos gerais e explicar o papel de cada símbolo.",
        "Relacionar PA a uma função afim de domínio discreto e PG a uma função exponencial de domínio discreto.",
        "Discutir por que poucos termos podem admitir mais de uma regra coerente.",
    ]:
        add_bullet(doc, item)

    doc.add_heading("2.5 Apreciação e projeções", level=2)
    doc.add_paragraph(
        "O relatório final apresenta precisão, missões concluídas, integridade final e prêmios humorísticos por setor, sem expor individualmente quem errou. Os participantes comentam a estratégia que mudaram, a contribuição de outro setor e o efeito do dilema de Phi. No encerramento, o grupo projeta PA e PG para juros, crescimento populacional, produção e tecnologia e responde: ‘Como reconhecer PA, PG ou outra sequência sem usar apenas as siglas?’"
    )

    doc.add_heading("3. Elementos obrigatórios do planejamento", level=1)
    add_table(doc, ["Elemento", "Como aparece"], [
        ["Atividade gamificada", "Recursos globais, cronômetros, consequências, pistas, ramificações e desfechos."],
        ["Atividade com tecnologias", "TV 4K, Estação no Mac, Controle móvel, terminais por QR Code e sincronização Firebase."],
        ["História da Matemática ou storytelling", "Missão marciana, tempestade solar, dilema de Phi e sequência de Fibonacci no aquecimento."],
        ["Atividade inclusiva", "Legendas, alto contraste, movimento reduzido, ícones com texto, pausa, tempo ajustável, leitura mediada e versão impressa."],
    ], [5.0, 11.1])

    doc.add_heading("4. Avaliação da aprendizagem", level=1)
    doc.add_paragraph("A avaliação é formativa e combina evidências do sistema com observação dos mediadores.")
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
        add_bullet(doc, item)
    doc.add_paragraph(
        "O primeiro erro retira 3 pontos de integridade e 15 segundos e libera a primeira pista. O segundo retira mais 5 pontos e 30 segundos e libera a segunda pista. O mediador pode anular uma penalidade causada por digitação, aceitar uma estratégia equivalente ou transformar a solução em demonstração guiada."
    )

    doc.add_heading("5. Acessibilidade e contingência", level=1)
    add_table(doc, ["Necessidade ou risco", "Resposta prevista"], [
        ["Baixa visão ou daltonismo", "Alto contraste, texto associado às cores, padrões, símbolos e possibilidade de ampliação."],
        ["Deficiência auditiva", "Legendas e transcrição integral dos alarmes e da fala de Phi."],
        ["Sensibilidade a movimento", "Modo de movimento reduzido e modo econômico com estados discretos."],
        ["Dificuldade de leitura", "Enunciados curtos, leitura pelo mediador, pistas graduais e papéis variados."],
        ["Necessidade de mais tempo", "Pausa Pedagógica Global e acréscimo de tempo pelo administrador."],
        ["Falha de internet", "Pausa, tentativa de reconexão por até 2 minutos e migração integral para fichas impressas."],
        ["Falha da TV ou do Controle", "Continuidade pelo Mac, narração dos mediadores e pareamento de outro celular."],
    ], [5.0, 11.1])

    doc.add_heading("6. Papéis dos apresentadores", level=1)
    add_table(doc, ["Integrante", "Responsabilidade principal"], [
        ["José Nery", "Administrador técnico: Estação, Controle, tempo, eventos, relatório e contingência."],
        ["Lucas Oliveira", "Mediador de Suporte à Vida e Energia: dúvidas, acessibilidade e fichas impressas."],
        ["Isis Rocha", "Mediadora de Biohabitat e Comunicação/Navegação: dúvidas, votação e Protocolo Hipátia."],
    ], [4.0, 12.1])

    doc.add_heading("7. Referências visuais declaradas", level=1)
    doc.add_paragraph(
        "Resident Evil 3: Nemesis, Silent Hill 1, Silent Hill 3 e Fatal Frame orientam enquadramentos fixos e oblíquos. The Escapists e Among Us orientam legibilidade espacial e funções por setores. Dead Space e Alien: O Oitavo Passageiro orientam isolamento, maquinaria e tensão do contato. Fallout: New Vegas orienta somente o princípio de terminal portátil diegético do Pip-Boy. O projeto não reutiliza interfaces, personagens, mapas, sons ou assets dessas obras."
    )

    doc.add_heading("8. Referências", level=1)
    refs = [
        ("BRASIL. Ministério da Educação. Base Nacional Comum Curricular: Ensino Médio. Brasília, 2018.", "https://www.gov.br/mec/pt-br/cne/bncc_ensino_medio.pdf"),
        ("DISTRITO FEDERAL. Secretaria de Estado de Educação. Currículo em Movimento do Novo Ensino Médio. Brasília, 2020.", "https://www.educacao.df.gov.br/wp-conteudo/uploads/2019/08/Curriculo-em-Movimento-do-Novo-Ensino-Medio-V4.pdf"),
        ("GONTIJO, Cleyton Hércules. Estímulo do pensamento crítico e criativo em matemática: uma proposta de oficinas. Revista de Educação Pública, v. 32, p. 300–324, 2023.", "https://periodicoscientificos.ufmt.br/ojs/index.php/educacaopublica"),
    ]
    for label, url in refs:
        paragraph = doc.add_paragraph()
        add_hyperlink(paragraph, label, url)
    doc.add_paragraph(
        "COSTA, Ildenice Lima; GONTIJO, Cleyton Hércules. Oficinas de criatividade: o desafio de inovar no ensino-aprendizagem da Matemática. Revista de Ensino de Ciências e Matemática, v. 12, n. 6, p. 1–21, 2021."
    )
    doc.add_paragraph(
        "FONSECA, Mateus Gianni; GONTIJO, Cleyton Hércules. Estímulo à criatividade, à motivação e ao desempenho em matemática de estudantes do ensino médio a partir de aulas baseadas em técnicas de criatividade. Acta Scientiae, v. 24, n. 2, p. 1–36, 2022."
    )
    doc.add_paragraph(
        "GONTIJO, Cleyton Hércules; FONSECA, Mateus Gianni. O lugar do pensamento crítico e criativo na formação de professores que ensinam matemática. Revista Brasileira de Ensino de Ciências e Matemática, v. 3, n. 3, p. 732–747, 2020."
    )

    OUTPUT.parent.mkdir(parents=True, exist_ok=True)
    doc.save(OUTPUT)
    print(OUTPUT)


if __name__ == "__main__":
    build()
