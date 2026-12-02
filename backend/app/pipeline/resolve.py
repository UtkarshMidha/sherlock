"""Identity resolution (PRD §9.2)."""

import json
import unicodedata

from pydantic import BaseModel
from rapidfuzz import fuzz

from app.llm.client import LLMError, chat_json
from app.schemas import Confusable, Identifier, RequestProfile, SubjectProfile
from app.sources.directory import digits, directory

PROMPT = """Which customer record(s) belong to the requester of a GDPR access request?
Rules:
- Exact email and customer number beat names.
- Two people can share a name: a different city, email or customer number means a different person.
- Return {"crm_ids": [...], "rationale": "..."} with only the ids of records that belong to the requester (may be empty)."""


class Adjudication(BaseModel):
    crm_ids: list[str]
    rationale: str


def fold(s: str) -> str:
    s = s.replace("ä", "ae").replace("ö", "oe").replace("ü", "ue").replace("ß", "ss").replace("ı", "i")
    return unicodedata.normalize("NFKD", s).encode("ascii", "ignore").decode().lower()


def name_sim(a: str, b: str) -> float:
    return fuzz.token_sort_ratio(fold(a), fold(b))


def score(c: dict, p: RequestProfile) -> tuple[float, str]:
    d = directory()
    emails = {e.lower() for e in p.emails}
    if c["email"].lower() in emails:
        return 1.0, f"email {c['email']} matches"
    if c["id"] in p.customer_ids:
        return 0.95, f"customer number {c['id']} matches"
    if any(digits(c["phone"]) == digits(ph) for ph in p.phones if digits(ph)):
        return 0.8, "phone matches"
    if p.requester_name and name_sim(d.full_name(c), p.requester_name) >= 90:
        if p.postal_address and c["city"].lower() in p.postal_address.lower():
            return 0.5, "name and city match"
        return 0.3, "name matches"
    return 0.0, ""


def candidates(p: RequestProfile) -> list[tuple[dict, float, str]]:
    out = [(c, *score(c, p)) for c in directory().customers]
    return sorted([x for x in out if x[1] > 0], key=lambda x: -x[1])


def build_profile(crm_ids: list[str], rationale: str) -> SubjectProfile:
    d = directory()
    ids: list[Identifier] = []
    seen = set()

    def add(kind, value, source):
        if value and (kind, value) not in seen:
            seen.add((kind, value))
            ids.append(Identifier(kind=kind, value=value, source=source))

    custs = [d.cust[i] for i in crm_ids if i in d.cust]
    for c in custs:
        src = f"crm_{c['id']}"
        add("name", d.full_name(c), src)
        add("name", f"Frau {c['last']}", src)
        add("name", f"Herr {c['last']}", src)
        add("email", c["email"], src)
        add("phone", c["phone"], src)
        add("address", f"{c['street']}, {c['zip']} {c['city']}", src)
        add("customer_id", c["id"], src)
        for o in d.orders:
            if o["customer_id"] == c["id"]:
                add("order_id", o["id"], f"order_{o['id']}")
        for t in d.tickets:
            if t.get("customer_id") == c["id"]:
                add("ticket_id", t["id"], f"ticket_{t['id']}")
        for n in d.newsletter:
            if n["email"].lower() == c["email"].lower():
                add("subscriber_id", n["id"], f"newsletter_{n['id']}")
                add("ip", n["ip"], f"newsletter_{n['id']}")
    confusables = []
    for c in custs:
        for o in d.customers:
            if o["id"] in crm_ids:
                continue
            same_init = o["last"] == c["last"] and o["first"][:1] == c["first"][:1]
            sim = name_sim(d.full_name(o), d.full_name(c))
            if sim < 85 and not same_init:
                continue
            if d.full_name(o) == d.full_name(c):
                reason = f"Same name, different city ({o['city']}) and email"
            elif sim >= 85:
                reason = f"Similar name ({d.full_name(o)}), different city ({o['city']}) and email"
            else:
                reason = f"Same last name and initial ({d.full_name(o)}), different email and customer no."
            confusables.append(Confusable(crm_id=o["id"], name=d.full_name(o), city=o["city"], reason=reason))
    first = custs[0] if custs else None
    return SubjectProfile(crm_ids=crm_ids, display_name=d.full_name(first) if first else "", city=first["city"] if first else None,
                          identifiers=ids, confusables=confusables, resolution_rationale=rationale)


async def resolve(p: RequestProfile) -> SubjectProfile:
    cands = candidates(p)
    strong = [c for c in cands if c[1] >= 0.8]
    if len(strong) == 1:
        c, sc, why = strong[0]
        return build_profile([c["id"]], f"Matched {c['id']}: {why} (score {sc:.2f}).")
    if not cands:
        return build_profile([], "No customer record matches the request.")
    d = directory()
    listing = [{"crm_id": c["id"], "name": d.full_name(c), "email": c["email"], "city": c["city"], "phone": c["phone"],
                "score": sc, "signal": why} for c, sc, why in cands[:8]]
    try:
        a = await chat_json("resolve", [{"role": "system", "content": PROMPT},
                                        {"role": "user", "content": f"Request: {p.model_dump_json()}\nCandidates: {json.dumps(listing, ensure_ascii=False)}"}],
                            Adjudication, max_tokens=300)
        ids = [i for i in a.crm_ids if i in d.cust]
        return build_profile(ids, a.rationale)
    except LLMError:
        c, sc, why = cands[0]
        return build_profile([c["id"]] if sc >= 0.5 else [], f"Fallback: best candidate {c['id']} ({why}).")
