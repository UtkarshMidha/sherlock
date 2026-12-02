"""Synthetic image records + a scanned postal request (Nemotron 3.5 Super VL feature).

Draws the PNGs deterministically, then INGESTS them: Nemotron VL transcribes each image and the transcript becomes
the item text (what search, classification and text redaction run on). Gold labels are located in the transcript.
    uv run python -m scripts.generate_images          # then: uv run python -m scripts.seed_db (embeds the new items)
"""

import asyncio
import json
import random

from PIL import Image, ImageDraw, ImageFont

from app.config import DATA_DIR
from app.vision import IMAGES, transcribe

FONT = "/usr/share/fonts/truetype/dejavu/DejaVuSans.ttf"
MONO = "/usr/share/fonts/truetype/dejavu/DejaVuSansMono.ttf"

# item_id, source, title, timestamp, attached_to, lines, style, gold (subject, relation) | confusable subject,
# third-party strings -> (kind, owner), own strings of the subject (not to be redacted)
IMAGES_SPEC = [
    dict(item_id="img_order_A-80114_receipt", source="order", title="Zustellnachweis A-80114 (Foto)",
         timestamp="2026-10-08T14:20:00Z", attached_to="Auftrag A-80114", style="label",
         lines=["PAKETDIENST  Zustellnachweis", "Sendung 0034 4471 2290 18", "Auftrag: A-80114",
                "Empfängerin: Anna Schmidt", "Beispielweg 12, 22767 Hamburg", "Zugestellt an Nachbar: Klaus Becker",
                "Beispielweg 14, 22767 Hamburg", "Unterschrift: K. Becker", "Tour 17  08.10.2026 14:12"],
         gold=("S01", "subject"),
         third={"Klaus Becker": ("third_party_person", "P-X-0007"), "K. Becker": ("third_party_person", "P-X-0007"),
                "Beispielweg 14, 22767 Hamburg": ("address", "P-X-0007")}),
    dict(item_id="img_ticket_A-77812_photo", source="ticket", title="Foto Reklamation BlendPro 900 (Anhang)",
         timestamp="2026-09-28T10:15:00Z", attached_to="Reklamation A-77812", style="sticker",
         lines=["RETOURE / REKLAMATION", "Artikel: BlendPro 900 Standmixer", "Auftrag: A-77812",
                "Kundin: Anna Schmidt, 22767 Hamburg", "Schaden: Motor defekt, Brandgeruch",
                "Techniker: Tim Krause (Werkstatt Nord)", "Ersatzgerät freigegeben"],
         gold=("S01", "subject"), third={"Tim Krause": ("third_party_person", "P-X-0901")}),
    dict(item_id="img_chat_screenshot_0042", source="chat", title="Screenshot #kundenservice (Anhang)",
         timestamp="2026-10-09T10:06:00Z", attached_to="#kundenservice", style="chat",
         lines=["#kundenservice", "Lea Hoffmann  10:02", "Die Blender-Dame aus Altona hat schon wieder angerufen.",
                "Ersatzgerät BlendPro 900 ist heute raus.", "Jonas Weber  10:05", "Danke, ich vermerke es im Ticket."],
         gold=("S01", "mentions_subject"),
         third={"Lea Hoffmann": ("employee", "E-Lea Hoffmann"), "Jonas Weber": ("employee", "E-Jonas Weber")}),
    dict(item_id="img_order_A-81676_receipt", source="order", title="Zustellnachweis A-81676 (Foto)",
         timestamp="2025-05-06T11:02:00Z", attached_to="Auftrag A-81676", style="label",
         lines=["PAKETDIENST  Zustellnachweis", "Sendung 0034 4471 1182 07", "Auftrag: A-81676",
                "Empfängerin: Anna Schmidt", "Hohenzollernstraße 5, 80797 München", "Persönlich zugestellt",
                "Unterschrift: A. Schmidt", "Tour 42  06.05.2025 11:02"],
         confusable="S01", third={}),
]

LETTER = dict(name="letter_S05.png", subject_id="S05", lines=[
    "Jana Novak", "Karl-Heine-Straße 55", "04229 Leipzig", "", "Kesselberg Home GmbH", "Datenschutz",
    "Beispielallee 1", "22765 Hamburg", "", "Leipzig, 28.11.2026", "", "Auskunft nach Art. 15 DSGVO", "",
    "Sehr geehrte Damen und Herren,", "hiermit bitte ich um Auskunft über alle zu meiner Person",
    "gespeicherten Daten gemäß Art. 15 DSGVO, einschließlich einer Kopie.",
    "Meine Kundennummer lautet C-37177.", "Bitte antworten Sie mir per Post an die obige Adresse.", "",
    "Mit freundlichen Grüßen", "Jana Novak"])


