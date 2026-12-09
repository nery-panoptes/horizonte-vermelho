#!/usr/bin/env python3
"""Gera o gabarito completo e paginado a partir do banco oficial do jogo."""

from __future__ import annotations

import argparse
import html
import json
import math
import re
from collections import Counter
from pathlib import Path

from reportlab.lib import colors
from reportlab.lib.enums import TA_CENTER, TA_LEFT
from reportlab.lib.pagesizes import A4
from reportlab.lib.styles import ParagraphStyle, getSampleStyleSheet
from reportlab.lib.units import mm
from reportlab.pdfbase import pdfmetrics
from reportlab.pdfbase.ttfonts import TTFont
from reportlab.platypus import (
    BaseDocTemplate,
    Frame,
    KeepTogether,
    NextPageTemplate,
    PageBreak,
    PageTemplate,
    Paragraph,
    Spacer,
    Table,
    TableStyle,
)


INK = colors.HexColor("#132033")
MUTED = colors.HexColor("#536277")
PAPER = colors.HexColor("#F4F7FA")
WHITE = colors.white
ACCENT = colors.HexColor("#B73C2F")
ACCENT_DARK = colors.HexColor("#7A241F")
LINE = colors.HexColor("#CBD5E1")
SECTOR_COLORS = {
    "all": colors.HexColor("#334155"),
    "life_support": colors.HexColor("#087E8B"),
    "energy": colors.HexColor("#B46A00"),
    "biohabitat": colors.HexColor("#277A4D"),
    "communications": colors.HexColor("#6941A5"),
}

PHASE_LABELS = {
    "warmup": "Treinamento matemático pré-missão",
    "diagnostic": "Investigação diagnóstica",
    "branch_welcome": "Estabilização - Phi acolhido",
    "branch_deny": "Estabilização - Phi recusado",
    "hipatia": "Protocolo Hipátia",
    "integrated": "Integração e síntese",
}

SECTOR_LABELS = {
    "all": "Todos os setores",
    "life_support": "Suporte à Vida",
    "energy": "Energia",
    "biohabitat": "Biohabitat",
    "communications": "Comunicação e Navegação",
}

TYPE_LABELS = {
    "number": "Resposta numérica",
    "choice": "Múltipla escolha",
    "text": "Resposta textual",
    "mediator": "Avaliação pelo mediador",
}

PHASE_ORDER = ["warmup", "diagnostic", "branch_welcome", "branch_deny", "hipatia", "integrated"]
SECTOR_ORDER = ["all", "life_support", "energy", "biohabitat", "communications"]


def clean_text(value: object) -> str:
    text = str(value)
    for dash in ("\u2010", "\u2011", "\u2012", "\u2013", "\u2014", "\u2212"):
        text = text.replace(dash, "-")
    return text


SUBSCRIPTS = {"\u2099": "n", "\u2080": "0", "\u2081": "1", "\u2082": "2", "\u2083": "3"}


def xml(value: object) -> str:
    text = html.escape(clean_text(value), quote=False).replace("\n", "<br/>")
    # Arial não tem os índices Unicode (aₙ, a₁); o PDF usa índice tipográfico.
    for glyph, digit in SUBSCRIPTS.items():
        text = text.replace(glyph, f"<sub>{digit}</sub>")
    # O banco preserva a sintaxe linear 2^(n-1), mas o material impresso deve
    # mostrar expoentes matemáticos reais, nunca o caractere de programação ^.
    text = re.sub(r"\^\(([^()]*)\)", r"<super>\1</super>", text)
    text = re.sub(r"\^([A-Za-z0-9+\-]+)", r"<super>\1</super>", text)
    return text


def pretty_number(value: int | float) -> str:
    if isinstance(value, bool):
        return str(value)
    if isinstance(value, int) or math.isclose(value, round(value), abs_tol=1e-10):
        return str(round(value))
    return f"{value:.8f}".rstrip("0").rstrip(".").replace(".", ",")


