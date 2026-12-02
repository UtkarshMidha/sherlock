"""Deterministic search (PRD §9.3 steps 1-2): identifier sweep and thread expansion."""

import re

from app.sources.directory import digits, directory


def sweep(identifiers: list[dict]) -> dict[str, list[str]]:
    """item_id -> identifier values that matched (case-insensitive substring; phones digit-normalised)."""
    items = directory().items.values()
    lowered = [(it["item_id"], it["text"].lower(), digits(it["text"])) for it in items]
    hits: dict[str, list[str]] = {}
    for ident in identifiers:
        v = ident["value"]
        if ident["kind"] == "phone":
            dv = digits(v)
            matched = [iid for iid, _, dt in lowered if dv and dv in dt]
        else:
            pat = re.compile(rf"(?<!\w){re.escape(v.lower())}(?!\w)")
            matched = [iid for iid, lt, _ in lowered if pat.search(lt)]
        for iid in matched:
            hits.setdefault(iid, []).append(v)
    return hits


def expand_threads(item_ids: set[str]) -> set[str]:
    d = directory()
    threads = {d.items[i]["metadata"].get("thread_id") for i in item_ids if i.startswith("email_")} - {None, ""}
    return {iid for iid, it in d.items.items()
            if it["source"] == "email" and it["metadata"].get("thread_id") in threads and iid not in item_ids}
