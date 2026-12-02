"""PIPELINE_MODE=real (PRD §9.1-9.7)."""

import asyncio
import json
import re
import time
from typing import Literal

from pydantic import BaseModel, Field
from sqlalchemy import text as sql

from app import models as m
from app.cases import is_letter
from app.config import settings
from app.db import engine, session
from app.llm.client import LLMError, chat_json, chat_tools, embed
from app.pipeline.compose import build_package, get_settings, summaries
from app.pipeline.intake import extract_profile
from app.pipeline.orchestrator import Ctx, save_results, update_case
from app.pipeline.policy import assign_replacements
from app.pipeline.redact import redact_item
from app.pipeline.resolve import resolve
from app.pipeline.search import expand_threads, sweep
from app.schemas import Category, RequestProfile, SubjectProfile
from app.sources.directory import directory
from app.vision import image_redaction, transcribe

# ---- search agent -------------------------------------------------------------
AGENT_PROMPT = """You are the search agent of a GDPR access-request system. Find records about {name} that the identifier sweep missed:
descriptions (e.g. "the blender lady from Altona"), first names, nicknames, product + place, thread replies, internal notes and chats.
Known facts: {facts}
Do NOT pursue these other people: {confusables}
Already found: {n} items ({titles})
Rules:
- The sweep already found every record with the name, email, phone or ids. NEVER put the name, email or ids in a query.
- Describe the person the way colleagues talk about them in internal chats and notes, e.g. "Kundin aus <district> mit kaputtem <product>",
  "der Herr aus <district> mit dem <product>", "<product> <problem> <district>", "customer from <district> with the broken <product>".
- Use mode "semantic" for such descriptions (restrict to sources ["chat", "email", "call"] for internal notes), "keyword" for rare exact words.
- Make one query per product the person complained about (see ticket_subjects), in German and English.
- Use at least 4 searches. At most {max} calls in total, then call finish."""

TOOLS = [
    {"type": "function", "function": {"name": "search_items", "description": "Search all company records.", "parameters": {
        "type": "object", "properties": {
            "query": {"type": "string"}, "mode": {"type": "string", "enum": ["keyword", "semantic"]},
            "sources": {"type": "array", "items": {"type": "string", "enum": ["email", "crm", "order", "ticket", "chat", "call", "newsletter"]}},
            "limit": {"type": "integer", "maximum": 10}}, "required": ["query", "mode"]}}},
    {"type": "function", "function": {"name": "get_item", "description": "Read one record in full.", "parameters": {
        "type": "object", "properties": {"item_id": {"type": "string"}}, "required": ["item_id"]}}},
    {"type": "function", "function": {"name": "finish", "description": "Stop searching.", "parameters": {
        "type": "object", "properties": {"reason": {"type": "string"}}, "required": ["reason"]}}},
]
SEM_THRESHOLD = 0.45
EMBED_INSTRUCT = "Instruct: Given a description of a customer or their issue, retrieve company records that mention this customer\nQuery: "


def snippet(t: str, n: int = 160) -> str:
    body = t.split("\n\n", 1)[-1] if "\n\n" in t else t
    return " ".join(body.split())[:n]


def keyword_search(query: str, sources: list[str] | None, limit: int) -> list[dict]:
    terms = [t for t in re.findall(r"[\wäöüßÄÖÜ-]{3,}", query.lower())]
    if not terms:
        return []
    out = []
    for it in directory().items.values():
        if sources and it["source"] not in sources:
            continue
        low = it["text"].lower()
        sc = sum(t in low for t in terms) / len(terms)
        if sc >= 0.5:
            out.append((sc, it))
    out.sort(key=lambda x: (-x[0], x[1]["item_id"]))
    return [{"item_id": it["item_id"], "source": it["source"], "title": it["title"], "snippet": snippet(it["text"]),
             "score": round(sc, 2)} for sc, it in out[:limit]]