def answer_text(question: dict) -> str:
    answer = question["answer"]
    if "value" in answer:
        value = answer["value"]
        rendered = pretty_number(value) if isinstance(value, (int, float)) else clean_text(value)
        tolerance = answer.get("tolerance")
        # Tolerâncias abaixo de 1e-6 só absorvem ruído binário do cálculo com frações;
        # não mudam a resposta esperada e não aparecem no gabarito impresso.
        if tolerance not in (None, 0) and tolerance >= 1e-6:
            rendered += f" (tolerância: {pretty_number(tolerance)})"
        return rendered
    return clean_text(answer["criteria"])


def effects_text(question: dict) -> str:
    effects = question.get("effects") or {}
    success = effects.get("success") or {}
    failures = effects.get("failures") or []
    parts: list[str] = []
    if success:
        parts.append(f"acerto: integridade {success.get('sectorIntegrity', 0):+d}")
    for failure in failures:
        attempt = failure.get("attempt", "?")
        integrity = failure.get("sectorIntegrity", 0)
        seconds = failure.get("globalTimeSeconds", 0)
        hint = failure.get("unlockHint")
        detail = f"erro {attempt}: integridade {integrity:+d}, tempo {seconds:+d} s"
        if hint:
            detail += f", libera pista {hint}"
        if failure.get("requireMediator"):
            detail += ", chama mediador"
        parts.append(detail)
    return "; ".join(parts) or "Sem efeito automático registrado."


def register_fonts() -> None:
    root = Path("/System/Library/Fonts/Supplemental")
    pdfmetrics.registerFont(TTFont("HV-Regular", root / "Arial.ttf"))
    pdfmetrics.registerFont(TTFont("HV-Bold", root / "Arial Bold.ttf"))
    pdfmetrics.registerFont(TTFont("HV-Italic", root / "Arial Italic.ttf"))
    pdfmetrics.registerFontFamily("HV", normal="HV-Regular", bold="HV-Bold", italic="HV-Italic")


class NumberedDocTemplate(BaseDocTemplate):
    def __init__(self, filename: str, **kwargs):
        super().__init__(filename, **kwargs)
        frame = Frame(
            self.leftMargin,
            self.bottomMargin,
            self.width,
            self.height,
            id="content",
            leftPadding=0,
            rightPadding=0,
            topPadding=0,
            bottomPadding=0,
        )
        self.addPageTemplates(
            [
                PageTemplate(id="cover", frames=[frame], onPage=draw_cover_background),
                PageTemplate(id="body", frames=[frame], onPage=draw_body_chrome),
            ]
        )


def draw_cover_background(canvas, doc) -> None:
    width, height = A4
    canvas.saveState()
    canvas.setFillColor(INK)
    canvas.rect(0, 0, width, height, fill=1, stroke=0)
    canvas.setFillColor(ACCENT)
    canvas.circle(width - 28 * mm, height - 28 * mm, 44 * mm, fill=1, stroke=0)
    canvas.setFillColor(ACCENT_DARK)
    canvas.circle(width - 22 * mm, height - 22 * mm, 22 * mm, fill=1, stroke=0)
    canvas.setStrokeColor(colors.Color(1, 1, 1, alpha=0.14))
    canvas.setLineWidth(0.8)
    for offset in range(-100, 520, 28):
        canvas.line(offset, 0, offset + 180, height)
    canvas.restoreState()


def draw_body_chrome(canvas, doc) -> None:
    width, height = A4
    canvas.saveState()
    canvas.setFillColor(PAPER)
    canvas.rect(0, 0, width, height, fill=1, stroke=0)
    canvas.setFillColor(INK)
    canvas.rect(0, height - 14 * mm, width, 14 * mm, fill=1, stroke=0)
    canvas.setFont("HV-Bold", 8)
    canvas.setFillColor(WHITE)
    canvas.drawString(18 * mm, height - 9 * mm, "HORIZONTE VERMELHO  |  GABARITO DO MEDIADOR")
    canvas.setStrokeColor(ACCENT)
    canvas.setLineWidth(2)
    canvas.line(18 * mm, 13 * mm, width - 18 * mm, 13 * mm)
    canvas.setFont("HV-Regular", 8)
    canvas.setFillColor(MUTED)
    canvas.drawString(18 * mm, 8 * mm, "Grupo 9 - Oficina Sequências / Progressões")
    canvas.drawRightString(width - 18 * mm, 8 * mm, f"Página {doc.page}")
    canvas.restoreState()


