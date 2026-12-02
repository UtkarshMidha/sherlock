"""Mirror of PRD §10.2. Do not rename fields."""

from typing import Any, Literal

from pydantic import BaseModel, ConfigDict, Field

CaseStatus = Literal["new", "verified", "running", "review", "approved", "sent", "failed"]
RequestType = Literal["access", "erasure", "rectification", "portability", "objection", "other"]
Language = Literal["de", "en"]
SourceType = Literal["email", "crm", "order", "ticket", "chat", "call", "newsletter"]
Relation = Literal["subject", "mentions_subject", "other_person", "unrelated"]
Category = Literal[
    "identity", "contact", "address", "order_history", "payment", "communication",
    "support_case", "marketing_consent", "technical_identifiers", "internal_note",
    "voice_call", "other",
]
SpanKind = Literal[
    "subject_data", "third_party_person", "employee", "email", "phone",
    "iban", "address", "customer_id", "other_identifier",
]
SpanAction = Literal["redact", "keep"]
SpanOrigin = Literal["subject", "llm", "regex", "directory", "reviewer"]
StepId = Literal["intake", "resolve", "search", "classify", "redact", "compose", "verify"]
FoundBy = Literal["identifier", "thread", "agent_search"]
QACheckId = Literal["leak_check", "completeness", "deadline", "review_resolved", "judge"]
QAStatus = Literal["pass", "warn", "fail", "skipped"]
BenchmarkSystemId = Literal["sherlock", "sherlock_no_agent", "keyword_presidio", "closed_model", "open_large",
                            "closed_haiku", "closed_openai", "closed_sonnet", "nemotron_super"]  # last three: additive (eval baselines)


class M(BaseModel):
    model_config = ConfigDict(populate_by_name=True)


class HealthModels(M):
    agent: str
    embed: str
    judge: str | None


class Health(M):
    status: Literal["ok"] = "ok"
    pipeline_mode: Literal["real", "stub"]
    provider: str
    models: HealthModels
    endpoint_label: str
    data_residency: str
    zdr_enabled: bool


class RawEmail(M):
    from_: str = Field(alias="from")
    to: str
    subject: str
    body: str
    date: str


class RequestProfile(M):
    requester_name: str
    emails: list[str]
    phones: list[str]
    postal_address: str | None
    customer_ids: list[str]
    order_ids: list[str]
    request_types: list[RequestType]
    language: Language
    summary: str


class Identifier(M):
    kind: Literal["name", "email", "phone", "customer_id", "order_id", "ticket_id", "subscriber_id", "ip", "address"]
    value: str
    source: str


class Confusable(M):
    crm_id: str
    name: str
    city: str
    reason: str


class SubjectProfile(M):
    crm_ids: list[str]
    display_name: str
    city: str | None
    identifiers: list[Identifier]
    confusables: list[Confusable]
    resolution_rationale: str


class CaseStats(M):
    items_included: int
    needs_review: int
    redactions: int


class CaseSummary(M):
    id: str
    status: CaseStatus
    requester_name: str
    requester_email: str
    request_types: list[RequestType]
    language: Language
    received_at: str
    due_at: str
    days_left: int
    identity_verified: bool
    latest_run_id: str | None
    stats: CaseStats | None


class CaseDetail(CaseSummary):
    raw_email: RawEmail
    identity_hint: str | None
    request_profile: RequestProfile | None
    subject_profile: SubjectProfile | None
    source_image_url: str | None = None  # additive: scanned postal request read by Nemotron VL


class RunMetrics(M):
    duration_s: float = 0
    items_scanned: int = 0
    candidates: int = 0
    items_included: int = 0
    needs_review: int = 0
    excluded_other_person: int = 0
    redactions: int = 0
    llm_calls: int = 0
    tool_calls: int = 0
    tokens_in: int = 0
    tokens_out: int = 0
    cost_usd: float = 0
    models: list[str] = []


class Run(M):
    id: str
    case_id: str
    status: Literal["running", "completed", "failed"]
    started_at: str
    finished_at: str | None
    metrics: RunMetrics | None
    error: str | None


class Finding(M):
    item_id: str
    source: SourceType
    title: str
    timestamp: str
    relation: Relation
    confidence: float
    included: bool
    needs_review: bool
    reviewer_override: bool
    categories: list[Category]
    processing_activity_id: str | None
    rationale: str
    evidence_quote: str
    evidence_verified: bool
    found_by: list[FoundBy]
    redaction_count: int


class Span(M):
    id: str
    item_id: str
    start: int
    end: int
    text: str
    kind: SpanKind
    action: SpanAction
    replacement: str | None
    origin: SpanOrigin


