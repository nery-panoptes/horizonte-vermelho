#!/usr/bin/env python3
"""Gera o pacote imprimível oficial da oficina Horizonte Vermelho."""

from __future__ import annotations

from pathlib import Path
from textwrap import wrap

from reportlab.lib import colors
from reportlab.lib.enums import TA_CENTER, TA_LEFT
from reportlab.lib.pagesizes import A4
from reportlab.lib.styles import ParagraphStyle
from reportlab.lib.units import mm
from reportlab.pdfbase import pdfmetrics
from reportlab.pdfbase.ttfonts import TTFont
from reportlab.pdfgen import canvas
from reportlab.platypus import Paragraph


ROOT = Path(__file__).resolve().parents[2]
OUT = ROOT / "05_MATERIAIS_IMPRESSOS"
FONT_DIR = Path("/System/Library/Fonts/Supplemental")

pdfmetrics.registerFont(TTFont("HV", str(FONT_DIR / "Verdana.ttf")))
pdfmetrics.registerFont(TTFont("HV-Bold", str(FONT_DIR / "Verdana Bold.ttf")))

INK = colors.HexColor("#07111D")
PANEL = colors.HexColor("#102232")
PAPER = colors.HexColor("#F4F1E8")
MUTED = colors.HexColor("#8FA6B5")
WHITE = colors.white
RED = colors.HexColor("#D84B32")

SECTORS = [
    {
        "id": "O2",
        "name": "SUPORTE À VIDA",
        "color": colors.HexColor("#4DD7E5"),
        "crew": "vida-02",
        "role": "Atmosfera, pressão, água e filtragem",
        "motto": "Respirar é uma responsabilidade coletiva.",
        "event": "Estabilizar filtros e suporte respiratório.",
    },
    {
        "id": "E",
        "name": "ENERGIA",
        "color": colors.HexColor("#FFB52E"),
        "crew": "energia-01",
        "role": "Rede elétrica, núcleo e escudo",
        "motto": "Cada watt precisa chegar ao lugar certo.",
        "event": "Integrar a tecnologia cedida por Phi.",
    },
    {
        "id": "B",
        "name": "BIOHABITAT",
        "color": colors.HexColor("#54D97B"),
        "crew": "bio-05",
        "role": "Cultivo, quarentena e ecossistema",
        "motto": "Preservar a vida exige reconhecer riscos.",
        "event": "Conter a contaminação biológica acidental.",
    },
    {
        "id": "CN",
        "name": "COMUNICAÇÃO E NAVEGAÇÃO",
        "color": colors.HexColor("#9B7BFF"),
        "crew": "com-04",
        "role": "Radar, enlace, tradução e trajetória",
        "motto": "Um sinal só ajuda quando pode ser interpretado.",
        "event": "Detectar, decodificar e traduzir o sinal de Phi.",
    },
]


def pstyle(size=10, leading=None, color=INK, bold=False, align=TA_LEFT):
    return ParagraphStyle(
        "hv",
        fontName="HV-Bold" if bold else "HV",
        fontSize=size,
        leading=leading or size * 1.25,
        textColor=color,
        alignment=align,
        spaceAfter=0,
    )


def paragraph(c, text, x, y_top, width, height, *, size=10, leading=None,
              color=INK, bold=False, align=TA_LEFT):
    p = Paragraph(text, pstyle(size, leading, color, bold, align))
    _, h = p.wrap(width, height)
    p.drawOn(c, x, y_top - h)
    return h


def footer(c, page_no):
    c.setFont("HV", 6.5)
    c.setFillColor(MUTED)
    c.drawString(15 * mm, 8 * mm, "HORIZONTE VERMELHO • GRUPO 9")
    c.drawRightString(A4[0] - 15 * mm, 8 * mm, f"PÁGINA {page_no:02d}")


def header(c, kicker, title, accent=RED):
    w, h = A4
    c.setFillColor(INK)
    c.rect(0, h - 35 * mm, w, 35 * mm, stroke=0, fill=1)
    c.setFillColor(accent)
    c.rect(0, h - 2.2 * mm, w, 2.2 * mm, stroke=0, fill=1)
    c.setFont("HV-Bold", 8)
    c.setFillColor(accent)
    c.drawString(15 * mm, h - 12 * mm, kicker.upper())
    c.setFont("HV-Bold", 20)
    c.setFillColor(WHITE)
    c.drawString(15 * mm, h - 26 * mm, title)