def build_styles():
    styles = getSampleStyleSheet()
    styles.add(ParagraphStyle(name="CoverKicker", fontName="HV-Bold", fontSize=10, leading=13, textColor=colors.HexColor("#F3B8B1"), spaceAfter=7 * mm))
    styles.add(ParagraphStyle(name="CoverTitle", fontName="HV-Bold", fontSize=31, leading=34, textColor=WHITE, spaceAfter=7 * mm))
    styles.add(ParagraphStyle(name="CoverSubtitle", fontName="HV-Regular", fontSize=13, leading=19, textColor=colors.HexColor("#D8E0EA"), spaceAfter=6 * mm))
    styles.add(ParagraphStyle(name="CoverMeta", fontName="HV-Bold", fontSize=9, leading=14, textColor=WHITE))
    styles.add(ParagraphStyle(name="DocTitle", fontName="HV-Bold", fontSize=23, leading=27, textColor=INK, spaceAfter=4 * mm))
    styles.add(ParagraphStyle(name="Intro", fontName="HV-Regular", fontSize=9.2, leading=14, textColor=INK, spaceAfter=3 * mm))
    styles.add(ParagraphStyle(name="Phase", fontName="HV-Bold", fontSize=19, leading=23, textColor=WHITE, leftIndent=0, spaceAfter=5 * mm))
    styles.add(ParagraphStyle(name="Sector", fontName="HV-Bold", fontSize=13, leading=16, textColor=INK, spaceBefore=2 * mm, spaceAfter=3 * mm))
    styles.add(ParagraphStyle(name="CardHead", fontName="HV-Bold", fontSize=10.3, leading=13, textColor=WHITE))
    styles.add(ParagraphStyle(name="Meta", fontName="HV-Regular", fontSize=7.4, leading=10, textColor=MUTED))
    styles.add(ParagraphStyle(name="Body", fontName="HV-Regular", fontSize=8.4, leading=12, textColor=INK))
    styles.add(ParagraphStyle(name="BodyStrong", fontName="HV-Bold", fontSize=8.4, leading=12, textColor=INK))
    styles.add(ParagraphStyle(name="Answer", fontName="HV-Bold", fontSize=9, leading=12.5, textColor=colors.HexColor("#174E36")))
    styles.add(ParagraphStyle(name="Hint", fontName="HV-Italic", fontSize=7.8, leading=11, textColor=MUTED))
    return styles


def phase_banner(label: str, count: int, styles) -> Table:
    content = Paragraph(f"{xml(label)} <font size='10'>({count} questões)</font>", styles["Phase"])
    table = Table([[content]], colWidths=[174 * mm])
    table.setStyle(TableStyle([
        ("BACKGROUND", (0, 0), (-1, -1), ACCENT_DARK),
        ("BOX", (0, 0), (-1, -1), 0, ACCENT_DARK),
        ("LEFTPADDING", (0, 0), (-1, -1), 6 * mm),
        ("RIGHTPADDING", (0, 0), (-1, -1), 5 * mm),
        ("TOPPADDING", (0, 0), (-1, -1), 5 * mm),
        ("BOTTOMPADDING", (0, 0), (-1, -1), 2 * mm),
    ]))
    return table