async def semantic_search(query: str, sources: list[str] | None, limit: int) -> list[dict]:
    vec = (await embed([EMBED_INSTRUCT + query], step="search"))[0]
    q = "[" + ",".join(f"{x:.6f}" for x in vec) + "]"
    where = "where embedding is not null" + (" and source = any(:src)" if sources else "")

    def run():
        with engine.connect() as c:
            return c.execute(sql(f"select item_id, 1 - (embedding <=> cast(:q as vector)) as sim from items {where} "
                                 f"order by embedding <=> cast(:q as vector) limit :k"),
                             {"q": q, "k": limit, "src": sources or []}).all()
    rows = await asyncio.to_thread(run)
    d = directory()
    return [{"item_id": r[0], "source": d.items[r[0]]["source"], "title": d.items[r[0]]["title"],
             "snippet": snippet(d.items[r[0]]["text"]), "score": round(float(r[1]), 3)} for r in rows if r[0] in d.items]


def strip_identifiers(q: str, sp: SubjectProfile) -> str:
    """The sweep already covers names and ids; keep agent queries descriptive (the code disposes)."""
    vals = sorted({i.value for i in sp.identifiers if i.kind != "address"}, key=len, reverse=True)
    vals += [w for i in sp.identifiers if i.kind == "name" and " " in i.value for w in i.value.split()]
    for v in vals:
        q = re.sub(rf"(?<!\w){re.escape(v)}(?!\w)", " ", q, flags=re.IGNORECASE)
    return " ".join(q.split())


def subject_facts(sp: SubjectProfile) -> dict:
    d = directory()
    custs = [d.cust[c] for c in sp.crm_ids if c in d.cust]
    places = sorted({f"{c['city']} ({c['district']})" for c in custs})
    ids = {c["id"] for c in custs}
    products = sorted({p for o in d.orders if o["customer_id"] in ids for _, p, _ in o["lines"]})
    tickets = sorted({t["subject"] for t in d.tickets if t.get("customer_id") in ids})
    orders = [i.value for i in sp.identifiers if i.kind == "order_id"]
    return {"name": sp.display_name, "places": places, "products": products, "order_ids": orders, "ticket_subjects": tickets}