def cut_marks(c, x, y, w, h):
    c.saveState()
    c.setStrokeColor(colors.HexColor("#8A8A8A"))
    c.setLineWidth(0.35)
    c.setDash(2, 2)
    c.rect(x, y, w, h, stroke=1, fill=0)
    c.restoreState()


def make_badges():
    path = OUT / "crachas" / "crachas_lideres_impressao.pdf"
    path.parent.mkdir(parents=True, exist_ok=True)
    c = canvas.Canvas(str(path), pagesize=A4)
    w, h = A4
    margin = 12 * mm
    gap = 6 * mm
    card_w = (w - 2 * margin - gap) / 2
    card_h = (h - 2 * margin - gap) / 2

    for i, sector in enumerate(SECTORS):
        col, row = i % 2, 1 - i // 2
        x = margin + col * (card_w + gap)
        y = margin + row * (card_h + gap)
        cut_marks(c, x, y, card_w, card_h)
        c.setFillColor(INK)
        c.roundRect(x + 2 * mm, y + 2 * mm, card_w - 4 * mm,
                    card_h - 4 * mm, 4 * mm, stroke=0, fill=1)
        c.setFillColor(sector["color"])
        c.rect(x + 2 * mm, y + card_h - 22 * mm, card_w - 4 * mm,
               20 * mm, stroke=0, fill=1)
        c.setFont("HV-Bold", 10)
        c.setFillColor(INK)
        c.drawString(x + 8 * mm, y + card_h - 10 * mm, "BASE HORIZONTE • LÍDER")
        c.setFont("HV-Bold", 12)
        c.drawString(x + 8 * mm, y + card_h - 17 * mm, sector["name"])

        portrait = ROOT / "05_MATERIAIS_IMPRESSOS" / "crachas" / "retratos_png" / f"{sector['crew']}.png"
        if portrait.exists():
            c.drawImage(str(portrait), x + 11 * mm, y + 51 * mm,
                        width=49 * mm, height=62 * mm, preserveAspectRatio=True,
                        anchor="c", mask="auto")
        c.setStrokeColor(sector["color"])
        c.setLineWidth(1.2)
        c.roundRect(x + 8 * mm, y + 48 * mm, 55 * mm, 67 * mm,
                    2 * mm, stroke=1, fill=0)
        c.setFont("HV-Bold", 25)
        c.setFillColor(sector["color"])
        c.drawCentredString(x + card_w - 18 * mm, y + 94 * mm, sector["id"])

        c.setFillColor(WHITE)
        c.setFont("HV-Bold", 11)
        c.drawString(x + 8 * mm, y + 39 * mm, "NOME DO LÍDER")
        c.setStrokeColor(sector["color"])
        c.line(x + 8 * mm, y + 30 * mm, x + card_w - 8 * mm, y + 30 * mm)
        paragraph(c, sector["role"], x + 8 * mm, y + 25 * mm,
                  card_w - 16 * mm, 12 * mm, size=8, color=MUTED)
        paragraph(c, "Porta-voz do setor • Terminal único • Até 7 integrantes",
                  x + 8 * mm, y + 13 * mm, card_w - 16 * mm, 9 * mm,
                  size=6.6, color=WHITE, bold=True)
    c.showPage()

    # Verso comum: protocolo do líder.
    header(c, "Protocolo de liderança", "Orientações para os quatro líderes")
    items = [
        "Escaneie apenas o QR Code do setor indicado pelo mediador.",
        "Cadastre de 1 a 7 integrantes. O primeiro cadastro identifica o Líder.",
        "Mantenha somente um celular conectado ao terminal do setor.",
        "Leia a missão em voz alta e organize a discussão antes do envio.",
        "Quando um integrante for nomeado, ele conduz o raciocínio na folha.",
        "Se houver dúvida, fale com o administrador em nome da equipe.",
        "Não atualize a página, não troque de QR e não abandone a sessão.",
        "Em Pausa Pedagógica, pare os envios e acompanhe a mediação.",
    ]
    y = h - 50 * mm
    for n, item in enumerate(items, 1):
        c.setFillColor(PANEL)
        c.roundRect(15 * mm, y - 15 * mm, w - 30 * mm, 13 * mm, 2 * mm, stroke=0, fill=1)
        c.setFillColor(colors.HexColor("#4DD7E5"))
        c.setFont("HV-Bold", 12)
        c.drawCentredString(23 * mm, y - 10.2 * mm, f"{n:02d}")
        paragraph(c, item, 32 * mm, y - 4.4 * mm, w - 52 * mm, 10 * mm,
                  size=8.5, color=WHITE)
        y -= 20 * mm
    footer(c, 2)
    c.save()
    return path


