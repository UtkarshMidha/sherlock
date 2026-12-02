"""QA checks (PRD §9.7)."""

import re
from datetime import UTC, datetime

from dateutil.parser import isoparse

from app.sources.directory import digits, directory

LABELS = {"leak_check": "No third-party data in the package", "completeness": "All Art. 15 elements present",
          "deadline": "Deadline (Art. 12(3))", "review_resolved": "All flagged records reviewed",
          "judge": "Independent review (gpt-oss-120b)"}


def package_texts(pkg: dict) -> list[str]:
    out = []
    for key in ("letter", "letter_en"):
        if pkg.get(key):
            out.append("\n".join(pkg[key].values()))
    out += [e["excerpt_redacted"] for s in pkg["data_copy"] for e in s["entries"]]
    return out


def leak_hits(case, pkg: dict, sp_dicts: dict[str, list[dict]], employee_policy: str) -> list[str]:
    d = directory()
    sp = case.subject_profile or {}
    own = set(sp.get("crm_ids") or [])
    own_names = {d.full_name(d.cust[i]) for i in own if i in d.cust} | {sp.get("display_name") or ""}
    own_values = {i["value"] for i in sp.get("identifiers") or []}
    texts = package_texts(pkg)
    blob = "\n".join(texts)
    digit_lines = [digits(line) for line in blob.splitlines()]
    hits = []

    def word_in(v: str) -> bool:
        return re.search(rf"(?<!\w){re.escape(v)}(?!\w)", blob) is not None

    for c in d.customers:
        if c["id"] in own:
            continue
        name = d.full_name(c)
        if c["email"] in blob:
            hits.append(f"email of {c['id']}")
        if word_in(c["id"]):
            hits.append(f"customer no. {c['id']}")
        if name not in own_names and word_in(name):
            hits.append(f"name of {c['id']}")
        ph = digits(c["phone"])
        if ph not in {digits(v) for v in own_values} and any(ph in line for line in digit_lines):
            hits.append(f"phone of {c['id']}")
    if employee_policy != "keep":
        for e in d.employees:
            if word_in(e["name"]):
                hits.append(f"employee name {e['name']}")
            if e["email"] in blob:
                hits.append(f"employee email {e['email']}")
    for lst in sp_dicts.values():
        for s in lst:
            if s["action"] == "redact" and s["text"] not in own_values and word_in(s["text"]):
                hits.append(f"redacted text visible ({s['id']})")
    return list(dict.fromkeys(hits))


def run_checks(case, pkg: dict, findings, sp_dicts, employee_policy: str, judge: dict | None = None) -> dict:
    checks = []
    hits = leak_hits(case, pkg, sp_dicts, employee_policy)
    checks.append(("leak_check", "fail" if hits else "pass",
                   f"{len(hits)} leak(s): " + "; ".join(hits[:8]) if hits else "0 leaks: no other customer, staff member or redacted value is visible"))
    a = pkg["art15"]
    missing = [k for k in ("confirmation", "purposes", "categories", "recipients", "retention", "rights", "complaint",
                           "sources", "automated_decisions") if not a.get(k)]
    if not pkg["data_copy"]:
        missing.append("data_copy")
    checks.append(("completeness", "fail" if missing else "pass",
                   "Missing: " + ", ".join(missing) if missing else "Art. 15(1)(a)-(h), (2) and the data copy (3) are present"))
    left = (isoparse(case.due_at) - datetime.now(UTC)).total_seconds() / 86400
    checks.append(("deadline", "fail" if left < 0 else "warn" if left <= 7 else "pass",
                   f"Due {case.due_at[:10]} ({int(left)} days left)" if left >= 0 else f"Overdue since {case.due_at[:10]}"))
    open_ = sum(1 for f in findings if f.included and f.needs_review)
    checks.append(("review_resolved", "warn" if open_ else "pass",
                   f"{open_} included record(s) still marked for review" if open_ else "No open review flags"))
    if judge:
        checks.append(("judge", judge["status"], judge["detail"]))
    else:
        checks.append(("judge", "skipped", "Judge not run"))
    return {"passed": all(st != "fail" for _, st, _ in checks),
            "checks": [{"id": i, "label": LABELS[i], "status": st, "detail": det} for i, st, det in checks]}
