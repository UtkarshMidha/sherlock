"""Case service: creation, audit, and conversion to API shapes."""

from datetime import UTC, datetime, timedelta
from zoneinfo import ZoneInfo

from dateutil.parser import isoparse
from dateutil.relativedelta import relativedelta
from sqlmodel import select

from app import models as m
from app import schemas as s
from app.db import new_id, now_iso, session
from app.llm.client import LLMError
from app.pipeline.intake import extract_profile, identity_hint, sender_email, sender_name

BERLIN = ZoneInfo("Europe/Berlin")


def iso(dt: datetime) -> str:
    return dt.astimezone(UTC).strftime("%Y-%m-%dT%H:%M:%SZ")


def audit(case_id: str, action: str, detail: str, *, run_id: str | None = None, actor: str = "system",
          model: str | None = None, tokens: int | None = None, cost_usd: float | None = None) -> None:
    with session() as db:
        db.add(m.AuditEvent(id=new_id("ev"), case_id=case_id, run_id=run_id, ts=now_iso(), actor=actor, action=action,
                            detail=detail, model=model, tokens=tokens, cost_usd=cost_usd))
        db.commit()


async def create_case(req: s.CreateCaseRequest, *, received_at: datetime | None = None, subject_id: str | None = None,
                      is_eval: bool = False, status: str = "new", run_intake: bool = True) -> m.Case:
    if received_at is None:
        try:
            received_at = isoparse(req.date) if req.date else datetime.now(UTC)
        except ValueError:
            received_at = datetime.now(UTC)
    if received_at.tzinfo is None:
        received_at = received_at.replace(tzinfo=UTC)
    raw = {"from": req.from_, "to": req.to or "datenschutz@kesselberg-home.example", "subject": req.subject,
           "body": req.body, "date": iso(received_at)}
    profile = None
    if run_intake:
        try:
            profile = (await extract_profile(raw)).model_dump()
        except (LLMError, Exception):  # noqa: BLE001  FR intake: create the case anyway, retry at run start
            profile = None
    with session() as db:
        n = len(db.exec(select(m.Case.id)).all()) + 1
        c = m.Case(id=f"case_{n:04d}" if not is_eval else new_id("eval"), status=status, raw_email=raw,
                   request_profile=profile, identity_hint=identity_hint(req.from_),
                   identity_verified=status == "verified",
                   verification_method="sender_email_matches_account" if status == "verified" else None,
                   received_at=iso(received_at), due_at=iso(received_at + relativedelta(months=1)),
                   is_eval=is_eval, subject_id=subject_id, created_at=now_iso(), updated_at=now_iso())
        while db.get(m.Case, c.id):
            c.id = new_id("case")
        db.add(c)
        db.commit()
    audit(c.id, "case_created", f"Request received: {req.subject}")
    if status == "verified":
        audit(c.id, "identity_verified", "Seeded as verified (sender_email_matches_account)", actor="reviewer")
    return c


def days_left(due_at: str) -> int:
    due = isoparse(due_at).astimezone(BERLIN).date()
    return (due - datetime.now(BERLIN).date()).days


def summary(c: m.Case) -> s.CaseSummary:
    p = c.request_profile or {}
    raw = c.raw_email or {}
    return s.CaseSummary(
        id=c.id, status=c.status, requester_name=p.get("requester_name") or sender_name(raw.get("from", "")) or sender_email(raw.get("from", "")),
        requester_email=sender_email(raw.get("from", "")) if "@" in raw.get("from", "") else raw.get("from", ""), request_types=p.get("request_types") or ["access"],
        language=p.get("language") or "de", received_at=c.received_at, due_at=c.due_at, days_left=days_left(c.due_at),
        identity_verified=c.identity_verified, latest_run_id=c.latest_run_id,
        stats=s.CaseStats(**c.stats) if c.stats else None)


def detail(c: m.Case) -> s.CaseDetail:
    return s.CaseDetail(**summary(c).model_dump(), raw_email=s.RawEmail(**c.raw_email),
                        identity_hint=c.identity_hint,
                        request_profile=s.RequestProfile(**c.request_profile) if c.request_profile else None,
                        subject_profile=s.SubjectProfile(**c.subject_profile) if c.subject_profile else None,
                        source_image_url="/api/demo/letter-image" if is_letter(c) else None)


LETTER_FROM = "Briefpost (gescannt)"


def is_letter(c: m.Case) -> bool:
    return (c.raw_email.get("from") or c.raw_email.get("from_") or "") == LETTER_FROM


async def seed_inbox() -> None:
    """PRD §10.6: 3 cases from S02-S04."""
    from app.sources.directory import directory
    d = directory()
    now = datetime.now(UTC)
    for sid, days, status in [("S02", 12, "verified"), ("S03", 26, "new"), ("S04", 3, "new")]:
        r = d.requests[sid]
        await create_case(s.CreateCaseRequest(**{"from": r["from"], "to": r["to"], "subject": r["subject"], "body": r["body"]}),
                          received_at=now - timedelta(days=days), subject_id=sid, status=status)