def make_envelopes():
    path = OUT / "envelopes" / "etiquetas_envelopes_setores.pdf"
    path.parent.mkdir(parents=True, exist_ok=True)
    c = canvas.Canvas(str(path), pagesize=A4)
    w, h = A4
    margin = 13 * mm
    gap = 7 * mm
    label_w = w - 2 * margin
    label_h = (h - 2 * margin - 3 * gap) / 4
    for i, sector in enumerate(SECTORS):
        y = h - margin - (i + 1) * label_h - i * gap
        cut_marks(c, margin, y, label_w, label_h)
        c.setFillColor(INK)
        c.roundRect(margin + 2 * mm, y + 2 * mm, label_w - 4 * mm,
                    label_h - 4 * mm, 3 * mm, stroke=0, fill=1)
        c.setFillColor(sector["color"])
        c.rect(margin + 2 * mm, y + 2 * mm, 5 * mm, label_h - 4 * mm, stroke=0, fill=1)
        c.setFont("HV-Bold", 21)
        c.drawString(margin + 13 * mm, y + label_h - 18 * mm, sector["id"])
        c.setFont("HV-Bold", 14)
        c.setFillColor(WHITE)
        c.drawString(margin + 32 * mm, y + label_h - 15 * mm, sector["name"])
        c.setFont("HV", 8.5)
        c.setFillColor(MUTED)
        c.drawString(margin + 32 * mm, y + label_h - 23 * mm, sector["role"])
        c.setFont("HV-Bold", 9)
        c.setFillColor(sector["color"])
        c.drawString(margin + 13 * mm, y + 19 * mm, "KIT DE CONTINGÊNCIA • MISSÕES RESERVA")
        c.setFont("HV-Bold", 7)
        c.setFillColor(WHITE)
        c.drawString(margin + 13 * mm, y + 10 * mm,
                     "ABRIR SOMENTE COM AUTORIZAÇÃO DO MEDIADOR")
        c.setStrokeColor(sector["color"])
        c.setLineWidth(0.7)
        c.line(w - 65 * mm, y + 10 * mm, w - 20 * mm, y + 10 * mm)
        c.setFont("HV", 6.5)
        c.setFillColor(MUTED)
        c.drawRightString(w - 20 * mm, y + 13 * mm, "CÓDIGO / RODADA")
    c.save()
    return path


def sheet_lines(c, x, y, width, count, spacing=9 * mm):
    c.setStrokeColor(colors.HexColor("#A9B4BC"))
    c.setLineWidth(0.4)
    for i in range(count):
        yy = y - i * spacing
        c.line(x, yy, x + width, yy)


