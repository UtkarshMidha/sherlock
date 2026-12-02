"""Vision-role benchmark: Nemotron 3.5 Super VL vs closed vision models on the same synthetic images and the same
production prompts (app/vision.py). Ground truth comes from the image generator itself (exact text, exact boxes).
    uv run python -m eval.vision_bench [--models nvidia/Nemotron-3.5-Super-VL,claude-haiku-5-5,...] [--repeats 2]
Writes eval/results/vision.json + vision.md and docs/eval/vision.md. Closed models: eval only, synthetic data only."""

import argparse
import asyncio
import json
import re
import time
from difflib import SequenceMatcher
from statistics import median

import numpy as np

from app.config import BACKEND_DIR, settings
from app.llm.client import current_run, usage_by_run
from app.sources.directory import directory
from app.vision import _data_url, redact_boxes, transcribe
from scripts.generate_images import IMAGES_SPEC, LETTER, draw, truth_boxes

RESULTS = BACKEND_DIR / "eval" / "results"
LABEL = {"nvidia/Nemotron-3.5-Super-VL": "Nemotron 3.5 Super VL", "claude-haiku-5-5": "Claude Haiku 5.5",
         "claude-sonnet-5-5": "Claude Sonnet 5.5"}


def norm(t: str) -> str:
    return re.sub(r"\s+", " ", t).strip()


def images() -> list[dict]:
    out = []
    for n, spec in enumerate(IMAGES_SPEC):
        lay: dict = {}
        draw(spec["lines"], spec["style"], 100 + n, lay)
        out.append({"name": f"{spec['item_id']}.png", "truth": "\n".join(spec["lines"]), "layout": lay, "targets": list(spec["third"]),
                    "context": directory().items[spec["item_id"]]["text"]})  # the ingested transcript, as in production
    lay = {}
    draw(LETTER["lines"], "letter", 7, lay)
    out.append({"name": LETTER["name"], "truth": "\n".join(LETTER["lines"]), "layout": lay, "targets": []})
    return out


def coverage(size: tuple[int, int], truth: list[tuple], pred: list[tuple]) -> tuple[float, int, int]:
    """(fraction of the true text area covered, true area, predicted area outside the truth)."""
    w, h = size
    t, p = np.zeros((h, w), bool), np.zeros((h, w), bool)
    for x0, y0, x1, y1 in truth:
        t[max(0, y0):y1, max(0, x0):x1] = True
    for x0, y0, x1, y1 in pred:
        p[max(0, y0):y1, max(0, x0):x1] = True
    ta = int(t.sum())
    return (float((t & p).sum()) / ta if ta else 1.0), ta, int((p & ~t).sum())


async def run_model(model: str, imgs: list[dict], repeats: int) -> dict:
    rid = f"vision-{model}"
    current_run.set(rid)
    acc, lat_t, lat_l, hidden, total, cov, over, truth_area, errors = [], [], [], 0, 0, [], 0, 0, 0
    for _ in range(repeats):
        for im in imgs:
            t = time.perf_counter()
            try:
                text = await transcribe(im["name"], step="bench_transcribe", model=model)
            except Exception as e:  # a failed call scores as 0 and is counted
                errors, text = errors + 1, ""
                print(f"  ! {model} transcribe {im['name']}: {str(e)[:120]}")
            lat_t.append(time.perf_counter() - t)
            acc.append(SequenceMatcher(None, norm(im["truth"]), norm(text)).ratio())
            if not im["targets"]:
                continue
            t = time.perf_counter()
            try:
                boxes, _ = await redact_boxes(im["name"], im["targets"], im["context"], model=model, step="bench_locate")
            except Exception as e:
                errors, boxes = errors + 1, []
                print(f"  ! {model} locate {im['name']}: {str(e)[:120]}")
            lat_l.append(time.perf_counter() - t)
            size = _data_url(im["name"])[1]
            for target in im["targets"]:
                c, ta, _ = coverage(size, truth_boxes(im["layout"], target), boxes)
                cov.append(c)
                hidden += c >= 0.98
                total += 1
                truth_area += ta
            over += coverage(size, [b for tg in im["targets"] for b in truth_boxes(im["layout"], tg)], boxes)[2]
    u = usage_by_run[rid]
    return {"model": model, "label": LABEL.get(model, model), "transcription_accuracy": round(sum(acc) / len(acc), 4),
            "names_fully_hidden": hidden, "names_total": total, "mean_coverage": round(sum(cov) / len(cov), 4) if cov else 0.0,
            "overshoot_ratio": round(over / truth_area, 3) if truth_area else 0.0,
            "latency_transcribe_p50_s": round(median(lat_t), 2), "latency_locate_p50_s": round(median(lat_l), 2) if lat_l else 0.0,
            "cost_usd_per_image": round(u.cost_usd / (len(imgs) * repeats), 6), "errors": errors}


def write_md(res: dict) -> str:
    rows = ["| Model | Transcription accuracy | Names fully hidden | Mean coverage | Overshoot | Median s (read / locate) | $ / image |",
            "|---|---|---|---|---|---|---|"]
    for r in res["models"]:
        rows.append(f"| {r['label']} | {r['transcription_accuracy']:.3f} | {r['names_fully_hidden']}/{r['names_total']} | "
                    f"{r['mean_coverage']:.3f} | {r['overshoot_ratio']:.2f} | {r['latency_transcribe_p50_s']:.1f} / "
                    f"{r['latency_locate_p50_s']:.1f} | {r['cost_usd_per_image']:.5f} |")
    return (f"# Vision benchmark (measured {res['generated_at']})\n\n"
            f"{res['images']} synthetic images (4 records + 1 scanned letter) x {res['repeats']} repeats, same prompts as "
            "production (app/vision.py), cache off. Transcription accuracy = character similarity to the exact text drawn. "
            "A third-party name counts as fully hidden when the model's boxes cover >= 98% of its true pixel box; "
            "overshoot = box area outside the true names / true name area (blacked-out innocent text). "
            "Small sample: read it as a sanity check, not a leaderboard.\n\n" + "\n".join(rows) + "\n")


async def main(models: list[str], repeats: int) -> None:
    settings.llm_cache = "off"
    imgs = images()
    res = {"generated_at": time.strftime("%Y-%m-%dT%H:%M:%SZ", time.gmtime()), "images": len(imgs), "repeats": repeats, "models": []}
    for model in models:
        if model.startswith("claude-") and not settings.anthropic_api_key:
            print(f"skip {model}: ANTHROPIC_API_KEY not set")
            continue
        if "/" not in model and not model.startswith("claude-") and not settings.openai_api_key:
            print(f"skip {model}: OPENAI_API_KEY not set")
            continue
        print(f"== {model}")
        r = await run_model(model, imgs, repeats)
        print(f"   {json.dumps(r)}")
        res["models"].append(r)
    RESULTS.mkdir(parents=True, exist_ok=True)
    (RESULTS / "vision.json").write_text(json.dumps(res, indent=1))
    md = write_md(res)
    (RESULTS / "vision.md").write_text(md)
    (BACKEND_DIR.parent / "docs" / "eval" / "vision.md").write_text(md)
    print(md)


if __name__ == "__main__":
    ap = argparse.ArgumentParser()
    ap.add_argument("--models", default=",".join(["nvidia/Nemotron-3.5-Super-VL", "claude-haiku-5-5", "claude-sonnet-5-5"]
                                                + ([settings.openai_model] if settings.openai_model else [])))
    ap.add_argument("--repeats", type=int, default=2)
    a = ap.parse_args()
    asyncio.run(main([m for m in a.models.split(",") if m], a.repeats))
