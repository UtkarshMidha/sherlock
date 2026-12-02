"""Nemotron 3.5 Super VL: read images (transcription at ingestion) and locate third-party text on them (redaction).
LLM proposes boxes, code disposes: boxes are clamped, padded and size-checked, then drawn as black bars by Pillow."""

import base64
import io
import re
from functools import cache
from pathlib import Path

from PIL import Image, ImageDraw
from pydantic import BaseModel

from app.config import DATA_DIR, settings
from app.llm.client import chat_json

IMAGES = DATA_DIR / "demo" / "images"


class Transcript(BaseModel):
    text: str


class Box(BaseModel):
    text: str
    bbox: list[int]
    line_bbox: list[int] = []


class Boxes(BaseModel):
    boxes: list[Box]


def image_path(name: str) -> Path:
    p = (IMAGES / name).resolve()
    if p.parent != IMAGES.resolve() or not p.is_file():  # no path traversal from metadata
        raise FileNotFoundError(name)
    return p


@cache
def _data_url(name: str) -> tuple[str, tuple[int, int]]:
    p = image_path(name)
    with Image.open(p) as im:
        size = im.size
    return "data:image/png;base64," + base64.b64encode(p.read_bytes()).decode(), size


def _msg(name: str, prompt: str, png: bytes | None = None) -> list[dict]:
    url = "data:image/png;base64," + base64.b64encode(png).decode() if png else _data_url(name)[0]
    return [{"role": "user", "content": [{"type": "image_url", "image_url": {"url": url}}, {"type": "text", "text": prompt}]}]


async def transcribe(name: str, step: str = "vision_transcribe", model: str | None = None, png: bytes | None = None) -> str:
    prompt = ("Transcribe all text in this image exactly as written, line by line, keeping umlauts, numbers and "
              'punctuation. No commentary. Return JSON {"text": "..."} with lines separated by \\n.')
    return (await chat_json(step, _msg(name, prompt, png), Transcript, model=model or settings.model_vision,
                            max_tokens=1200)).text.strip()


def _px(b: list[int], w: int, h: int) -> tuple[int, int, int, int] | None:
    if len(b) != 4:
        return None
    x0, y0, x1, y1 = (min(1000, max(0, v)) for v in b)
    x0, x1, y0, y1 = min(x0, x1), max(x0, x1), min(y0, y1), max(y0, y1)
    if x1 - x0 < 5 or y1 - y0 < 5 or (y1 - y0) > 300:  # a single line of text, not half the page
        return None
    return x0 * w // 1000, y0 * h // 1000, x1 * w // 1000, y1 * h // 1000


def place(text: str, direct, line, context: str | None, w: int, h: int) -> tuple[int, int, int, int] | None:
    """The code disposes: models find the LINE reliably but drift sideways on a word. Estimate the word's x-range from
    its character position in the transcribed line, union it with the model's own box, then pad."""
    px, py = 16, 6  # generous horizontally: a leaked descender is a leak
    est = None
    if line and context:
        row = next((r for r in context.splitlines() if text.casefold() in r.casefold()), None)
        if row:
            i = row.casefold().index(text.casefold())
            lx0, ly0, lx1, ly1 = line
            lw = lx1 - lx0
            m = 0.04 * lw  # proportional-font slack
            est = (int(lx0 + lw * i / len(row) - m), ly0, int(lx0 + lw * (i + len(text)) / len(row) + m), ly1)
    if direct and est and not (direct[1] < est[3] and est[1] < direct[3]):
        direct = None  # model's word box is on another line: trust the line estimate
    boxes = [b for b in (direct, est) if b]
    if not boxes:
        return None
    x0, y0 = min(b[0] for b in boxes), min(b[1] for b in boxes)
    x1, y1 = max(b[2] for b in boxes), max(b[3] for b in boxes)
    return max(0, x0 - px), max(0, y0 - py), min(w, x1 + px), min(h, y1 + py)


async def locate(name: str, texts: list[str], step: str = "vision_locate", model: str | None = None,
                 context: str | None = None) -> list[tuple[str, tuple, tuple | None]]:
    """Pixel boxes for each text to black out (models answer in 0-1000 normalised coordinates). context = the image's
    transcript, used to place the word inside the line the model found."""
    texts = sorted({t for t in texts if t.strip()})
    if not texts:
        return []
    _, (w, h) = _data_url(name)
    prompt = ("Locate each of these exact text strings in the image: " + "; ".join(f'"{t}"' for t in texts) +
              '. Return JSON {"boxes": [{"text": <string>, "bbox": [x0, y0, x1, y1], "line_bbox": [x0, y0, x1, y1]}]} '
              "with coordinates normalised to 0-1000: bbox is one tight box around the string, line_bbox the box of the "
              "whole text line that contains it. One entry per occurrence (a string may occur more than once). "
              "Omit strings you cannot see.")
    res = await chat_json(step, _msg(name, prompt), Boxes, model=model or settings.model_vision, max_tokens=900)
    out = []
    for b in res.boxes:
        line = _px(b.line_bbox, w, h)
        box = place(b.text, _px(b.bbox, w, h), line, context, w, h)
        if box:
            out.append((b.text, box, line and (max(0, line[0] - 16), max(0, line[1] - 6), min(w, line[2] + 16), min(h, line[3] + 6))))
    return out


def _words(t: str) -> list[str]:
    return [x for x in re.findall(r"[A-Za-zÄÖÜäöüß]{4,}", t)]


async def redact_boxes(name: str, texts: list[str], context: str | None, model: str | None = None,
                       step: str = "vision_locate") -> tuple[list[tuple], list[str]]:
    """Locate, black out, then RE-READ the redacted image: any third-party word still legible -> black out its whole
    line. Returns (boxes, texts that could not be placed at all)."""
    texts = sorted({t for t in texts if t.strip()})
    found = await locate(name, texts, step=step, model=model, context=context)
    boxes = [b for _, b, _ in found]
    if boxes:
        seen = await transcribe(name, step=step + "_verify", model=model, png=redact_png(name, boxes))
        legible = {w.casefold() for w in _words(seen)}
        for t in texts:
            if any(w.casefold() in legible for w in _words(t)):
                boxes += [ln for x, _, ln in found if x.casefold() == t.casefold() and ln]
    placed = {x.casefold() for x, _, _ in found}
    return boxes, [t for t in texts if t.casefold() not in placed]


def redact_texts(item: dict, spans: list[dict]) -> list[str]:
    return sorted({item["text"][sp["start"]:sp["end"]] for sp in spans if sp["action"] == "redact"})


async def image_redaction(item: dict, spans: list[dict]) -> tuple[list[tuple[int, int, int, int]], list[str]]:
    """Boxes for an image item's redact spans, and the texts the model could not place (-> human review)."""
    return await redact_boxes(item["metadata"]["image"], redact_texts(item, spans), item["text"])


def redact_png(name: str, boxes: list) -> bytes:
    with Image.open(image_path(name)) as im:
        im = im.convert("RGB")
        d = ImageDraw.Draw(im)
        for b in boxes:
            d.rectangle(b, fill=(17, 17, 17))
        buf = io.BytesIO()
        im.save(buf, "PNG")
        return buf.getvalue()