def make_contingency():
    path = OUT / "apoio" / "fichas_contingencia_setores.pdf"
    path.parent.mkdir(parents=True, exist_ok=True)
    c = canvas.Canvas(str(path), pagesize=A4)
    w, h = A4

    header(c, "Plano B sem internet", "Folhas de missão e mediação")
    paragraph(c,
              "Use estas fichas somente se um terminal ficar indisponível. O mediador lê a missão do banco, "
              "registra o código e valida a resposta. A dinâmica, a discussão em equipe e as consequências "
              "pedagógicas permanecem as mesmas.",
              15 * mm, h - 48 * mm, w - 30 * mm, 36 * mm, size=10, leading=15)
    rules = [
        "Uma folha por missão; um responsável principal por vez.",
        "A equipe pode discutir, mas o responsável registra o raciocínio.",
        "O tempo mínimo recomendado por missão é 120 segundos.",
        "Primeiro erro: alerta e nova tentativa. Segundo erro: mediação obrigatória.",
        "A Pausa Pedagógica interrompe também as missões em papel.",
        "O mediador replica no painel administrativo o efeito validado.",
    ]
    y = h - 88 * mm
    for n, rule in enumerate(rules, 1):
        c.setFillColor(PANEL)
        c.roundRect(15 * mm, y - 14 * mm, w - 30 * mm, 12 * mm, 2 * mm, stroke=0, fill=1)
        c.setFillColor(colors.HexColor("#FFB52E"))
        c.setFont("HV-Bold", 10)
        c.drawString(20 * mm, y - 10 * mm, f"{n:02d}")
        paragraph(c, rule, 32 * mm, y - 4.2 * mm, w - 52 * mm, 9 * mm,
                  size=8, color=WHITE)
        y -= 19 * mm
    paragraph(c, "CONTROLE DO KIT", 15 * mm, 62 * mm, 50 * mm, 8 * mm,
              size=9, bold=True, color=RED)
    paragraph(c, "Sessão: ____________________    Mediador: ____________________    Data: ____/____/______",
              15 * mm, 51 * mm, w - 30 * mm, 10 * mm, size=8.5)
    paragraph(c, "Folhas utilizadas: ______    Motivo: _________________________________________________",
              15 * mm, 39 * mm, w - 30 * mm, 10 * mm, size=8.5)
    footer(c, 1)
    c.showPage()

    for page_no, sector in enumerate(SECTORS, 2):
        header(c, "Missão de contingência", sector["name"], sector["color"])
        c.setFont("HV-Bold", 26)
        c.setFillColor(sector["color"])
        c.drawRightString(w - 15 * mm, h - 22 * mm, sector["id"])
        y = h - 45 * mm
        labels = [
            ("SESSÃO", 54 * mm), ("CÓDIGO DA MISSÃO", 54 * mm), ("RODADA", 46 * mm)
        ]
        x = 15 * mm
        for label, width in labels:
            c.setFont("HV-Bold", 6.5)
            c.setFillColor(MUTED)
            c.drawString(x, y, label)
            c.setStrokeColor(INK)
            c.line(x, y - 8 * mm, x + width, y - 8 * mm)
            x += width + 7 * mm
        y -= 20 * mm
        paragraph(c, "RESPONSÁVEL PRINCIPAL", 15 * mm, y, 70 * mm, 8 * mm,
                  size=7, bold=True, color=MUTED)
        c.line(15 * mm, y - 10 * mm, 100 * mm, y - 10 * mm)
        paragraph(c, "INTEGRANTES CONSULTADOS", 108 * mm, y, 85 * mm, 8 * mm,
                  size=7, bold=True, color=MUTED)
        c.line(108 * mm, y - 10 * mm, w - 15 * mm, y - 10 * mm)
        y -= 24 * mm
        c.setFillColor(PANEL)
        c.roundRect(15 * mm, y - 35 * mm, w - 30 * mm, 34 * mm, 2 * mm, stroke=0, fill=1)
        paragraph(c, "DADOS RECEBIDOS / ENUNCIADO", 20 * mm, y - 5 * mm,
                  w - 40 * mm, 8 * mm, size=8, bold=True, color=sector["color"])
        sheet_lines(c, 20 * mm, y - 16 * mm, w - 40 * mm, 2, 10 * mm)
        y -= 46 * mm
        paragraph(c, "PADRÃO, REGRA OU RAZÃO IDENTIFICADA", 15 * mm, y,
                  w - 30 * mm, 8 * mm, size=8, bold=True, color=sector["color"])
        sheet_lines(c, 15 * mm, y - 12 * mm, w - 30 * mm, 2, 10 * mm)
        y -= 40 * mm
        paragraph(c, "CÁLCULOS E JUSTIFICATIVA", 15 * mm, y,
                  w - 30 * mm, 8 * mm, size=8, bold=True, color=sector["color"])
        sheet_lines(c, 15 * mm, y - 12 * mm, w - 30 * mm, 4, 9 * mm)
        y -= 55 * mm
        paragraph(c, "RESPOSTA FINAL", 15 * mm, y, w - 30 * mm, 8 * mm,
                  size=8, bold=True, color=sector["color"])
        sheet_lines(c, 15 * mm, y - 12 * mm, w - 30 * mm, 1, 10 * mm)
        y -= 25 * mm
        c.setFillColor(colors.HexColor("#E7EBEE"))
        c.roundRect(15 * mm, y - 23 * mm, w - 30 * mm, 22 * mm, 2 * mm, stroke=0, fill=1)
        paragraph(c, "USO DO MEDIADOR", 20 * mm, y - 5 * mm, 40 * mm, 8 * mm,
                  size=7.5, bold=True, color=INK)
        paragraph(c,
                  "□ Correta na 1ª tentativa    □ Após alerta    □ Após mediação    □ Validação oral",
                  20 * mm, y - 14 * mm, w - 40 * mm, 8 * mm, size=7.2)
        footer(c, page_no)
        c.showPage()

    header(c, "Registro do mediador", "Controle das missões em papel", RED)
    c.setFillColor(PAPER)
    c.rect(0, 0, w, h - 35 * mm, stroke=0, fill=1)
    cols = [15, 37, 72, 104, 132, 160, 195]
    y_top = h - 50 * mm
    c.setFillColor(INK)
    c.rect(15 * mm, y_top - 10 * mm, w - 30 * mm, 10 * mm, stroke=0, fill=1)
    headers = ["SETOR", "CÓDIGO", "RESPONSÁVEL", "TENT.", "RESULTADO", "EFEITO"]
    for i, label in enumerate(headers):
        c.setFont("HV-Bold", 6)
        c.setFillColor(WHITE)
        c.drawString(cols[i] * mm + 1.5 * mm, y_top - 6.5 * mm, label)
    y = y_top - 10 * mm
    for _ in range(18):
        y -= 11 * mm
        c.setStrokeColor(colors.HexColor("#A8B0B6"))
        c.rect(15 * mm, y, w - 30 * mm, 11 * mm, stroke=1, fill=0)
        for xx in cols[1:-1]:
            c.line(xx * mm, y, xx * mm, y + 11 * mm)
    footer(c, 6)
    c.save()
    return path


