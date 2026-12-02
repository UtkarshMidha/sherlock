"""Eval harness (PRD §13). Example:
uv run python -m eval.run_eval --systems sherlock,sherlock_no_agent,keyword_presidio --subjects all --concurrency 3
Run with LLM_CACHE=off for honest latency (the harness forces it unless --allow-cache)."""

import argparse
import asyncio
import json
import os
import time
from datetime import UTC, datetime

from app.config import BACKEND_DIR, settings
from app.sources.directory import directory
from eval.metrics import aggregate, score_subject

RESULTS = BACKEND_DIR / "eval" / "results"
LABELS: dict = {}


def system_defs() -> dict:
    return {
        "sherlock": {"label": "Sherlock (Nemotron 3.5 Lightning)", "model": settings.model_agent, "provider": settings.provider_label,
                     "options": {}, "notes": None},
        "sherlock_no_agent": {"label": "Sherlock without search agent", "model": settings.model_agent,
                              "provider": settings.provider_label, "options": {"no_agent": True}, "notes": "Ablation: identifier sweep + threads only"},
        "closed_model": {"label": f"Same pipeline on {settings.baseline_model or 'closed model'}", "model": settings.baseline_model or None,
                         "provider": "OpenAI (closed, US)", "options": {"agent_model": settings.baseline_model},
                         "notes": "Closed-model baseline, synthetic data only"},
        # Closed baselines, same tier as Nemotron 3.5 Lightning (small/fast) plus one larger reference. Only the agent
        # model is swapped (intake, resolve, search agent, classify, redaction proposals, summaries); image reading
        # stays on Nemotron VL so the vision model does not distort the comparison (see eval/vision_bench.py).
        "closed_haiku": {"label": "Same pipeline on Claude Haiku 5.5", "model": "claude-haiku-5-5",
                         "provider": "Anthropic API (closed)", "options": {"agent_model": "claude-haiku-5-5"},
                         "notes": "Closed small-tier baseline, synthetic data only, thinking off"},
        "closed_openai": {"label": f"Same pipeline on {settings.openai_model or 'OpenAI'}", "model": settings.openai_model or None,
                          "provider": "OpenAI API (closed)", "options": {"agent_model": settings.openai_model},
                          "notes": "Closed small-tier baseline, synthetic data only"},
        "nemotron_super": {"label": "Same pipeline on Nemotron 3 Super 120B", "model": "nvidia/nemotron-3-super-120b-a12b",
                           "provider": settings.provider_label, "options": {"agent_model": "nvidia/nemotron-3-super-120b-a12b"},
                           "notes": "Larger open-weight Nemotron, the tier counterpart of Claude Sonnet"},
        "closed_sonnet": {"label": "Same pipeline on Claude Sonnet 5.5", "model": "claude-sonnet-5-5",
                          "provider": "Anthropic API (closed)", "options": {"agent_model": "claude-sonnet-5-5"},
                          "notes": "Closed larger-tier reference, synthetic data only, thinking between tools only"},
        "open_large": {"label": "Same pipeline on gpt-oss-120b", "model": settings.model_judge, "provider": settings.provider_label,
                       "options": {"agent_model": settings.model_judge}, "notes": "Larger open model as the agent"},
    }


