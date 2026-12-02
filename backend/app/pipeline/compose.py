"""Compose the Art. 15 package (PRD §9.6) from findings, spans, RoPA and templates."""

import asyncio
from collections import Counter

from pydantic import BaseModel
from sqlalchemy import text as sql
from sqlmodel import select

from app import models as m
from app.db import now_iso, session
from app.legal.texts import CATEGORY_LABEL, CATEGORY_ORDER, COMPLAINT, CONFIRMATION, NO_AUTOMATED, RIGHTS
from app.llm.client import LLMError, chat_json
from app.pipeline.policy import assign_replacements, redacted_text
from app.sources.directory import directory

EU = {"AT", "BE", "BG", "HR", "CY", "CZ", "DK", "EE", "FI", "FR", "DE", "GR", "HU", "IE", "IT", "LV", "LT", "LU", "MT",
      "NL", "PL", "PT", "RO", "SK", "SI", "ES", "SE", "IS", "LI", "NO"}

SUMMARY_PROMPT = """Write one friendly paragraph (max 120 words) in {language} for a GDPR access response, summarising which
kinds of data the company holds and from which areas, using only these facts: {facts}.
No names, no legal advice. Return {{"paragraph": "..."}}."""


def get_settings() -> dict:
    with session() as db:
        row = db.get(m.SettingsRow, 1)
    return {"employee_names": "role", "review_threshold": 0.8, **((row.json_ if row else None) or {})}


def load_state(run_id: str) -> tuple[list[m.Finding], dict[str, list[m.Span]]]:
    with session() as db:
        fs = list(db.exec(select(m.Finding).where(m.Finding.run_id == run_id)))
        sps = list(db.exec(select(m.Span).where(m.Span.run_id == run_id)))
    by_item: dict[str, list[m.Span]] = {}
    for sp in sps:
        by_item.setdefault(sp.item_id, []).append(sp)
    return fs, by_item


def category_counts(findings) -> Counter:
    return Counter(c for f in findings if f.included for c in (f.categories or []))


def _facts(findings, lang) -> str:
    cc = category_counts(findings)
    return ", ".join(f"{CATEGORY_LABEL[lang][c]}: {n}" for c, n in cc.most_common())


class Paragraph(BaseModel):
    paragraph: str


async def _summary(findings, lg: str) -> str:
    try:
        r = await chat_json("summary", [{"role": "user", "content": SUMMARY_PROMPT.format(
            language="German" if lg == "de" else "English", facts=_facts(findings, lg))}], Paragraph, max_tokens=400)
        return r.paragraph.strip()
    except LLMError:
        return template_summary(findings, lg)


async def summaries(findings, lang: str) -> dict[str, str]:
    langs = list(dict.fromkeys([lang, "en"]))
    return dict(zip(langs, await asyncio.gather(*(_summary(findings, lg) for lg in langs)), strict=True))


def template_summary(findings, lang: str) -> str:
    n = sum(1 for f in findings if f.included)
    facts = _facts(findings, lang)
    if lang == "de":
        return f"Wir haben in unseren Systemen {n} Datensätze zu Ihrer Person gefunden. Sie betreffen: {facts}."
    return f"We found {n} records about you in our systems. They cover: {facts}."


def _letter(lang: str, name: str, received: str, summary: str, n_items: int, n_red: int) -> dict:
    co = directory().company
    date = received[:10]
    if lang == "de":
        return {"subject": f"Ihre Auskunftsanfrage nach Art. 15 DSGVO vom {date}",
                "salutation": f"Guten Tag {name},",
                "body_markdown": (
                    f"vielen Dank für Ihre Anfrage. {CONFIRMATION['de']}\n\n{summary}\n\n"
                    f"Nachfolgend erhalten Sie die Informationen nach Art. 15 Abs. 1 lit. a bis h DSGVO sowie eine Kopie "
                    f"Ihrer Daten ({n_items} Datensätze, Art. 15 Abs. 3 DSGVO). Die erste Kopie ist unentgeltlich.\n\n"
                    f"**Hinweis zu Schwärzungen:** Zum Schutz der Rechte und Freiheiten anderer Personen (Art. 15 Abs. 4 DSGVO) "
                    f"haben wir personenbezogene Daten Dritter an {n_red} Stellen geschwärzt."),
                "closing": f"Mit freundlichen Grüßen\nDatenschutz · {co['name']}\n{co['dpo_email']}"}
    return {"subject": f"Your access request under Art. 15 GDPR of {date}",
            "salutation": f"Dear {name},",
            "body_markdown": (
                f"thank you for your request. {CONFIRMATION['en']}\n\n{summary}\n\n"
                f"Below you will find the information under Art. 15(1)(a) to (h) GDPR and a copy of your data "
                f"({n_items} records, Art. 15(3) GDPR). The first copy is free of charge.\n\n"
                f"**Note on redactions:** To protect the rights and freedoms of others (Art. 15(4) GDPR), we have redacted "
                f"personal data of third parties in {n_red} places."),
            "closing": f"Kind regards\nData protection · {co['name']}\n{co['dpo_email']}"}