def draw(lines: list[str], style: str, seed: int, layout: dict | None = None) -> Image.Image:
    """layout (optional, filled in): where each line was drawn, for ground-truth boxes in eval/vision_bench.py."""
    rnd = random.Random(seed)
    big = style == "letter"
    w, lh = (900, 40) if big else (820, 52)
    h = 60 + lh * len(lines) + 40
    bg = {"label": (250, 247, 238), "sticker": (255, 244, 214), "chat": (247, 248, 250), "letter": (253, 252, 248)}[style]
    im = Image.new("RGB", (w, h), bg)
    d = ImageDraw.Draw(im)
    f = ImageFont.truetype(MONO if style == "label" else FONT, 24 if big else 28)
    fb = ImageFont.truetype(FONT, 30)
    if style in ("label", "sticker"):
        d.rectangle((12, 12, w - 12, h - 12), outline=(40, 40, 40), width=3)
    for i, t in enumerate(lines):
        y = 40 + i * lh
        bold = (i == 0 and style != "letter") or (style == "chat" and "  1" in t)
        x = 44 + rnd.randint(0, 4)
        d.text((x, y), t, fill=(25, 25, 25) if not bold else (60, 40, 140), font=fb if bold else f)
        if layout is not None:
            layout.setdefault("lines", []).append((t, x, y, fb if bold else f))
    if style == "label":  # barcode
        x = w - 230
        for _ in range(60):
            bw = rnd.choice((2, 3, 5))
            d.rectangle((x, 50, x + bw, 120), fill=(20, 20, 20))
            x += bw + rnd.choice((2, 3))
    angle = rnd.uniform(-1.2, 1.2)
    if layout is not None:
        layout.update(angle=angle, size=(w, h))
    return im.rotate(angle, expand=False, fillcolor=bg)


def truth_boxes(layout: dict, text: str) -> list[tuple[int, int, int, int]]:
    """Axis-aligned box of every occurrence of text after the small rotation (PIL rotates counter-clockwise)."""
    import math
    probe = ImageDraw.Draw(Image.new("RGB", (1, 1)))
    (w, h), a = layout["size"], math.radians(layout["angle"])
    cx, cy = w / 2, h / 2
    out = []
    for line, x, y, font in layout["lines"]:
        i = line.find(text)
        while i >= 0:
            x0 = probe.textbbox((x, y), line[:i], font=font)[2] if i else x
            bx = probe.textbbox((x0, y), text, font=font)
            pts = [(px, py) for px in (bx[0], bx[2]) for py in (bx[1], bx[3])]
            rot = [(cx + (px - cx) * math.cos(a) + (py - cy) * math.sin(a), cy - (px - cx) * math.sin(a) + (py - cy) * math.cos(a))
                   for px, py in pts]
            out.append((int(min(p[0] for p in rot)), int(min(p[1] for p in rot)),
                        math.ceil(max(p[0] for p in rot)), math.ceil(max(p[1] for p in rot))))
            i = line.find(text, i + 1)
    return out


def spans_for(text: str, third: dict, own_owner: str | None) -> list[dict]:
    out = []
    for s, (kind, owner) in third.items():
        i = text.find(s)
        while i >= 0:
            out.append({"start": i, "end": i + len(s), "text": s, "kind": kind, "owner": owner})
            i = text.find(s, i + 1)
    return sorted(out, key=lambda x: x["start"])


async def main() -> None:
    IMAGES.mkdir(parents=True, exist_ok=True)
    items, lab = [], {"spans": {}, "gold": {}, "confusable": {}}
    for n, spec in enumerate(IMAGES_SPEC):
        fn = f"{spec['item_id']}.png"
        draw(spec["lines"], spec["style"], 100 + n).save(IMAGES / fn)
        text = await transcribe(fn, step="ingest_image")
        missing = [s for s in spec["third"] if s not in text]
        print(f"{spec['item_id']}: {len(text)} chars" + (f"  (VL missed: {missing})" if missing else ""))
        items.append({"item_id": spec["item_id"], "source": spec["source"], "external_id": spec["item_id"],
                      "timestamp": spec["timestamp"], "title": spec["title"], "text": text,
                      "metadata": {"image": fn, "attached_to": spec["attached_to"], "ingested_by": "Nemotron 3.5 Super VL"}})
        if "gold" in spec:
            sid, rel = spec["gold"]
            lab["gold"].setdefault(sid, []).append({"item_id": spec["item_id"], "relation": rel})
            lab["spans"][spec["item_id"]] = spans_for(text, spec["third"], None)
        else:
            lab["confusable"].setdefault(spec["confusable"], []).append(spec["item_id"])
    draw(LETTER["lines"], "letter", 7).save(IMAGES / LETTER["name"])
    (DATA_DIR / "demo" / "image_items.jsonl").write_text("".join(json.dumps(i, ensure_ascii=False) + "\n" for i in items),
                                                          encoding="utf-8")
    (DATA_DIR / "eval" / "image_labels.json").write_text(json.dumps(lab, ensure_ascii=False, indent=1), encoding="utf-8")
    print("wrote", len(items), "image items,", sum(len(v) for v in lab["spans"].values()), "third-party spans, letter")


if __name__ == "__main__":
    asyncio.run(main())