def question_card(question: dict, sequence_number: int, styles) -> KeepTogether:
    sector = question["sector"]
    color = SECTOR_COLORS[sector]
    difficulty = "*" * int(question["difficulty"])
    operational_seconds = max(120, int(question["timeSeconds"]))
    meta = (
        f"{xml(SECTOR_LABELS[sector])}  |  {xml(TYPE_LABELS[question['responseType']])}  |  "
        f"Dificuldade {difficulty}  |  {operational_seconds} s  |  Tópico: {xml(question['topic'])}"
    )
    rows = [
        [Paragraph(f"{sequence_number:03d}  |  {xml(question['id'])}", styles["CardHead"])],
        [Paragraph(meta, styles["Meta"])],
        [Paragraph(f"<b>Enunciado:</b> {xml(question['prompt'])}", styles["Body"])],
    ]
    if question.get("options"):
        choices = "  |  ".join(f"{index + 1}. {xml(option)}" for index, option in enumerate(question["options"]))
        rows.append([Paragraph(f"<b>Alternativas:</b> {choices}", styles["Body"])])
    rows.extend(
        [
            [Paragraph(f"<b>Resposta esperada:</b> {xml(answer_text(question))}", styles["Answer"])],
            [Paragraph(f"<b>Justificativa:</b> {xml(question['explanation'])}", styles["Body"])],
            [Paragraph(f"<b>Pistas:</b> {xml('  /  '.join(question.get('hints') or ['Sem pista registrada.']))}", styles["Hint"])],
            [Paragraph(f"<b>Efeitos:</b> {xml(effects_text(question))}", styles["Meta"])],
        ]
    )
    table = Table(rows, colWidths=[174 * mm], repeatRows=1)
    table.setStyle(TableStyle([
        ("BACKGROUND", (0, 0), (-1, 0), color),
        ("BACKGROUND", (0, 1), (-1, 1), colors.HexColor("#E8EDF3")),
        ("BACKGROUND", (0, 2), (-1, -1), WHITE),
        ("BOX", (0, 0), (-1, -1), 0.7, color),
        ("LINEBELOW", (0, 1), (-1, -2), 0.25, LINE),
        ("LEFTPADDING", (0, 0), (-1, -1), 4 * mm),
        ("RIGHTPADDING", (0, 0), (-1, -1), 4 * mm),
        ("TOPPADDING", (0, 0), (-1, -1), 2.2 * mm),
        ("BOTTOMPADDING", (0, 0), (-1, -1), 2.2 * mm),
    ]))
    return KeepTogether([table, Spacer(1, 3 * mm)])