class ItemDetail(M):
    item_id: str
    source: SourceType
    title: str
    timestamp: str
    text: str
    metadata: dict[str, str]
    spans: list[Span]
    redacted_text: str
    finding: Finding | None
    image_url: str | None = None  # additive (Nemotron VL): original image of an image record
    redacted_image_url: str | None = None  # additive: the image as sent to the requester (third parties blacked out)


class LetterContent(M):
    subject: str
    salutation: str
    body_markdown: str
    closing: str


class Purpose(M):
    activity_id: str
    name: str
    purpose: str
    legal_basis: str


class CategoryCount(M):
    category: Category
    label: str
    item_count: int


class Recipient(M):
    name: str
    role: str
    country: str
    safeguard: str | None


class Retention(M):
    activity_id: str
    name: str
    period: str


class Art15Info(M):
    confirmation: str
    purposes: list[Purpose]
    categories: list[CategoryCount]
    recipients: list[Recipient]
    retention: list[Retention]
    rights: str
    complaint: str
    sources: list[str]
    automated_decisions: str
    transfers: str | None


class DataCopyEntry(M):
    item_id: str
    source: SourceType
    title: str
    timestamp: str
    excerpt_redacted: str


class DataCopySection(M):
    category: Category
    label: str
    entries: list[DataCopyEntry]


class QACheck(M):
    id: QACheckId
    label: str
    status: QAStatus
    detail: str


class QAReport(M):
    passed: bool
    checks: list[QACheck]


class RedactionLogEntry(M):
    item_id: str
    span_id: str
    kind: SpanKind
    replacement: str


class Package(M):
    case_id: str
    run_id: str
    language: Language
    generated_at: str
    letter: LetterContent
    letter_en: LetterContent | None
    art15: Art15Info
    data_copy: list[DataCopySection]
    redaction_log: list[RedactionLogEntry]
    qa: QAReport


class AuditEvent(M):
    id: str
    ts: str
    case_id: str
    run_id: str | None
    actor: Literal["system", "agent", "reviewer"]
    action: str
    detail: str
    model: str | None
    tokens: int | None
    cost_usd: float | None


class BenchmarkSystem(M):
    id: BenchmarkSystemId
    label: str
    model: str | None
    provider: str | None
    item_recall: float
    item_precision: float
    item_f1: float
    wrong_person_items: int
    redaction_recall: float
    redaction_precision: float
    redaction_f1: float
    leaks: int
    over_redactions: int
    latency_p50_s: float
    cost_per_request_usd: float
    notes: str | None
    image_items_found: int | None = None  # additive: gold records that exist only as images
    image_items_total: int | None = None


class BenchmarkDataset(M):
    subjects: int
    items: int
    gold_items: int
    gold_third_party_spans: int


class VisionModelResult(M):  # additive: eval/vision_bench.py (image reading role)
    model: str
    label: str
    transcription_accuracy: float
    names_fully_hidden: int
    names_total: int
    mean_coverage: float
    overshoot_ratio: float
    latency_transcribe_p50_s: float
    latency_locate_p50_s: float
    cost_usd_per_image: float
    errors: int


class VisionBenchmark(M):
    generated_at: str
    images: int
    repeats: int
    models: list[VisionModelResult]


class BenchmarkResult(M):
    generated_at: str
    measured: bool
    dataset: BenchmarkDataset
    systems: list[BenchmarkSystem]
    vision: VisionBenchmark | None = None  # additive


# RunEvent is a discriminated union; events are stored and sent as plain dicts.
RunEvent = dict[str, Any]


class GoldenRun(M):
    version: Literal[1] = 1
    exported_at: str
    health: Health
    cases: list[CaseSummary]
    case: CaseDetail
    run: Run
    events: list[dict[str, Any]]
    findings: list[Finding]
    items: list[ItemDetail]
    package: Package
    audit: list[AuditEvent]
    benchmark: BenchmarkResult | None


class AppSettings(M):
    employee_names: Literal["role", "keep", "redact"] = "role"
    review_threshold: float = 0.8


class CreateCaseRequest(M):
    from_: str = Field(alias="from")
    to: str | None = None
    subject: str
    body: str
    date: str | None = None


class VerifyRequest(M):
    verified: bool
    method: str


class FindingPatch(M):
    included: bool | None = None
    needs_review: Literal[False] | None = None


class SpanPatch(M):
    action: SpanAction


class ApproveRequest(M):
    reviewer: str
    note: str | None = None
    override_warnings: bool | None = None


class SimulateRequest(M):
    subject_id: str = "S01"
