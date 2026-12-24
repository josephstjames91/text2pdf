"""Print-ready multi-page PDF export for iPhone text message threads."""

from __future__ import annotations

from datetime import datetime
from pathlib import Path
from typing import Iterable, Sequence

from reportlab.lib.colors import Color, HexColor, white
from reportlab.lib.enums import TA_CENTER, TA_LEFT, TA_RIGHT
from reportlab.lib.pagesizes import LETTER
from reportlab.lib.styles import ParagraphStyle
from reportlab.lib.units import inch
from reportlab.pdfbase import pdfmetrics
from reportlab.pdfbase.ttfonts import TTFont
from reportlab.pdfgen import canvas as pdfcanvas
from reportlab.platypus import (
    BaseDocTemplate,
    Frame,
    KeepTogether,
    PageTemplate,
    Paragraph,
    Spacer,
    Table,
    TableStyle,
)

from iphone_backup import ChatMessage

NAVY = HexColor("#1B365D")
CHARCOAL = HexColor("#2C333A")
SLATE = HexColor("#5C6770")
RULE = HexColor("#D5DCE3")
ME_BG = HexColor("#1B365D")
THEM_BG = HexColor("#EEF2F6")
DATE_BG = HexColor("#E7EDF4")
PAGE_BG = HexColor("#FFFFFF")

LEFT_MARGIN = 0.7 * inch
RIGHT_MARGIN = 0.7 * inch
TOP_MARGIN = 0.85 * inch
BOTTOM_MARGIN = 0.75 * inch


def export_thread_pdf(
    output_path: str | Path,
    title: str,
    subtitle: str,
    messages: Sequence[ChatMessage],
    contact_name: str,
    style: str = "bubbles",
) -> Path:
    output_path = Path(output_path)
    output_path.parent.mkdir(parents=True, exist_ok=True)
    _register_fonts()

    page_width, page_height = LETTER
    frame = Frame(
        LEFT_MARGIN,
        BOTTOM_MARGIN,
        page_width - LEFT_MARGIN - RIGHT_MARGIN,
        page_height - TOP_MARGIN - BOTTOM_MARGIN,
        id="body",
        showBoundary=0,
    )

    header_title = title.strip() or f"Text Messages with {contact_name}"
    doc = BaseDocTemplate(
        str(output_path),
        pagesize=LETTER,
        title=header_title,
        author="Text2PDF Desktop",
        leftMargin=LEFT_MARGIN,
        rightMargin=RIGHT_MARGIN,
        topMargin=TOP_MARGIN,
        bottomMargin=BOTTOM_MARGIN,
    )
    doc.addPageTemplates(
        [
            PageTemplate(
                id="thread",
                frames=[frame],
                onPage=lambda canv, document: _draw_header(
                    canv, document, header_title
                ),
            )
        ]
    )

    story = _build_story(
        title=header_title,
        subtitle=subtitle.strip(),
        messages=messages,
        contact_name=contact_name,
        style=style,
        content_width=page_width - LEFT_MARGIN - RIGHT_MARGIN,
    )
    doc.build(story, canvasmaker=_numbered_canvas(header_title))
    return output_path


def default_title(contact_name: str) -> str:
    name = contact_name.strip() or "Contact"
    return f"Text Messages with {name}"


def default_subtitle(
    identifier: str,
    messages: Sequence[ChatMessage],
) -> str:
    count = len(messages)
    count_label = "1 message" if count == 1 else f"{count} messages"
    parts: list[str] = []
    if identifier:
        parts.append(identifier)
    if messages:
        start = messages[0].timestamp.astimezone()
        end = messages[-1].timestamp.astimezone()
        if start.date() == end.date():
            parts.append(start.strftime("%B %d, %Y"))
        else:
            parts.append(
                f"{start.strftime('%B %d, %Y')} – {end.strftime('%B %d, %Y')}"
            )
    parts.append(count_label)
    return "  ·  ".join(parts)


def _build_story(
    title: str,
    subtitle: str,
    messages: Sequence[ChatMessage],
    contact_name: str,
    style: str,
    content_width: float,
) -> list:
    styles = _styles()
    story: list = [
        Paragraph(_escape(title), styles["title"]),
        Spacer(1, 6),
    ]
    if subtitle:
        story.append(Paragraph(_escape(subtitle), styles["subtitle"]))
    story.append(Spacer(1, 8))
    story.append(_rule_table(content_width))
    story.append(Spacer(1, 12))

    if not messages:
        story.append(Paragraph("No messages in this date range.", styles["empty"]))
        return story

    last_day = None
    for message in messages:
        local_dt = message.timestamp.astimezone()
        day = local_dt.date()
        if day != last_day:
            story.append(Spacer(1, 8))
            story.append(_date_divider(local_dt, content_width, styles))
            story.append(Spacer(1, 8))
            last_day = day
        if style == "transcript":
            story.append(_transcript_block(message, content_width, styles))
        else:
            story.append(_bubble_block(message, content_width, styles, contact_name))
        story.append(Spacer(1, 8))
    return story