async def run_pipeline_subject(system: str, opts: dict, subj: dict) -> tuple[dict, float, float]:
    from sqlmodel import select

    from app import models as m
    from app.cases import create_case
    from app.db import session
    from app.llm.client import usage_by_run
    from app.pipeline.orchestrator import launch
    from app.schemas import CreateCaseRequest
    from app.sources.directory import directory
    r = directory().requests[subj["subject_id"]]
    case = await create_case(CreateCaseRequest(**{"from": r["from"], "to": r["to"], "subject": r["subject"], "body": r["body"]}),
                             subject_id=subj["subject_id"], is_eval=True, status="verified", run_intake=False)
    t = time.perf_counter()
    run_id, task = launch(case, {**opts, "eval": True, "pipeline_mode": "real", "system": system})
    await task
    wall = time.perf_counter() - t
    with session() as db:
        run = db.get(m.Run, run_id)
        fs = db.exec(select(m.Finding).where(m.Finding.run_id == run_id)).all()
        sps = db.exec(select(m.Span).where(m.Span.run_id == run_id)).all()
    if run.status != "completed":
        print(f"  ! {system} {subj['subject_id']} failed: {run.error}")
    spans: dict[str, list] = {}
    for s in sps:
        spans.setdefault(s.item_id, []).append({"start": s.start, "end": s.end, "action": s.action, "text": s.text, "kind": s.kind})
    pred = {"included": [f.item_id for f in fs if f.included], "spans": spans, "run_id": run_id, "status": run.status,
            "metrics": run.metrics, "findings": [{"item_id": f.item_id, "relation": f.relation, "included": f.included,
                                                   "confidence": f.confidence, "found_by": f.found_by} for f in fs]}
    return pred, wall, usage_by_run[run_id].cost_usd


async def eval_system(system: str, subjects: list[dict], concurrency: int) -> dict:
    defs = system_defs()
    out_dir = RESULTS / "runs" / system
    out_dir.mkdir(parents=True, exist_ok=True)
    scores, lats, costs = [], [], []
    sem = asyncio.Semaphore(concurrency)

    async def one(subj):
        async with sem:
            if system == "keyword_presidio":
                from eval.baselines import keyword_presidio as kp
                t = time.perf_counter()
                pred = await asyncio.to_thread(kp.predict, subj["crm_ids"][0])
                wall, cost = time.perf_counter() - t, 0.0
            else:
                for attempt in (1, 2):  # venue Wi-Fi drops DNS now and then: retry the subject once
                    try:
                        pred, wall, cost = await run_pipeline_subject(system, defs[system]["options"], subj)
                        if pred["status"] == "completed" or attempt == 2:
                            break
                    except Exception as e:
                        print(f"  ! {system} {subj['subject_id']} attempt {attempt}: {type(e).__name__}: {str(e)[:120]}")
                        pred, wall, cost = {"included": [], "spans": {}, "status": "error"}, 0.0, 0.0
            sc = score_subject(subj, LABELS["spans"], pred)
            img_gold = {g["item_id"] for g in subj["gold_items"] if directory().items[g["item_id"]]["metadata"].get("image")}
            sc["img_total"], sc["img_found"] = len(img_gold), len(img_gold & set(pred["included"]))
            (out_dir / f"{subj['subject_id']}.json").write_text(json.dumps({**pred, "score": sc, "wall_s": wall, "cost_usd": cost},
                                                                          ensure_ascii=False, indent=1))
            print(f"  {system:18} {subj['subject_id']}  tp={sc['tp']} fp={sc['fp']} fn={sc['fn']} wrong={sc['wrong_person']} "
                  f"leaks={sc['leaks']} {wall:5.1f}s ${cost:.4f}")
            return sc, wall, cost

    for sc, wall, cost in await asyncio.gather(*(one(s) for s in subjects)):
        scores.append(sc)
        if wall > 0:  # failed subjects score as misses but don't distort latency/cost
            lats.append(wall)
            costs.append(cost)
    agg = aggregate(scores, lats, costs)
    d = defs.get(system, {})
    if system == "keyword_presidio":
        from eval.baselines import keyword_presidio as kp
        d = {"label": kp.LABEL, "model": None, "provider": None, "notes": "What a DPO does by hand today"}
    return {"id": system, "label": d["label"], "model": d.get("model"), "provider": d.get("provider"), **agg, "notes": d.get("notes"),
            "image_items_found": sum(x["img_found"] for x in scores), "image_items_total": sum(x["img_total"] for x in scores)}