async def search_agent(ctx: Ctx, sp: SubjectProfile, found: dict[str, set[str]], agent_hits: dict) -> None:
    d = directory()
    facts = subject_facts(sp)
    titles = [d.items[i]["title"] for i in list(found)[:40]]
    conf = "; ".join(f"{c.name} ({c.city}, {c.crm_id})" for c in sp.confusables) or "none"
    msgs: list[dict] = [
        {"role": "system", "content": AGENT_PROMPT.format(name=sp.display_name, facts=json.dumps(facts, ensure_ascii=False),
                                                          confusables=conf, n=len(found), titles="; ".join(titles),
                                                          max=settings.search_max_tool_calls)},
        {"role": "user", "content": f"Start searching for records about {sp.display_name}."}]
    calls = 0
    for _turn in range(5):
        if calls >= settings.search_max_tool_calls:
            break
        try:
            msg = await chat_tools("search_agent", msgs, TOOLS, max_tokens=800)
        except LLMError as e:
            await ctx.emit("log", level="warn", message=f"search agent stopped: {e}"[:200])
            return
        tcs = msg.tool_calls or []
        if not tcs:
            if calls < 4:  # Lightning likes to stop early: one nudge to keep searching
                msgs.append({"role": "assistant", "content": msg.content or ""})
                msgs.append({"role": "user", "content": "Continue with more description-style searches (no names or ids), then call finish."})
                continue
            return
        msgs.append({"role": "assistant", "content": msg.content or "", "tool_calls": [
            {"id": tc.id, "type": "function", "function": {"name": tc.function.name, "arguments": tc.function.arguments}} for tc in tcs]})
        done = False
        for tc in tcs:
            calls += 1
            try:
                args = json.loads(tc.function.arguments or "{}")
            except json.JSONDecodeError:
                args = {}
            t = time.perf_counter()
            name = tc.function.name
            if calls > settings.search_max_tool_calls:
                result: object = {"error": "tool budget exhausted; call finish"}
                count = 0
            elif name == "search_items":
                limit = min(int(args.get("limit") or 8), 10)
                srcs = [x for x in (args.get("sources") or []) if x in {"email", "crm", "order", "ticket", "chat", "call", "newsletter"}]
                q = strip_identifiers(str(args.get("query", ""))[:200], sp)
                if not q:
                    res = keep = []
                    result_override = {"error": "the sweep already searched names and ids; describe the person instead"}
                elif args.get("mode") == "keyword":
                    res = keyword_search(q, srcs, limit)
                    keep = res
                else:
                    res = await semantic_search(q, srcs, limit)
                    keep = [r for r in res if r["score"] >= SEM_THRESHOLD]
                for r in keep:
                    found.setdefault(r["item_id"], set()).add("agent_search")
                    if r["score"] > agent_hits.get(r["item_id"], ("", 0.0))[1]:
                        agent_hits[r["item_id"]] = (q, r["score"])
                result, count = (result_override if not q else res), len(res)
                args = {"query": q, "mode": args.get("mode", "semantic"), **({"sources": srcs} if srcs else {})}
            elif name == "get_item":
                iid = str(args.get("item_id", ""))
                it = d.items.get(iid)
                result = {"item_id": iid, "source": it["source"], "title": it["title"], "text": it["text"][:2000]} if it else {"error": "not found"}
                count = 1 if it else 0
                if it:
                    found.setdefault(iid, set()).add("agent_search")
                args = {"item_id": iid}
            else:
                result, count, done = {"ok": True}, 0, True
                args = {"reason": str(args.get("reason", ""))[:200]}
                name = "finish"
            if calls <= settings.search_max_tool_calls or name == "finish":
                await ctx.tool("search", name, args, count, int((time.perf_counter() - t) * 1000))
            msgs.append({"role": "tool", "tool_call_id": tc.id, "content": json.dumps(result, ensure_ascii=False)[:6000]})
        if done:
            return


# ---- classify -----------------------------------------------------------------
CLASSIFY_PROMPT = """Decide how one company record relates to the requester of a GDPR Art. 15 access request.
Requester: {name}. Known facts: {facts}. Identifiers: {ids}.
Other people who must NOT be confused with the requester: {confusables}.
Processing activities: {activities}.
Relations:
- subject = the record is about the requester
- mentions_subject = mainly about something else (or several people) but contains the requester's personal data or refers to them
- other_person = about someone else, including a person with the same name but a contradicting email, city or customer number
- unrelated = not about any identifiable person relevant here
Rules:
- Opinions, nicknames, descriptions and internal notes about the requester ARE personal data.
- A matching name alone is not enough when email, city or customer number contradict.
- A reply in the requester's email thread refers to the requester even without a name.
- Sharing a product, city or topic with the requester is NOT enough. Choose subject/mentions_subject only if the record contains the requester's own identifiers, is in their email thread, or describes them so specifically (e.g. place + their product + their problem) that it can only be them.
- An internal note or chat without a name that describes a customer by the requester's place (district/city) AND one of the
  requester's products or complaints (see Known facts) refers to the requester: mentions_subject, confidence >= 0.8.
- If your rationale says the record is not about the requester, the relation must be other_person or unrelated.
- confidence 0-1. categories from: identity, contact, address, order_history, payment, communication, support_case, marketing_consent, technical_identifiers, internal_note, voice_call, other.
- rationale: at most 25 words. evidence_quote: copy at most 20 words verbatim from the record.
Return JSON only."""


class Classification(BaseModel):  # field order = generation order: reason first, then decide
    rationale: str
    evidence_quote: str
    relation: Literal["subject", "mentions_subject", "other_person", "unrelated"]
    confidence: float = Field(ge=0, le=1)
    categories: list[Category]
    processing_activity_id: str | None


def norm(s: str) -> str:
    return " ".join(s.lower().split())