def _bubble_block(
    message: ChatMessage,
    content_width: float,
    styles: dict,
    contact_name: str,
) -> KeepTogether:
    local_dt = message.timestamp.astimezone()
    sender = "Me" if message.is_from_me else (message.sender_name or contact_name)
    meta = f"{sender}  ·  {local_dt.strftime('%b %d, %Y  %I:%M %p')}"
    meta_style = styles["meta_right"] if message.is_from_me else styles["meta_left"]
    body_style = styles["me_body"] if message.is_from_me else styles["them_body"]
    bubble_width = content_width * 0.78
    body = Paragraph(_escape(message.text).replace("\n", "<br/>"), body_style)
    bubble = Table([[body]], colWidths=[bubble_width])
    bg = ME_BG if message.is_from_me else THEM_BG
    bubble.setStyle(
        TableStyle(
            [
                ("BACKGROUND", (0, 0), (-1, -1), bg),
                ("LEFTPADDING", (0, 0), (-1, -1), 10),
                ("RIGHTPADDING", (0, 0), (-1, -1), 10),
                ("TOPPADDING", (0, 0), (-1, -1), 8),
                ("BOTTOMPADDING", (0, 0), (-1, -1), 8),
                ("VALIGN", (0, 0), (-1, -1), "TOP"),
                ("ROUNDEDCORNERS", [8, 8, 8, 8]),
            ]
        )
    )
    align = "RIGHT" if message.is_from_me else "LEFT"
    wrapper = Table(
        [[Paragraph(_escape(meta), meta_style)], [bubble]],
        colWidths=[content_width],
    )
    wrapper.setStyle(
        TableStyle(
            [
                ("ALIGN", (0, 1), (0, 1), align),
                ("LEFTPADDING", (0, 0), (-1, -1), 0),
                ("RIGHTPADDING", (0, 0), (-1, -1), 0),
                ("TOPPADDING", (0, 0), (-1, -1), 1),
                ("BOTTOMPADDING", (0, 0), (-1, -1), 1),
                ("VALIGN", (0, 0), (-1, -1), "TOP"),
            ]
        )
    )
    return KeepTogether([wrapper])


def _transcript_block(
    message: ChatMessage, content_width: float, styles: dict
) -> KeepTogether:
    local_dt = message.timestamp.astimezone()
    sender = "Me" if message.is_from_me else message.sender_name
    header = (
        f"<b>{_escape(sender)}</b>  ·  {local_dt.strftime('%B %d, %Y  %I:%M:%S %p')}"
    )
    body = Paragraph(_escape(message.text).replace("\n", "<br/>"), styles["transcript"])
    block = Table(
        [[Paragraph(header, styles["transcript_meta"])], [body]],
        colWidths=[content_width],
    )
    bg = HexColor("#F4F7FA") if message.is_from_me else HexColor("#FFFFFF")
    block.setStyle(
        TableStyle(
            [
                ("BACKGROUND", (0, 0), (-1, -1), bg),
                ("BOX", (0, 0), (-1, -1), 0.4, RULE),
                ("LEFTPADDING", (0, 0), (-1, -1), 10),
                ("RIGHTPADDING", (0, 0), (-1, -1), 10),
                ("TOPPADDING", (0, 0), (0, 0), 8),
                ("BOTTOMPADDING", (0, -1), (-1, -1), 8),
                ("VALIGN", (0, 0), (-1, -1), "TOP"),
            ]
        )
    )
    return KeepTogether([block])


def _date_divider(local_dt: datetime, content_width: float, styles: dict) -> Table:
    label = Paragraph(local_dt.strftime("%B %d, %Y"), styles["date"])
    table = Table([[label]], colWidths=[content_width])
    table.setStyle(
        TableStyle(
            [
                ("BACKGROUND", (0, 0), (-1, -1), DATE_BG),
                ("ALIGN", (0, 0), (-1, -1), "CENTER"),
                ("TOPPADDING", (0, 0), (-1, -1), 5),
                ("BOTTOMPADDING", (0, 0), (-1, -1), 5),
            ]
        )
    )
    return table


def _rule_table(content_width: float) -> Table:
    table = Table([[""]], colWidths=[content_width], rowHeights=[2])
    table.setStyle(TableStyle([("BACKGROUND", (0, 0), (-1, -1), NAVY)]))
    return table