def write_md(res: dict) -> str:
    rows = ["| System | Item recall | Item precision | Different-person items | Redaction recall | Redaction F1 | Leaks | Over-redactions | Median s/request | $ / request | Image records |",
            "|---|---|---|---|---|---|---|---|---|---|---|"]
    for s in res["systems"]:
        rows.append(f"| {s['label']} | {s['item_recall']:.3f} | {s['item_precision']:.3f} | {s['wrong_person_items']} | "
                    f"{s['redaction_recall']:.3f} | {s['redaction_f1']:.3f} | {s['leaks']} | {s['over_redactions']} | "
                    f"{s['latency_p50_s']:.1f} | {s['cost_per_request_usd']:.4f} | "
                    + (f"{s['image_items_found']}/{s['image_items_total']} |" if s.get("image_items_total") else "n/a |"))
    ds = res["dataset"]
    return (f"# Sherlock benchmark (measured {res['generated_at']})\n\n"
            f"Dataset: {ds['subjects']} synthetic requesters, {ds['items']} records, {ds['gold_items']} gold items, "
            f"{ds['gold_third_party_spans']} labelled third-party spans (seed 42). Metrics: PRD §13.2, micro-averaged.\n\n"
            + "\n".join(rows) + "\n\nLatency is wall time per request with the LLM cache off; cost is the ledger cost "
            "(tokens x Nebius list price). Keyword baseline runs locally (no model cost).\n")


async def main(systems: list[str], subject_ids: list[str] | None, concurrency: int) -> None:
    from app.db import init_db
    from app.sources.directory import labels
    init_db()
    LABELS.update(labels())
    subjects = [s for s in LABELS["subjects"] if not subject_ids or s["subject_id"] in subject_ids]
    prev = json.loads((RESULTS / "latest.json").read_text()) if (RESULTS / "latest.json").exists() else None
    keep = {s["id"]: s for s in (prev or {}).get("systems", [])}
    for sys_id in systems:
        if sys_id == "closed_model" and not (settings.baseline_model and settings.baseline_api_key):
            print("skip closed_model: BASELINE_MODEL / BASELINE_API_KEY not set")
            continue
        if sys_id in ("closed_haiku", "closed_sonnet") and not settings.anthropic_api_key:
            print(f"skip {sys_id}: ANTHROPIC_API_KEY not set")
            continue
        if sys_id == "closed_openai" and not (settings.openai_api_key and settings.openai_model):
            print("skip closed_openai: OPENAI_API_KEY / OPENAI_MODEL not set")
            continue
        print(f"== {sys_id}")
        keep[sys_id] = await eval_system(sys_id, subjects, concurrency)
    order = ["sherlock", "sherlock_no_agent", "keyword_presidio", "closed_haiku", "closed_openai", "closed_model", "open_large",
             "nemotron_super", "closed_sonnet"]
    gold_items = sum(len(s["gold_items"]) for s in LABELS["subjects"])
    tp_spans = sum(1 for s in LABELS["subjects"] for g in s["gold_items"] for sp in LABELS["spans"].get(g["item_id"], [])
                   if sp["owner"] not in s["person_ids"])
    from app.sources.directory import directory
    res = {"generated_at": datetime.now(UTC).strftime("%Y-%m-%dT%H:%M:%SZ"), "measured": True,
           "dataset": {"subjects": len(LABELS["subjects"]), "items": len(directory().items), "gold_items": gold_items,
                       "gold_third_party_spans": tp_spans},
           "systems": [keep[k] for k in order if k in keep]}
    RESULTS.mkdir(parents=True, exist_ok=True)
    (RESULTS / "latest.json").write_text(json.dumps(res, indent=1) + "\n")
    md = write_md(res)
    (RESULTS / "latest.md").write_text(md)
    docs = BACKEND_DIR.parent / "docs" / "eval"
    docs.mkdir(parents=True, exist_ok=True)
    (docs / "results.md").write_text(md)
    print(md)


if __name__ == "__main__":
    ap = argparse.ArgumentParser()
    ap.add_argument("--systems", default="sherlock,sherlock_no_agent,keyword_presidio")
    ap.add_argument("--subjects", default="all")
    ap.add_argument("--concurrency", type=int, default=3)
    ap.add_argument("--allow-cache", action="store_true")
    a = ap.parse_args()
    if not a.allow_cache:
        os.environ["LLM_CACHE"] = "off"
        settings.llm_cache = "off"
    asyncio.run(main(a.systems.split(","), None if a.subjects == "all" else a.subjects.split(","), a.concurrency))
