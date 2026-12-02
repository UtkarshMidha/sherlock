"""Reference data loaded into memory at startup (PRD §11): CRM, employees, orders, tickets, newsletter,
RoPA, company, request emails, items and eval labels."""

import json
import re
from functools import cache

import yaml

from app.config import DATA_DIR

DEMO = DATA_DIR / "demo"


def _j(name: str):
    return json.loads((DEMO / f"{name}.json").read_text(encoding="utf-8"))


def digits(s: str) -> str:
    return re.sub(r"\D", "", s)


class Directory:
    def __init__(self):
        self.company = yaml.safe_load((DEMO / "company.yaml").read_text(encoding="utf-8"))
        self.ropa = yaml.safe_load((DEMO / "ropa.yaml").read_text(encoding="utf-8"))
        self.activities = {a["id"]: a for a in self.ropa["activities"]}
        self.employees = _j("employees")
        self.customers = _j("crm_customers")
        self.cust = {c["id"]: c for c in self.customers}
        self.orders = _j("orders")
        self.tickets = _j("tickets")
        self.newsletter = _j("newsletter")
        self.requests = {r["subject_id"]: r for r in _j("dsar_requests")}
        self.items = {}
        for fn in ("items.jsonl", "image_items.jsonl"):  # image items: text transcribed by Nemotron VL at ingestion
            p = DEMO / fn
            if p.exists():
                for line in p.read_text(encoding="utf-8").splitlines():
                    it = json.loads(line)
                    self.items[it["item_id"]] = it
        self.by_email = {c["email"].lower(): c for c in self.customers}
        self.employee_by_name = {e["name"]: e for e in self.employees}

    def full_name(self, c: dict) -> str:
        return f"{c['first']} {c['last']}"


@cache
def directory() -> Directory:
    return Directory()


@cache
def labels() -> dict:
    lab = json.loads((DATA_DIR / "eval" / "labels.json").read_text(encoding="utf-8"))
    img = DATA_DIR / "eval" / "image_labels.json"
    if img.exists():  # {"spans": {item_id: [...]}, "gold": {sid: [{item_id, relation}]}, "confusable": {sid: [item_id]}}
        extra = json.loads(img.read_text(encoding="utf-8"))
        lab["spans"].update(extra["spans"])
        for sub in lab["subjects"]:
            sub["gold_items"] += extra["gold"].get(sub["subject_id"], [])
            sub["confusable_items"] += extra["confusable"].get(sub["subject_id"], [])
    return lab