def build_pdf(bank_path: Path, output_path: Path) -> None:
    register_fonts()
    bank = json.loads(bank_path.read_text(encoding="utf-8"))
    questions = bank["questions"]
    metadata = bank["metadata"]
    if len(questions) != 142:
        raise ValueError(f"O banco deveria conter 142 questões, mas contém {len(questions)}.")
    ids = [question["id"] for question in questions]
    if len(ids) != len(set(ids)):
        duplicates = [item for item, count in Counter(ids).items() if count > 1]
        raise ValueError(f"IDs duplicados: {duplicates}")

    output_path.parent.mkdir(parents=True, exist_ok=True)
    styles = build_styles()
    doc = NumberedDocTemplate(
        str(output_path),
        pagesize=A4,
        leftMargin=18 * mm,
        rightMargin=18 * mm,
        topMargin=20 * mm,
        bottomMargin=18 * mm,
        title="Horizonte Vermelho - Gabarito completo das 142 questões",
        author="Grupo 9 - Jose Nery, Lucas Oliveira e Isis Rocha",
        subject="Gabarito da oficina de sequências, PA e PG",
    )

    story = [
        Spacer(1, 39 * mm),
        Paragraph("GRUPO 9  /  USO DOS MEDIADORES", styles["CoverKicker"]),
        Paragraph("Horizonte<br/>Vermelho", styles["CoverTitle"]),
        Paragraph("Gabarito completo das 142 questões da oficina de Sequências, Progressão Aritmética e Progressão Geométrica", styles["CoverSubtitle"]),
        Spacer(1, 12 * mm),
        Paragraph(f"BANCO {xml(metadata['version'])}  |  {metadata['count']} ITENS VALIDADOS<br/>PÚBLICO CURRICULAR: {xml(metadata['targetAudience'])}<br/>JOSÉ NERY  /  LUCAS OLIVEIRA  /  ISIS ROCHA", styles["CoverMeta"]),
        NextPageTemplate("body"),
        PageBreak(),
        Paragraph("Como usar este gabarito", styles["DocTitle"]),
        Paragraph("Este documento foi gerado diretamente do banco oficial do jogo. Use o ID para localizar a missão no painel. Todas as questões são corrigidas automaticamente: os itens são numéricos ou de múltipla escolha, sem respostas abertas dependentes do mediador.", styles["Intro"]),
        Paragraph("A primeira pista oferece apoio leve; a segunda explicita a operação principal e pode chamar o mediador. Os efeitos listados correspondem ao balanceamento atual: acerto recupera 3 pontos; o primeiro erro retira 3 pontos e 15 segundos; um erro posterior retira 5 pontos e 30 segundos. O tempo impresso é o tempo operacional do jogo, com mínimo pedagógico de 120 segundos por missão.", styles["Intro"]),
        Spacer(1, 4 * mm),
        Paragraph("Distribuicao do banco", styles["DocTitle"]),
    ]

    summary_rows = [[Paragraph("Etapa", styles["BodyStrong"]), Paragraph("Quantidade", styles["BodyStrong"])]]
    for phase in PHASE_ORDER:
        count = sum(1 for question in questions if question["phase"] == phase)
        summary_rows.append([Paragraph(PHASE_LABELS[phase], styles["Body"]), Paragraph(str(count), styles["Body"] )])
    summary_rows.append([Paragraph("Total", styles["BodyStrong"]), Paragraph(str(len(questions)), styles["BodyStrong"])])
    summary_table = Table(summary_rows, colWidths=[135 * mm, 39 * mm])
    summary_table.setStyle(TableStyle([
        ("BACKGROUND", (0, 0), (-1, 0), INK),
        ("TEXTCOLOR", (0, 0), (-1, 0), WHITE),
        ("GRID", (0, 0), (-1, -1), 0.35, LINE),
        ("BACKGROUND", (0, 1), (-1, -2), WHITE),
        ("BACKGROUND", (0, -1), (-1, -1), colors.HexColor("#E8EDF3")),
        ("LEFTPADDING", (0, 0), (-1, -1), 4 * mm),
        ("RIGHTPADDING", (0, 0), (-1, -1), 4 * mm),
        ("TOPPADDING", (0, 0), (-1, -1), 2.6 * mm),
        ("BOTTOMPADDING", (0, 0), (-1, -1), 2.6 * mm),
    ]))
    story.extend([summary_table, PageBreak()])

    sequence_by_id = {question["id"]: index for index, question in enumerate(questions, start=1)}
    for phase_index, phase in enumerate(PHASE_ORDER):
        phase_questions = [question for question in questions if question["phase"] == phase]
        story.append(phase_banner(PHASE_LABELS[phase], len(phase_questions), styles))
        story.append(Spacer(1, 2 * mm))
        available_sectors = [sector for sector in SECTOR_ORDER if any(q["sector"] == sector for q in phase_questions)]
        for sector_index, sector in enumerate(available_sectors):
            sector_questions = [question for question in phase_questions if question["sector"] == sector]
            if len(available_sectors) > 1:
                story.append(Paragraph(f"{xml(SECTOR_LABELS[sector])} - {len(sector_questions)} questões", styles["Sector"]))
            for question in sector_questions:
                story.append(question_card(question, sequence_by_id[question["id"]], styles))
            if sector_index < len(available_sectors) - 1:
                story.append(Spacer(1, 2 * mm))
        if phase_index < len(PHASE_ORDER) - 1:
            story.append(PageBreak())

    doc.build(story)


def main() -> None:
    parser = argparse.ArgumentParser()
    parser.add_argument("--bank", type=Path, required=True)
    parser.add_argument("--output", type=Path, required=True)
    args = parser.parse_args()
    build_pdf(args.bank.resolve(), args.output.resolve())
    print(args.output.resolve())


if __name__ == "__main__":
    main()