def art15(findings, lang: str) -> dict:
    d = directory()
    acts = [d.activities[a] for a in dict.fromkeys(f.processing_activity_id for f in findings if f.included)
            if a in d.activities] or [d.activities["PA-01"]]
    acts.sort(key=lambda a: a["id"])
    cc = category_counts(findings)
    recips, seen = [], set()
    for a in acts:
        for r in a.get("recipients") or []:
            if r["name"] not in seen:
                seen.add(r["name"])
                recips.append({"name": r["name"], "role": r["role"], "country": r["country"], "safeguard": r.get("safeguard")})
    transfers = [f"{r['name']} ({r['country']}): {r['safeguard'] or '-'}" for r in recips if r["country"] not in EU]
    auth = d.company["supervisory_authority" if lang == "de" else "supervisory_authority_en"]
    pa05 = next((a for a in acts if a["id"] == "PA-05"), None)
    return {
        "confirmation": CONFIRMATION[lang],
        "purposes": [{"activity_id": a["id"], "name": a["name"], "purpose": a["purpose"], "legal_basis": a["legal_basis"]} for a in acts],
        "categories": [{"category": c, "label": CATEGORY_LABEL[lang][c], "item_count": cc[c]} for c in CATEGORY_ORDER if cc[c]],
        "recipients": recips,
        "retention": [{"activity_id": a["id"], "name": a["name"], "period": a["retention"]} for a in acts],
        "rights": RIGHTS[lang],
        "complaint": COMPLAINT[lang].format(authority=auth),
        "sources": list(dict.fromkeys(a["source"] for a in acts)),
        "automated_decisions": pa05["automated_decision"] if pa05 else NO_AUTOMATED[lang],
        "transfers": "; ".join(transfers) if transfers else None,
    }


def build_package(case: m.Case, run_id: str, summary: dict[str, str] | None = None) -> dict:
    """Recompute replacements, compose, run QA, persist. Returns the Package dict."""
    from app.pipeline.verify import run_checks
    d = directory()
    lang = (case.request_profile or {}).get("language") or "de"
    findings, spans = load_state(run_id)
    included = sorted([f for f in findings if f.included], key=lambda f: (d.items[f.item_id]["timestamp"], f.item_id))
    order = [f.item_id for f in included]
    pol = get_settings()["employee_names"]
    sp_dicts = {iid: [sp.model_dump() for sp in spans.get(iid, [])] for iid in order}
    sp_dicts = assign_replacements(sp_dicts, order, lang, pol)
    upd_spans = [{"r": sp["replacement"], "run": run_id, "id": sp["id"]} for lst in sp_dicts.values() for sp in lst]
    upd_f = [{"n": sum(1 for sp in sp_dicts[f.item_id] if sp["action"] == "redact"), "run": run_id, "id": f.item_id}
             for f in included]
    with session() as db:  # persist recomputed labels + counts in two bulk statements
        if upd_spans:
            db.exec(sql("update spans set replacement = :r where run_id = :run and id = :id"), params=upd_spans)
        if upd_f:
            db.exec(sql("update findings set redaction_count = :n where run_id = :run and item_id = :id"), params=upd_f)
        db.commit()
    for f in included:
        f.redaction_count = next(u["n"] for u in upd_f if u["id"] == f.item_id)
    prev = judge = None
    with session() as db:
        row = db.get(m.PackageRow, case.id)
        if row and row.run_id == run_id:
            prev = (row.json_ or {}).get("_summary")
            judge = (row.json_ or {}).get("_judge")
    summary = summary or prev or {lg: template_summary(findings, lg) for lg in (lang, "en")}
    sections: dict[str, list] = {}
    red_log = []
    for f in included:
        it = d.items[f.item_id]
        lst = sp_dicts[f.item_id]
        cat = (f.categories or ["other"])[0]
        sections.setdefault(cat, []).append({"item_id": f.item_id, "source": it["source"], "title": it["title"],
                                             "timestamp": it["timestamp"], "excerpt_redacted": redacted_text(it["text"], lst)[:4000]})
        red_log += [{"item_id": f.item_id, "span_id": sp["id"], "kind": sp["kind"], "replacement": sp["replacement"]}
                    for sp in lst if sp["action"] == "redact"]
    name = (case.subject_profile or {}).get("display_name") or (case.request_profile or {}).get("requester_name") or ""
    pkg = {
        "case_id": case.id, "run_id": run_id, "language": lang, "generated_at": now_iso(),
        "letter": _letter(lang, name, case.received_at, summary.get(lang) or template_summary(findings, lang), len(included), len(red_log)),
        "letter_en": None if lang == "en" else _letter("en", name, case.received_at, summary.get("en") or template_summary(findings, "en"),
                                                       len(included), len(red_log)),
        "art15": art15(findings, lang),
        "data_copy": [{"category": c, "label": CATEGORY_LABEL[lang][c], "entries": sections[c]} for c in CATEGORY_ORDER if c in sections],
        "redaction_log": red_log,
    }
    pkg["qa"] = run_checks(case, pkg, findings, sp_dicts, pol, judge)
    with session() as db:
        row = db.get(m.PackageRow, case.id) or m.PackageRow(case_id=case.id, run_id=run_id, generated_at=pkg["generated_at"])
        row.run_id, row.json_, row.dirty, row.generated_at = run_id, {**pkg, "_summary": summary, "_judge": judge}, False, pkg["generated_at"]
        db.add(row)
        db.commit()
    return pkg
