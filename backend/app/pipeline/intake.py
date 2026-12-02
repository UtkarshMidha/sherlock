"""Intake (PRD §9.1): LLM -> RequestProfile, deterministic identity hint."""

import re

from app.llm.client import chat_json
from app.schemas import RequestProfile
from app.sources.directory import directory

PROMPT = """Extract fields from a data-subject request email received by {company}.
Rules:
- Copy values exactly as written; never invent. Use [] or null when a value is absent.
- request_types: access = Auskunft/Art. 15/copy of my data; erasure = Löschung/Art. 17; rectification = Berichtigung/Art. 16; portability = Datenübertragbarkeit/Art. 20; objection = Widerspruch/Art. 21; other.
- emails: include the sender address. customer_ids look like C-12345, order_ids like A-12345.
- language = language of the body ("de" or "en").
- summary = one English sentence.
Return JSON only."""


def sender_email(from_: str) -> str:
    m = re.search(r"<([^>]+)>", from_)
    return (m.group(1) if m else from_).strip().lower()


def sender_name(from_: str) -> str:
    return from_.split("<")[0].strip().strip('"') if "<" in from_ else ""


def identity_hint(from_: str) -> str | None:
    c = directory().by_email.get(sender_email(from_))
    return f"Sender address matches customer account {c['id']}" if c else None


async def extract_profile(raw: dict) -> RequestProfile:
    msg = f"From: {raw['from']}\nTo: {raw.get('to', '')}\nSubject: {raw['subject']}\n\n{raw['body']}"
    p = await chat_json("intake", [
        {"role": "system", "content": PROMPT.format(company=directory().company["name"])},
        {"role": "user", "content": msg}], RequestProfile, max_tokens=600)
    email = sender_email(raw["from"])
    p.emails = [e for e in p.emails if "@" in e]  # a postal request has no sender address
    if email and "@" in email and email not in [e.lower() for e in p.emails]:
        p.emails.insert(0, email)
    if not p.requester_name:
        p.requester_name = sender_name(raw["from"])
    return p
