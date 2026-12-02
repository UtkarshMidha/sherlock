"""DB tables (PRD §11). Times are ISO-8601 UTC strings ("...Z"), which sort correctly as text."""

from typing import Any

from pgvector.sqlalchemy import Vector
from sqlalchemy import Column, Integer, UniqueConstraint
from sqlalchemy.dialects.postgresql import JSONB
from sqlmodel import Field, SQLModel


def J(nullable: bool = True, name: str | None = None) -> Any:
    return Field(default=None, sa_column=Column(name, JSONB, nullable=nullable) if name else Column(JSONB, nullable=nullable))


class Item(SQLModel, table=True):
    __tablename__ = "items"
    item_id: str = Field(primary_key=True)
    source: str
    external_id: str
    timestamp: str
    title: str
    text: str
    meta: dict | None = J(name="metadata")
    embedding: list[float] | None = Field(default=None, sa_column=Column(Vector(4096), nullable=True))


class Case(SQLModel, table=True):
    __tablename__ = "cases"
    id: str = Field(primary_key=True)
    status: str
    raw_email: dict | None = J()
    request_profile: dict | None = J()
    subject_profile: dict | None = J()
    identity_hint: str | None = None
    identity_verified: bool = False
    verification_method: str | None = None
    received_at: str
    due_at: str
    latest_run_id: str | None = None
    is_eval: bool = False
    subject_id: str | None = None  # eval / demo subject (S01..S12), if known
    stats: dict | None = J()
    created_at: str
    updated_at: str


class Run(SQLModel, table=True):
    __tablename__ = "runs"
    id: str = Field(primary_key=True)
    case_id: str = Field(foreign_key="cases.id", index=True)
    status: str
    started_at: str
    finished_at: str | None = None
    metrics: dict | None = J()
    error: str | None = None
    pipeline_mode: str
    options: dict | None = J()  # eval system overrides (agent model, no_agent)


class RunEvent(SQLModel, table=True):
    __tablename__ = "run_events"
    __table_args__ = (UniqueConstraint("run_id", "seq"),)
    id: int | None = Field(default=None, sa_column=Column(Integer, primary_key=True, autoincrement=True))
    run_id: str = Field(foreign_key="runs.id", index=True)
    seq: int
    type: str
    payload: dict | None = J()
    ts: str


class Finding(SQLModel, table=True):
    __tablename__ = "findings"
    run_id: str = Field(primary_key=True)
    item_id: str = Field(primary_key=True)
    case_id: str = Field(index=True)
    relation: str
    confidence: float
    included: bool
    needs_review: bool
    reviewer_override: bool = False
    categories: list | None = J()
    processing_activity_id: str | None = None
    rationale: str = ""
    evidence_quote: str = ""
    evidence_verified: bool = False
    found_by: list | None = J()
    redaction_count: int = 0


class Span(SQLModel, table=True):
    __tablename__ = "spans"
    run_id: str = Field(primary_key=True)
    id: str = Field(primary_key=True)
    case_id: str = Field(index=True)
    item_id: str = Field(index=True)
    start: int
    end: int
    text: str
    kind: str
    action: str
    replacement: str | None = None
    origin: str


class PackageRow(SQLModel, table=True):
    __tablename__ = "packages"
    case_id: str = Field(primary_key=True)
    run_id: str
    json_: dict | None = J(name="json")
    dirty: bool = False
    generated_at: str


class AuditEvent(SQLModel, table=True):
    __tablename__ = "audit_events"
    id: str = Field(primary_key=True)
    case_id: str = Field(index=True)
    run_id: str | None = None
    ts: str
    actor: str
    action: str
    detail: str
    model: str | None = None
    tokens: int | None = None
    cost_usd: float | None = None


class LLMCall(SQLModel, table=True):
    __tablename__ = "llm_calls"
    id: int | None = Field(default=None, sa_column=Column(Integer, primary_key=True, autoincrement=True))
    run_id: str | None = Field(default=None, index=True)
    step: str
    model: str
    tokens_in: int
    tokens_out: int
    latency_ms: int
    cost_usd: float
    cached: bool = False
    ts: str


class SettingsRow(SQLModel, table=True):
    __tablename__ = "settings"
    id: int = Field(default=1, primary_key=True)
    json_: dict | None = J(name="json")
