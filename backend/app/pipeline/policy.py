"""Redaction policy (PRD §9.5 step 5-6): replacement labels and the redacted text."""

from app.legal.texts import DEPT_EN, KIND_LABEL
from app.sources.directory import directory

PERSON_KINDS = {"third_party_person"}


def assign_replacements(spans_by_item: dict[str, list[dict]], item_order: list[str], lang: str,
                        employee_names: str = "role") -> dict[str, list[dict]]:
    """Set `replacement` on every redact span. Person numbering is stable per package, by first appearance
    (items in timestamp order, then offset). employee policy: role | keep (span dropped) | redact."""
    labels = KIND_LABEL[lang]
    numbers: dict[str, int] = {}
    emp = directory().employee_by_name
    out: dict[str, list[dict]] = {}
    for iid in item_order:
        kept = []
        for sp in sorted(spans_by_item.get(iid, []), key=lambda x: x["start"]):
            if sp["action"] != "redact":
                sp["replacement"] = None
            elif sp["kind"] in PERSON_KINDS:
                key = " ".join(sp["text"].lower().split())
                numbers.setdefault(key, len(numbers) + 1)
                sp["replacement"] = labels["person"].format(n=numbers[key])
            elif sp["kind"] == "employee":
                if employee_names == "keep" and sp["origin"] != "reviewer":
                    continue
                e = emp.get(sp["text"])
                if employee_names == "role" and e:
                    dept = e["department"] if lang == "de" else DEPT_EN.get(e["department"], e["department"])
                    sp["replacement"] = labels["employee_role"].format(dept=dept)
                else:
                    sp["replacement"] = labels["employee"]
            elif sp["kind"] == "subject_data":
                sp["action"], sp["replacement"] = "keep", None
            else:
                sp["replacement"] = labels.get(sp["kind"], labels["other_identifier"])
            kept.append(sp)
        out[iid] = kept
    return out


def redacted_text(text: str, spans: list[dict]) -> str:
    parts, pos = [], 0
    for sp in sorted(spans, key=lambda x: x["start"]):
        if sp["action"] != "redact" or sp["start"] < pos:
            continue
        parts += [text[pos:sp["start"]], sp["replacement"] or "[redacted]"]
        pos = sp["end"]
    parts.append(text[pos:])
    return "".join(parts)