async def classify_item(sp: SubjectProfile, facts: dict, iid: str, why: str, agent_only: bool = False) -> dict:
    d = directory()
    it = d.items[iid]
    ids = [i.value for i in sp.identifiers if i.kind not in ("ticket_id", "subscriber_id")][:30]
    confs = "; ".join(f"{c.name}, {c.city}, {d.cust[c.crm_id]['email']}, {c.crm_id}" for c in sp.confusables if c.crm_id in d.cust) or "none"
    acts = "; ".join(f"{a['id']} - {a['name']} - {', '.join(a['categories'])}" for a in d.ropa["activities"])
    prompt = CLASSIFY_PROMPT.format(name=sp.display_name, facts=json.dumps(facts, ensure_ascii=False), ids=", ".join(ids),
                                    confusables=confs, activities=acts)
    user = f"Why this record is a candidate: {why}\n\nRecord {iid} ({it['source']}):\n{it['text'][:4000]}"
    try:
        c = await chat_json("classify", [{"role": "system", "content": prompt}, {"role": "user", "content": user}],
                            Classification, max_tokens=300)
    except LLMError as e:  # a failed item never fails the run (NFR-3)
        return {"item_id": iid, "relation": "mentions_subject", "confidence": 0.0, "included": True, "needs_review": True,
                "categories": ["other"], "processing_activity_id": None, "rationale": f"Classification failed ({e}); please review."[:200],
                "evidence_quote": "", "evidence_verified": False, "redaction_count": 0}
    verified = bool(c.evidence_quote.strip()) and norm(c.evidence_quote) in norm(it["text"])
    included = c.relation in ("subject", "mentions_subject") and c.confidence >= settings.include_threshold
    if included and agent_only:  # the code disposes: an indirect reference needs a verbatim anchor
        low = it["text"].lower()
        own = set(sp.crm_ids)
        other = next((o["id"] for o in d.customers if o["id"] not in own and (
            d.full_name(o).lower() in low or o["email"].lower() in low or o["id"].lower() in low)), None)
        districts = {d.cust[x]["district"].lower() for x in sp.crm_ids if x in d.cust}
        if other:
            included, c.relation = False, "other_person"
            c.rationale = f"Names or identifies another customer ({other}). " + c.rationale
        elif not any(re.search(rf"(?<!\w){re.escape(x)}(?!\w)", low) for x in districts):
            included, c.relation = False, "unrelated"
            c.rationale = "No anchor: the record does not mention the requester's place. " + c.rationale
    if included and sp.confusables:  # same-name customer: their address/email/id/orders and none of ours -> not ours
        low = it["text"].casefold()
        mine = [i.value.casefold() for i in sp.identifiers if i.kind != "name" and len(i.value) >= 4]
        for cf in sp.confusables:
            o = d.cust.get(cf.crm_id)
            if not o:
                continue
            theirs = [o["street"], o["email"], o["id"], f"{o['zip']} {o['city']}"] + \
                [x["id"] for x in d.orders if x["customer_id"] == o["id"]]
            hit = next((v for v in theirs if v.casefold() in low), None)
            if hit and not any(v in low for v in mine):
                included, c.relation = False, "other_person"
                c.rationale = f"Contains {hit} of the same-name customer {o['id']} and none of the requester's identifiers. " + c.rationale
                break
    review_t = get_settings().get("review_threshold", settings.review_threshold)
    pa = c.processing_activity_id if c.processing_activity_id in d.activities else None
    return {"item_id": iid, "relation": c.relation, "confidence": round(c.confidence, 3), "included": included,
            "needs_review": included and (c.confidence < review_t or not verified), "categories": c.categories or ["other"],
            "processing_activity_id": pa, "rationale": c.rationale[:300], "evidence_quote": c.evidence_quote[:300],
            "evidence_verified": verified, "redaction_count": 0}


