"""PIPELINE_MODE=stub: scripted ~50 s run whose findings and spans come from the gold labels (dev only)."""

import asyncio

from app import models as m
from app.db import session
from app.pipeline.compose import build_package
from app.pipeline.intake import sender_email
from app.pipeline.orchestrator import SOURCE_DEFAULTS, Ctx, save_results, update_case
from app.pipeline.resolve import build_profile
from app.pipeline.search import expand_threads, sweep
from app.schemas import RequestProfile
from app.sources.directory import directory, labels

REGEX_KINDS = {"email", "phone", "iban", "address"}


def subject_for(case: m.Case) -> dict | None:
    subs = labels()["subjects"]
    if case.subject_id:
        return next((s for s in subs if s["subject_id"] == case.subject_id), None)
    c = directory().by_email.get(sender_email((case.raw_email or {}).get("from", "")))
    return next((s for s in subs if c and c["id"] in s["crm_ids"]), None)


async def run_stub(ctx: Ctx) -> None:
    d = directory()
    await ctx.emit("log", level="warn", message="STUB RUN - dev only")
    subj = subject_for(ctx.case)
    if not subj:
        raise RuntimeError("stub mode only knows the 12 synthetic subjects")
    cust = d.cust[subj["crm_ids"][0]]
    async with ctx.step("intake") as h:
        await asyncio.sleep(1.5)
        if not ctx.case.request_profile:
            rp = RequestProfile(requester_name=d.full_name(cust), emails=[cust["email"]], phones=[], postal_address=None,
                                customer_ids=[cust["id"]], order_ids=[], request_types=["access"], language="de",
                                summary="Customer requests access to their personal data under Art. 15 GDPR.")
            ctx.case = await asyncio.to_thread(update_case, ctx.case.id, request_profile=rp.model_dump())
        h["summary"] = f"Access request (Art. 15), customer no. {cust['id']}"
    async with ctx.step("resolve") as h:
        await asyncio.sleep(1.0)
        prof = build_profile(subj["crm_ids"], f"Sender email matches customer account {cust['id']} (stub).")
        for c in prof.confusables:
            await asyncio.sleep(0.7)
            await ctx.emit("confusable_excluded", **c.model_dump())
        ctx.case = await asyncio.to_thread(update_case, ctx.case.id, subject_profile=prof.model_dump())
        h["summary"] = f"Matched {cust['id']} · {len(prof.identifiers)} identifiers · {len(prof.confusables)} look-alikes excluded"
    gold = {g["item_id"]: g["relation"] for g in subj["gold_items"]}
    confusable = [i for i in subj["confusable_items"] if i in d.items]
    async with ctx.step("search") as h:
        await asyncio.sleep(0.5)
        hits = sweep([i.model_dump() for i in prof.identifiers])
        await ctx.tool("search", "identifier_sweep", {"identifiers": len(prof.identifiers)}, len(hits), 240)
        thread = expand_threads(set(hits))
        await asyncio.sleep(0.4)
        await ctx.tool("search", "thread_expansion", {"threads": len(thread)}, len(thread), 30)
        agent = [i for i in gold if i not in hits and i not in thread]
        for q in ([f"{cust['district']} {d.items[agent[0]]['text'][-60:].split()[-1]}"] if agent else []) + [f"{cust['last']} Reklamation"]:
            await asyncio.sleep(2.0)
            await ctx.tool("search", "search_items", {"query": q, "mode": "semantic"}, len(agent), 410)
        await asyncio.sleep(1.0)
        await ctx.tool("search", "finish", {"reason": "covered descriptions, threads and products"}, 0, 5)
        cands = list(dict.fromkeys([*gold, *confusable]))
        ctx.m.candidates = len(cands)
        h["summary"] = f"{len(cands)} candidates from {len({d.items[i]['source'] for i in cands})} systems ({len(agent)} found only by the agent)"
    findings = []
    async with ctx.step("classify") as h:
        for iid in cands:
            it = d.items[iid]
            rel = gold.get(iid, "other_person")
            inc = rel in ("subject", "mentions_subject")
            cats, pa = SOURCE_DEFAULTS[it["source"]]
            body = it["text"].split("\n")[-1]
            quote = " ".join(body.split()[:8])
            fb = ["identifier"] if iid in hits else ["thread"] if iid in thread else ["agent_search"]
            findings.append({"item_id": iid, "relation": rel, "confidence": 0.92, "included": inc, "needs_review": False,
                             "categories": cats, "processing_activity_id": pa,
                             "rationale": "Gold label (stub run)." if inc else "Different person with a similar name (stub run).",
                             "evidence_quote": quote, "evidence_verified": True, "found_by": fb, "redaction_count": 0})
            ctx.m.items_included += inc
            ctx.m.excluded_other_person += rel == "other_person"
            await asyncio.sleep(0.6)
            await ctx.emit("item_classified", item_id=iid, source=it["source"], title=it["title"], relation=rel,
                           included=inc, confidence=0.92)
            await ctx.emit_metrics(force=False)
        h["summary"] = f"{ctx.m.items_included} included · {ctx.m.excluded_other_person} other person"
    spans = []
    async with ctx.step("redact") as h:
        for f in findings:
            if not f["included"]:
                continue
            for n, s in enumerate(labels()["spans"].get(f["item_id"], []), start=1):
                own = s["owner"] in subj["person_ids"]
                kind = "subject_data" if own else s["kind"]
                origin = "subject" if own else "regex" if kind in REGEX_KINDS else "directory" if kind in ("employee", "customer_id") else "llm"
                spans.append({"id": f"{f['item_id']}.s{n}", "item_id": f["item_id"], "start": s["start"], "end": s["end"],
                              "text": s["text"], "kind": kind, "action": "keep" if own else "redact", "replacement": None,
                              "origin": origin})
        redacts = [s for s in spans if s["action"] == "redact"]
        ctx.m.redactions = len(redacts)
        for s in redacts[:40]:
            await asyncio.sleep(0.15)
            await ctx.emit("redaction", item_id=s["item_id"], kind=s["kind"], replacement="[redacted]")
            await ctx.emit_metrics(force=False)
        await asyncio.to_thread(save_results, ctx, findings, spans)
        h["summary"] = f"{len(redacts)} third-party values redacted in {len({s['item_id'] for s in redacts})} records"
    async with ctx.step("compose") as h:
        await asyncio.sleep(2.0)
        with session() as db:
            ctx.case = db.get(m.Case, ctx.case.id)
        pkg = await asyncio.to_thread(build_package, ctx.case, ctx.run_id)
        h["summary"] = f"Letter ({pkg['language']}) + {sum(len(s['entries']) for s in pkg['data_copy'])} records in the data copy"
    async with ctx.step("verify") as h:
        await asyncio.sleep(1.5)
        qa = pkg["qa"]
        h["summary"] = " · ".join(f"{c['id']} {c['status']}" for c in qa["checks"])
