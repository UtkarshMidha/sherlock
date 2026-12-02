"""Nemotron 3.5 Super VL: read images (transcription at ingestion) and locate third-party text on them (redaction).
LLM proposes boxes, code disposes: boxes are clamped, padded and size-checked, then drawn as black bars by Pillow."""

import base64
import io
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


def _msg(name: str, prompt: str) -> list[dict]:
    url, _ = _data_url(name)
    return [{"role": "user", "content": [{"type": "image_url", "image_url": {"url": url}}, {"type": "text", "text": prompt}]}]


async def transcribe(name: str, step: str = "vision_transcribe") -> str:
    prompt = ("Transcribe all text in this image exactly as written, line by line, keeping umlauts, numbers and "
              'punctuation. No commentary. Return JSON {"text": "..."} with lines separated by \\n.')
    return (await chat_json(step, _msg(name, prompt), Transcript, model=settings.model_vision, max_tokens=1200)).text.strip()


async def locate(name: str, texts: list[str], step: str = "vision_locate") -> list[tuple[str, tuple[int, int, int, int]]]:
    """Pixel boxes for each text to black out. Nemotron VL answers in 0-1000 normalised coordinates."""
    texts = sorted({t for t in texts if t.strip()})
    if not texts:
        return []
    _, (w, h) = _data_url(name)
    prompt = ("Locate each of these exact text strings in the image: " + "; ".join(f'"{t}"' for t in texts) +
              '. Return JSON {"boxes": [{"text": <string>, "bbox": [x0, y0, x1, y1]}]} with coordinates normalised to '
              "0-1000, one tight box per occurrence (a string may occur more than once). Omit strings you cannot see.")
    res = await chat_json(step, _msg(name, prompt), Boxes, model=settings.model_vision, max_tokens=800)
    out = []
    for b in res.boxes:
        if len(b.bbox) != 4:
            continue
        x0, y0, x1, y1 = (min(1000, max(0, v)) for v in b.bbox)
        x0, x1, y0, y1 = min(x0, x1), max(x0, x1), min(y0, y1), max(y0, y1)
        if x1 - x0 < 5 or y1 - y0 < 5 or (y1 - y0) > 300:  # a single line of text, not half the page
            continue
        px, py = 16, 6  # generous horizontally: a leaked descender is a leak
        out.append((b.text, (max(0, x0 * w // 1000 - px), max(0, y0 * h // 1000 - py),
                             min(w, x1 * w // 1000 + px), min(h, y1 * h // 1000 + py))))
    return out


def redact_texts(item: dict, spans: list[dict]) -> list[str]:
    return sorted({item["text"][sp["start"]:sp["end"]] for sp in spans if sp["action"] == "redact"})


async def image_redaction(item: dict, spans: list[dict]) -> tuple[list[tuple[int, int, int, int]], list[str]]:
    """Boxes for an image item's redact spans, and the texts the model could not place (-> human review)."""
    texts = redact_texts(item, spans)
    found = await locate(item["metadata"]["image"], texts)
    seen = {t.casefold() for t, _ in found}
    return [b for _, b in found], [t for t in texts if t.casefold() not in seen]


def redact_png(name: str, boxes: list) -> bytes:
    with Image.open(image_path(name)) as im:
        im = im.convert("RGB")
        d = ImageDraw.Draw(im)
        for b in boxes:
            d.rectangle(b, fill=(17, 17, 17))
        buf = io.BytesIO()
        im.save(buf, "PNG")
        return buf.getvalue()