def candidate_reason(iid: str, fb: set[str], hits: dict[str, list[str]], thread_parent: dict[str, str],
                     agent_hits: dict[str, tuple[str, float]]) -> str:
    d = directory()
    if "identifier" in fb:
        return f"contains identifiers {hits.get(iid, [])[:5]}"
    if "thread" in fb:
        p = thread_parent.get(iid)
        return f"same email thread as {p} (\"{snippet(d.items[p]['text'], 120)}\")" if p else "same email thread as a requester email"
    q = agent_hits.get(iid)
    if q:
        return (f"found by the search agent with the description query \"{q[0]}\" (match score {q[1]:.2f}); decide whether the "
                f"record describes the requester (place + product + problem) even though it has no name")
    return "opened by the search agent while looking for indirect references to the requester"


# ---- pipeline -----------------------------------------------------------------
async def run_real(ctx: Ctx) -> None:
    d = directory()
    case = ctx.case
    async with ctx.step("intake") as h:
        if is_letter(case):  # postal request: Nemotron 3.5 Super VL read the scan at intake (cached), show it in the trace
            t0 = time.perf_counter()
            text = await transcribe("letter_S05.png", step="intake_letter")
            await ctx.tool("intake", "read_letter", {"image": "letter_S05.png"}, len(text.splitlines()),
                           int((time.perf_counter() - t0) * 1000))
        if not case.request_profile:
            prof = await extract_profile(case.raw_email)
            case = ctx.case = await asyncio.to_thread(update_case, case.id, request_profile=prof.model_dump())
        rp = RequestProfile(**case.request_profile)
        types = ", ".join(rp.request_types)
        h["summary"] = f"{types.capitalize()} request, {'German' if rp.language == 'de' else 'English'}" + \
            (f", customer no. {', '.join(rp.customer_ids)}" if rp.customer_ids else "")
    async with ctx.step("resolve") as h:
        sp = await resolve(rp)
        for c in sp.confusables:
            await ctx.emit("confusable_excluded", **c.model_dump())
        case = ctx.case = await asyncio.to_thread(update_case, case.id, subject_profile=sp.model_dump())
        h["summary"] = (f"Matched {', '.join(sp.crm_ids)} · {len(sp.identifiers)} identifiers · {len(sp.confusables)} look-alikes excluded"
                        if sp.crm_ids else "No customer record matched")
    async with ctx.step("search") as h:
        t = time.perf_counter()
        hits = sweep([i.model_dump() for i in sp.identifiers]) if sp.crm_ids else {}
        agent_hits: dict[str, tuple[str, float]] = {}
        found: dict[str, set[str]] = {i: {"identifier"} for i in hits}
        await ctx.tool("search", "identifier_sweep", {"identifiers": len(sp.identifiers)}, len(hits), int((time.perf_counter() - t) * 1000))
        t = time.perf_counter()
        thread = expand_threads(set(found))
        parent = {}
        for iid in thread:
            th = d.items[iid]["metadata"].get("thread_id")
            parent[iid] = next((f for f in found if d.items[f]["metadata"].get("thread_id") == th), "")
            found.setdefault(iid, set()).add("thread")
        await ctx.tool("search", "thread_expansion", {"threads": len({d.items[i]['metadata'].get('thread_id') for i in thread})},
                       len(thread), int((time.perf_counter() - t) * 1000))
        if sp.crm_ids and not ctx.options.get("no_agent"):
            await search_agent(ctx, sp, found, agent_hits)
        cands = sorted(found, key=lambda i: (0 if "identifier" in found[i] else 1, i))[:settings.max_candidates]
        ctx.m.candidates = len(cands)
        agent_only = sum(1 for i in cands if found[i] == {"agent_search"})
        h["summary"] = f"{len(cands)} candidates from {len({d.items[i]['source'] for i in cands})} systems ({agent_only} found only by the agent)"
    facts = subject_facts(sp)
    findings: list[dict] = []
    async with ctx.step("classify") as h:
        tasks = [asyncio.create_task(classify_item(sp, facts, i, candidate_reason(i, found[i], hits, parent, agent_hits),
                                                  found[i] == {"agent_search"})) for i in cands]
        for fut in asyncio.as_completed(tasks):
            f = await fut
            f["found_by"] = sorted(found[f["item_id"]], key=["identifier", "thread", "agent_search"].index)
            findings.append(f)
            ctx.m.items_included += f["included"]
            ctx.m.needs_review += f["needs_review"]
            ctx.m.excluded_other_person += f["relation"] == "other_person"
            it = d.items[f["item_id"]]
            await ctx.emit("item_classified", item_id=f["item_id"], source=it["source"], title=it["title"], relation=f["relation"],
                           included=f["included"], confidence=f["confidence"])
            await ctx.emit_metrics(force=False)
        h["summary"] = f"{ctx.m.items_included} included · {ctx.m.needs_review} to review · {ctx.m.excluded_other_person} other person"
    spans: list[dict] = []
    async with ctx.step("redact") as h:
        included = [f for f in findings if f["included"]]
        dropped = 0
        tasks = [asyncio.create_task(redact_item(case, d.items[f["item_id"]])) for f in included]
        by_item: dict[str, list[dict]] = {}
        for fut in asyncio.as_completed(tasks):
            sps, dr = await fut
            dropped += max(dr, 0)
            if sps:
                by_item[sps[0]["item_id"]] = sps
            ctx.m.redactions = sum(1 for lst in by_item.values() for s in lst if s["action"] == "redact")
            await ctx.emit_metrics(force=False)
        order = sorted(by_item, key=lambda i: (d.items[i]["timestamp"], i))
        lang = rp.language
        by_item = assign_replacements(by_item, order, lang, get_settings()["employee_names"])
        for iid in order:
            for s in by_item[iid]:
                spans.append(s)
                if s["action"] == "redact":
                    await ctx.emit("redaction", item_id=iid, kind=s["kind"], replacement=s["replacement"])
        ctx.m.redactions = sum(1 for s in spans if s["action"] == "redact")
        for f in findings:
            f["redaction_count"] = sum(1 for s in by_item.get(f["item_id"], []) if s["action"] == "redact")
        imgs = [f for f in findings if f["included"] and d.items[f["item_id"]]["metadata"].get("image")]
        for f in imgs:  # Nemotron 3.5 Super VL places the redactions on the image itself
            it, t0 = d.items[f["item_id"]], time.perf_counter()
            try:
                boxes, missing = await image_redaction(it, by_item.get(f["item_id"], []))
            except Exception as e:  # never ship an unredacted image silently
                boxes, missing = [], [f"vision error: {type(e).__name__}"]
            await ctx.tool("redact", "read_image", {"item_id": f["item_id"]}, len(boxes), int((time.perf_counter() - t0) * 1000))
            if missing:
                f["needs_review"] = True
                await ctx.emit("log", level="warn", message=f"{f['item_id']}: could not place {len(missing)} redaction(s) on the image; flagged for review")
        await asyncio.to_thread(save_results, ctx, findings, spans)
        if dropped:
            await ctx.emit("log", level="info", message=f"{dropped} LLM span proposals could not be aligned and were dropped")
        h["summary"] = f"{ctx.m.redactions} third-party values redacted in {sum(1 for f in findings if f['redaction_count'])} records"
    async with ctx.step("compose") as h:
        fs = [m.Finding(run_id=ctx.run_id, case_id=case.id, **f) for f in findings]
        summ = await summaries(fs, rp.language)
        with session() as db:
            case = ctx.case = db.get(m.Case, case.id)
        pkg = await asyncio.to_thread(build_package, case, ctx.run_id, summ)
        h["summary"] = f"Letter ({pkg['language']}) + English preview · {sum(len(s['entries']) for s in pkg['data_copy'])} records in the data copy"
    async with ctx.step("verify") as h:
        if ctx.options.get("judge", True) and not ctx.options.get("eval"):
            from app.pipeline.judge import judge_package
            pkg = await judge_package(case, ctx.run_id)
        qa = pkg["qa"]
        leak = next(c for c in qa["checks"] if c["id"] == "leak_check")
        h["summary"] = f"{'QA passed' if qa['passed'] else 'QA failed'} · {leak['detail'].split(':')[0]}"