def make_formula_cards():
    path = OUT / "apoio" / "cartao_formulas.pdf"
    path.parent.mkdir(parents=True, exist_ok=True)
    c = canvas.Canvas(str(path), pagesize=A4)
    w, h = A4
    margin = 12 * mm
    gap = 6 * mm
    card_w = (w - 2 * margin - gap) / 2
    card_h = (h - 2 * margin - gap) / 2
    for i, sector in enumerate(SECTORS):
        col, row = i % 2, 1 - i // 2
        x = margin + col * (card_w + gap)
        y = margin + row * (card_h + gap)
        cut_marks(c, x, y, card_w, card_h)
        c.setFillColor(PAPER)
        c.roundRect(x + 2 * mm, y + 2 * mm, card_w - 4 * mm,
                    card_h - 4 * mm, 3 * mm, stroke=0, fill=1)
        c.setFillColor(INK)
        c.rect(x + 2 * mm, y + card_h - 24 * mm, card_w - 4 * mm,
               22 * mm, stroke=0, fill=1)
        c.setFillColor(sector["color"])
        c.rect(x + 2 * mm, y + card_h - 4 * mm, card_w - 4 * mm,
               2 * mm, stroke=0, fill=1)
        c.setFont("HV-Bold", 7)
        c.setFillColor(sector["color"])
        c.drawString(x + 8 * mm, y + card_h - 11 * mm, sector["name"])
        c.setFont("HV-Bold", 13)
        c.setFillColor(WHITE)
        c.drawString(x + 8 * mm, y + card_h - 19 * mm, "CARTÃO DE APOIO")
        yy = y + card_h - 34 * mm
        blocks = [
            ("1. INVESTIGUE", "Compare termos consecutivos. Teste diferença e quociente. Confirme a regra em todos os termos."),
            ("2. PA", "Diferença constante: r = a<sub>n</sub> − a<sub>n−1</sub><br/><b>Termo geral:</b> a<sub>n</sub> = a<sub>1</sub> + (n − 1)r"),
            ("3. PG", "Quociente constante: q = a<sub>n</sub> ÷ a<sub>n−1</sub><br/><b>Termo geral:</b> a<sub>n</sub> = a<sub>1</sub> · q<super>n−1</super>"),
            ("4. OUTRAS SEQUÊNCIAS", "Se diferença e quociente variam, descreva a regularidade observada e declare a regra usada."),
        ]
        for title, body in blocks:
            c.setFillColor(WHITE)
            c.roundRect(x + 7 * mm, yy - 21 * mm, card_w - 14 * mm,
                        19 * mm, 2 * mm, stroke=0, fill=1)
            paragraph(c, title, x + 11 * mm, yy - 5 * mm, card_w - 22 * mm,
                      6 * mm, size=6.8, bold=True, color=sector["color"])
            paragraph(c, body, x + 11 * mm, yy - 11 * mm, card_w - 22 * mm,
                      11 * mm, size=6.5, leading=8.3, color=INK)
            yy -= 23 * mm
        paragraph(c, "Pista, não resposta: explique o raciocínio antes de enviar.",
                  x + 8 * mm, y + 11 * mm, card_w - 16 * mm, 8 * mm,
                  size=6.5, bold=True, color=INK, align=TA_CENTER)
    c.save()
    return path


def main():
    outputs = [make_badges(), make_envelopes(), make_contingency(), make_formula_cards()]
    for output in outputs:
        print(output)


if __name__ == "__main__":
    main()
