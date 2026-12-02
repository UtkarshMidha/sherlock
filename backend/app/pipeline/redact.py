"""Span-level redaction (PRD §9.5): the LLM proposes, the code disposes."""

import re

from pydantic import BaseModel
from rapidfuzz import fuzz

from app import models as m
from app.db import session
from app.llm.client import LLMError, chat_json
from app.schemas import SpanKind
from app.sources.directory import directory

PROMPT = """List all personal data in the record that belongs to anyone OTHER than the requester.
Requester identifiers (never list these): {protected}
Company staff directory (name -> department): {staff}
Kinds: third_party_person (a person's name, also first names only), employee, email, phone, iban, address, customer_id, other_identifier.
Every other named person counts: neighbours, relatives, couriers and external technicians (the person's name only, never a business name), and names in
signatures, including abbreviated forms like "K. Becker". Do not list company or department mailboxes, product names,
cities alone or dates.
Copy each value exactly as written in the record. Return {{"spans": [{{"text": "...", "kind": "..."}}]}} (empty list if none)."""

COMPANY_DOMAINS = ("kesselberg-home.example", "paketdienst.example")
RE_EMAIL = re.compile(r"[\w.+-]+@[\w-]+(?:\.[\w-]+)+")
RE_PHONE = re.compile(r"\+49[\d ]{8,16}\d")
RE_IBAN = re.compile(r"\bDE\d{2}(?: ?\d{4}){4} ?\d{2}\b")
RE_ADDRESS = re.compile(r"\b[A-ZÄÖÜ][\wäöüß.-]*(?: [A-ZÄÖÜa-zäöüß][\wäöüß.-]*){0,3} \d{1,4}[a-z]?, \d{5} [A-ZÄÖÜ][\wäöüß]+(?: am Main)?")


class Proposal(BaseModel):
    text: str
    kind: SpanKind


class Proposals(BaseModel):
    spans: list[Proposal]


def _stoplist() -> set[str]:
    d = directory()
    words = set()
    for c in d.customers:
        words |= {c["city"].lower(), c["district"].lower()}
    for o in d.orders:
        for _, p, _ in o["lines"]:
            words.add(p.lower())
            words |= {w.lower() for w in p.split() if len(w) > 3}
    words |= {e["department"].lower() for e in d.employees}
    words |= {d.company["name"].lower(), "kesselberg", "kesselberg home"}
    return words


STOP: set[str] | None = None


def plausible(p: "Proposal") -> bool:
    """The code disposes: reject LLM proposals that cannot be third-party personal data of their kind."""
    global STOP
    if STOP is None:
        STOP = _stoplist()
    t = p.text.strip()
    if len(t) < 2 or t.lower() in STOP:
        return False
    if p.kind in ("other_identifier", "customer_id", "iban", "phone") and not any(ch.isdigit() for ch in t):
        return False
    if p.kind == "email" and ("@" not in t or t.lower().endswith(COMPANY_DOMAINS)):
        return False
    if p.kind in ("third_party_person", "employee") and (not t[0].isupper() or any(ch.isdigit() for ch in t)):
        return False
    return True


def iban_ok(s: str) -> bool:
    s = s.replace(" ", "")
    num = "".join(str(int(c, 36)) for c in s[4:] + s[:4])
    return int(num) % 97 == 1


def _occurrences(text: str, value: str, ci: bool = True):
    if not value:
        return
    flags = re.IGNORECASE if ci else 0
    for mt in re.finditer(rf"(?<!\w){re.escape(value)}(?!\w)", text, flags):
        yield mt.start(), mt.end()


def align(text: str, value: str) -> list[tuple[int, int]]:
    """exact -> case-insensitive -> fuzzy window (partial_ratio >= 92)."""
    hits = [(i.start(), i.end()) for i in re.finditer(re.escape(value), text)]
    if hits:
        return hits
    hits = [(i.start(), i.end()) for i in re.finditer(re.escape(value), text, re.IGNORECASE)]
    if hits:
        return hits
    if len(value) < 5:
        return []
    r = fuzz.partial_ratio_alignment(value, text)
    if r and r.score >= 92:
        return [(r.dest_start, r.dest_end)]
    return []


def protected_values(case: m.Case) -> list[str]:
    sp = case.subject_profile or {}
    vals = [i["value"] for i in sp.get("identifiers") or []]
    d = directory()
    for cid in sp.get("crm_ids") or []:
        c = d.cust.get(cid)
        if c:
            vals += [c["district"], f"{c['street']}, {c['zip']} {c['city']} ({c['district']})"]
    rp = case.request_profile or {}
    vals += [v for v in [rp.get("requester_name"), rp.get("postal_address")] if v]
    vals += rp.get("emails") or []
    return sorted({v for v in vals if v and len(v) >= 3}, key=len, reverse=True)