def _styles() -> dict:
    font = _body_font()
    bold = _bold_font()
    return {
        "title": ParagraphStyle(
            "Title",
            fontName=bold,
            fontSize=18,
            leading=22,
            textColor=NAVY,
            alignment=TA_LEFT,
            spaceAfter=0,
        ),
        "subtitle": ParagraphStyle(
            "Subtitle",
            fontName=font,
            fontSize=10.5,
            leading=14,
            textColor=SLATE,
            alignment=TA_LEFT,
        ),
        "date": ParagraphStyle(
            "DateDivider",
            fontName=bold,
            fontSize=9.5,
            leading=12,
            textColor=NAVY,
            alignment=TA_CENTER,
        ),
        "meta_left": ParagraphStyle(
            "MetaLeft",
            fontName=font,
            fontSize=8.5,
            leading=11,
            textColor=SLATE,
            alignment=TA_LEFT,
        ),
        "meta_right": ParagraphStyle(
            "MetaRight",
            fontName=font,
            fontSize=8.5,
            leading=11,
            textColor=SLATE,
            alignment=TA_RIGHT,
        ),
        "me_body": ParagraphStyle(
            "MeBody",
            fontName=font,
            fontSize=11,
            leading=15,
            textColor=white,
            alignment=TA_LEFT,
        ),
        "them_body": ParagraphStyle(
            "ThemBody",
            fontName=font,
            fontSize=11,
            leading=15,
            textColor=CHARCOAL,
            alignment=TA_LEFT,
        ),
        "transcript_meta": ParagraphStyle(
            "TranscriptMeta",
            fontName=font,
            fontSize=9,
            leading=12,
            textColor=NAVY,
            alignment=TA_LEFT,
        ),
        "transcript": ParagraphStyle(
            "TranscriptBody",
            fontName=font,
            fontSize=11,
            leading=15,
            textColor=CHARCOAL,
            alignment=TA_LEFT,
        ),
        "empty": ParagraphStyle(
            "Empty",
            fontName=font,
            fontSize=11,
            leading=15,
            textColor=SLATE,
            alignment=TA_LEFT,
        ),
    }


def _draw_header(canv: pdfcanvas.Canvas, doc: BaseDocTemplate, title: str) -> None:
    canv.saveState()
    width, height = LETTER
    canv.setFillColor(NAVY)
    canv.rect(0, height - 0.42 * inch, width, 0.42 * inch, fill=1, stroke=0)
    canv.setFillColor(white)
    canv.setFont(_bold_font(), 9)
    canv.drawString(LEFT_MARGIN, height - 0.27 * inch, "Text2PDF Desktop")
    canv.setFont(_body_font(), 8.5)
    canv.drawRightString(
        width - RIGHT_MARGIN, height - 0.27 * inch, _clip(title, 70)
    )
    canv.restoreState()


def _numbered_canvas(title: str):
    class NumberedCanvas(pdfcanvas.Canvas):
        def __init__(self, *args, **kwargs):
            super().__init__(*args, **kwargs)
            self._saved_page_states: list[dict] = []

        def showPage(self):
            self._saved_page_states.append(dict(self.__dict__))
            self._startPage()

        def save(self):
            page_count = len(self._saved_page_states)
            for state in self._saved_page_states:
                self.__dict__.update(state)
                self._draw_footer(page_count)
                super().showPage()
            super().save()

        def _draw_footer(self, page_count: int) -> None:
            self.saveState()
            width, _height = LETTER
            self.setStrokeColor(RULE)
            self.setLineWidth(0.6)
            self.line(
                LEFT_MARGIN,
                0.48 * inch,
                width - RIGHT_MARGIN,
                0.48 * inch,
            )
            self.setFillColor(SLATE)
            self.setFont(_body_font(), 8.5)
            self.drawString(LEFT_MARGIN, 0.30 * inch, _clip(title, 62))
            self.drawRightString(
                width - RIGHT_MARGIN,
                0.30 * inch,
                f"Page {self._pageNumber} of {page_count}",
            )
            self.restoreState()

    return NumberedCanvas


_FONTS_REGISTERED = False


def _register_fonts() -> None:
    global _FONTS_REGISTERED
    if _FONTS_REGISTERED:
        return
    candidates = [
        (
            Path("/usr/share/fonts/truetype/dejavu/DejaVuSans.ttf"),
            Path("/usr/share/fonts/truetype/dejavu/DejaVuSans-Bold.ttf"),
        ),
        (
            Path("C:/Windows/Fonts/segoeui.ttf"),
            Path("C:/Windows/Fonts/segoeuib.ttf"),
        ),
        (
            Path("C:/Windows/Fonts/calibri.ttf"),
            Path("C:/Windows/Fonts/calibrib.ttf"),
        ),
        (
            Path("/Library/Fonts/Arial.ttf"),
            Path("/Library/Fonts/Arial Bold.ttf"),
        ),
    ]
    for regular, bold in candidates:
        if regular.exists() and bold.exists():
            pdfmetrics.registerFont(TTFont("Text2PDF", str(regular)))
            pdfmetrics.registerFont(TTFont("Text2PDF-Bold", str(bold)))
            _FONTS_REGISTERED = True
            return
    _FONTS_REGISTERED = True


def _body_font() -> str:
    return "Text2PDF" if "Text2PDF" in pdfmetrics.getRegisteredFontNames() else "Times-Roman"


def _bold_font() -> str:
    names = pdfmetrics.getRegisteredFontNames()
    if "Text2PDF-Bold" in names:
        return "Text2PDF-Bold"
    return "Times-Bold"


def _escape(text: str) -> str:
    return (
        (text or "")
        .replace("&", "&amp;")
        .replace("<", "&lt;")
        .replace(">", "&gt;")
    )


def _clip(text: str, limit: int) -> str:
    text = text or ""
    return text if len(text) <= limit else text[: limit - 1] + "…"