def deterministic(case: m.Case, text: str) -> tuple[list[dict], list[dict]]:
    """Returns (subject spans, redact candidates) without the LLM."""
    d = directory()
    own_ids = set((case.subject_profile or {}).get("crm_ids") or [])
    subject = []
    for v in protected_values(case):
        for s, e in _occurrences(text, v):
            subject.append({"start": s, "end": e, "kind": "subject_data", "origin": "subject"})
    cands = []
    for mt in RE_EMAIL.finditer(text):
        if not mt.group().lower().endswith(COMPANY_DOMAINS):
            cands.append({"start": mt.start(), "end": mt.end(), "kind": "email", "origin": "regex"})
    for mt in RE_PHONE.finditer(text):
        cands.append({"start": mt.start(), "end": mt.end(), "kind": "phone", "origin": "regex"})
    for mt in RE_IBAN.finditer(text):
        if iban_ok(mt.group()):
            cands.append({"start": mt.start(), "end": mt.end(), "kind": "iban", "origin": "regex"})
    for mt in RE_ADDRESS.finditer(text):
        cands.append({"start": mt.start(), "end": mt.end(), "kind": "address", "origin": "regex"})
    own_orders = {o["id"] for o in d.orders if o["customer_id"] in own_ids}
    for c in d.customers:
        if c["id"] in own_ids:
            continue
        for v, k in [(d.full_name(c), "third_party_person"), (c["email"], "email"), (c["phone"], "phone"), (c["id"], "customer_id")]:
            for s, e in _occurrences(text, v, ci=k != "third_party_person"):
                cands.append({"start": s, "end": e, "kind": k, "origin": "directory"})
    for o in d.orders:
        if o["customer_id"] not in own_ids and o["id"] not in own_orders:
            for s, e in _occurrences(text, o["id"], ci=False):
                cands.append({"start": s, "end": e, "kind": "other_identifier", "origin": "directory"})
    for emp in d.employees:
        for v in (emp["name"], emp["email"]):
            for s, e in _occurrences(text, v, ci=False):
                cands.append({"start": s, "end": e, "kind": "employee" if v == emp["name"] else "email", "origin": "directory"})
    return subject, cands


def finalize(item_id: str, text: str, subject: list[dict], cands: list[dict]) -> list[dict]:
    """Drop candidates overlapping the protected set, merge overlaps (longer wins), employee names -> employee."""
    emp = directory().employee_by_name
    subject = _merge(subject)
    prot = [(s["start"], s["end"]) for s in subject]
    kept = [c for c in cands if not any(c["start"] < pe and ps < c["end"] for ps, pe in prot)]
    for c in kept:
        if text[c["start"]:c["end"]] in emp:
            c["kind"] = "employee"
    out = [{**s, "action": "keep"} for s in subject] + [{**c, "action": "redact"} for c in _merge(kept)]
    out.sort(key=lambda x: x["start"])
    return [{"id": f"{item_id}.s{n}", "item_id": item_id, "start": s["start"], "end": s["end"], "text": text[s["start"]:s["end"]],
             "kind": s["kind"], "action": s["action"], "replacement": None, "origin": s["origin"]} for n, s in enumerate(out, 1)]


def _merge(spans: list[dict]) -> list[dict]:
    order = {"directory": 0, "regex": 1, "llm": 2, "subject": 0}
    spans = sorted(spans, key=lambda x: (-(x["end"] - x["start"]), order.get(x["origin"], 3), x["start"]))
    out: list[dict] = []
    for s in spans:
        if not any(s["start"] < o["end"] and o["start"] < s["end"] for o in out):
            out.append(s)
    return sorted(out, key=lambda x: x["start"])


async def redact_item(case: m.Case, item: dict) -> tuple[list[dict], int]:
    """Returns (spans, dropped LLM proposals)."""
    text = item["text"]
    subject, cands = deterministic(case, text)
    dropped = 0
    staff = {e["name"]: e["department"] for e in directory().employees}
    try:
        props = await chat_json("spans", [
            {"role": "system", "content": PROMPT.format(protected=", ".join(protected_values(case)[:30]), staff=staff)},
            {"role": "user", "content": text[:6000]}], Proposals, max_tokens=600)
        for p in props.spans:
            if p.kind == "subject_data" or not plausible(p):
                dropped += 1
                continue
            locs = align(text, p.text.strip())
            dropped += not locs
            for s, e in locs:
                cands.append({"start": s, "end": e, "kind": p.kind, "origin": "llm"})
    except LLMError:
        dropped = -1  # LLM unavailable: deterministic spans only
    own = [v.casefold() for v in protected_values(case) if len(v) >= 4]
    keep = []
    for c in cands:  # the code disposes: never black out a fragment of the requester's own data ("22767 Hamburg")
        t = text[c["start"]:c["end"]].casefold()
        if not (c["origin"] == "llm" and any(t in v for v in own)):
            keep.append(c)
    cands = keep + abbreviations(text, keep)
    return finalize(item["item_id"], text, subject, cands), dropped


def abbreviations(text: str, cands: list[dict]) -> list[dict]:
    """A redacted "Klaus Becker" also hides "K. Becker" (signatures, delivery notes) in the same record."""
    out = []
    for c in cands:
        parts = text[c["start"]:c["end"]].split()
        if c["kind"] == "third_party_person" and len(parts) == 2 and parts[0][:1].isupper():
            for mt in re.finditer(rf"(?<!\w){re.escape(parts[0][0])}\. ?{re.escape(parts[1])}(?!\w)", text):
                out.append({"start": mt.start(), "end": mt.end(), "kind": c["kind"], "origin": c["origin"]})
    return out


def ensure_spans(case: m.Case, run_id: str, item_id: str) -> None:
    """A reviewer included an item that was never redacted: add deterministic spans so nothing leaks."""
    with session() as db:
        have = db.exec(m.Span.__table__.select().where(m.Span.run_id == run_id, m.Span.item_id == item_id)).first()
        if have:
            return
        it = directory().items[item_id]
        subject, cands = deterministic(case, it["text"])
        for sp in finalize(item_id, it["text"], subject, cands):
            db.add(m.Span(run_id=run_id, case_id=case.id, **sp))
        db.commit()
