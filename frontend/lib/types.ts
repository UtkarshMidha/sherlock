// lib/types.ts (frontend) == app/schemas.py (backend). Source: PRD §10.2. Do not rename fields.

export type CaseStatus = "new" | "verified" | "running" | "review" | "approved" | "sent" | "failed";
export type RequestType = "access" | "erasure" | "rectification" | "portability" | "objection" | "other";
export type Language = "de" | "en";
export type SourceType = "email" | "crm" | "order" | "ticket" | "chat" | "call" | "newsletter";
export type Relation = "subject" | "mentions_subject" | "other_person" | "unrelated";
export type Category =
  | "identity" | "contact" | "address" | "order_history" | "payment" | "communication"
  | "support_case" | "marketing_consent" | "technical_identifiers" | "internal_note"
  | "voice_call" | "other";
export type SpanKind =
  | "subject_data" | "third_party_person" | "employee" | "email" | "phone"
  | "iban" | "address" | "customer_id" | "other_identifier";
export type SpanAction = "redact" | "keep";
export type SpanOrigin = "subject" | "llm" | "regex" | "directory" | "reviewer";
export type StepId = "intake" | "resolve" | "search" | "classify" | "redact" | "compose" | "verify";
export type FoundBy = "identifier" | "thread" | "agent_search";
export type QACheckId = "leak_check" | "completeness" | "deadline" | "review_resolved" | "judge";
export type QAStatus = "pass" | "warn" | "fail" | "skipped";
export type BenchmarkSystemId = "sherlock" | "sherlock_no_agent" | "keyword_presidio" | "closed_model" | "open_large"
  | "closed_haiku" | "closed_openai" | "closed_sonnet" | "nemotron_super"; // last four: ADDITIVE (Track A, eval baselines)

export interface Health {
  status: "ok";
  pipeline_mode: "real" | "stub";   // "stub" = scripted dev run, UI shows a STUB badge
  provider: string;                 // "Nebius Token Factory"
  models: { agent: string; embed: string; judge: string | null; vision?: string }; // vision: ADDITIVE (Track B proposal)
  endpoint_label: string;           // e.g. "serverless" or "dedicated · eu-north1"
  data_residency: string;           // honest label from config, e.g. "Global (serverless)"
  zdr_enabled: boolean;             // mirrors the console setting
}

export interface RawEmail { from: string; to: string; subject: string; body: string; date: string }

export interface RequestProfile {
  requester_name: string;
  emails: string[];
  phones: string[];
  postal_address: string | null;
  customer_ids: string[];
  order_ids: string[];
  request_types: RequestType[];
  language: Language;
  summary: string;                  // one English sentence
}

export interface Identifier {
  kind: "name" | "email" | "phone" | "customer_id" | "order_id" | "ticket_id" | "subscriber_id" | "ip" | "address";
  value: string;
  source: string;                   // item_id it came from, e.g. "crm_C-10482"
}

export interface Confusable { crm_id: string; name: string; city: string; reason: string }

export interface SubjectProfile {
  crm_ids: string[];
  display_name: string;
  city: string | null;
  identifiers: Identifier[];
  confusables: Confusable[];
  resolution_rationale: string;
}

export interface CaseStats { items_included: number; needs_review: number; redactions: number }

export interface CaseSummary {
  id: string;
  status: CaseStatus;
  requester_name: string;
  requester_email: string;
  request_types: RequestType[];
  language: Language;
  received_at: string;
  due_at: string;
  days_left: number;
  identity_verified: boolean;
  latest_run_id: string | null;
  stats: CaseStats | null;
}

export interface CaseDetail extends CaseSummary {
  raw_email: RawEmail;
  identity_hint: string | null;
  request_profile: RequestProfile | null;
  subject_profile: SubjectProfile | null;
  source_image_url?: string;        // ADDITIVE (Track A, image records): scanned letter for "Briefpost" cases
}

export interface RunMetrics {
  duration_s: number;
  items_scanned: number;            // all items in the company corpus
  candidates: number;
  items_included: number;
  needs_review: number;
  excluded_other_person: number;
  redactions: number;
  llm_calls: number;
  tool_calls: number;
  tokens_in: number;
  tokens_out: number;
  cost_usd: number;
  models: string[];
}

export interface Run {
  id: string;
  case_id: string;
  status: "running" | "completed" | "failed";
  started_at: string;
  finished_at: string | null;
  metrics: RunMetrics | null;
  error: string | null;
}

export interface Finding {
  item_id: string;
  source: SourceType;
  title: string;
  timestamp: string;
  relation: Relation;
  confidence: number;
  included: boolean;
  needs_review: boolean;
  reviewer_override: boolean;
  categories: Category[];
  processing_activity_id: string | null;
  rationale: string;
  evidence_quote: string;
  evidence_verified: boolean;
  found_by: FoundBy[];
  redaction_count: number;
  has_image?: boolean;              // ADDITIVE (Track B proposal): item has an image_url
}

export interface Span {
  id: string;                       // "{item_id}.s{n}", unique within a run
  item_id: string;
  start: number;                    // inclusive index into ItemDetail.text
  end: number;                      // exclusive
  text: string;
  kind: SpanKind;
  action: SpanAction;               // subject_data is always "keep"
  replacement: string | null;
  origin: SpanOrigin;
}

export interface ItemDetail {
  item_id: string;
  source: SourceType;
  title: string;
  timestamp: string;
  text: string;
  metadata: Record<string, string>;
  spans: Span[];                    // sorted by start, non-overlapping
  redacted_text: string;
  finding: Finding | null;          // null if the item was not a candidate
  image_url?: string;               // ADDITIVE (Track A): relative to the API base, e.g. "/api/cases/{case_id}/items/{item_id}/image"
  redacted_image_url?: string;      // ADDITIVE (Track A): same + "?redacted=1", third parties blacked out
}

export interface LetterContent { subject: string; salutation: string; body_markdown: string; closing: string }

export interface Art15Info {
  confirmation: string;
  purposes: { activity_id: string; name: string; purpose: string; legal_basis: string }[];
  categories: { category: Category; label: string; item_count: number }[];
  recipients: { name: string; role: string; country: string; safeguard: string | null }[];
  retention: { activity_id: string; name: string; period: string }[];
  rights: string;
  complaint: string;
  sources: string[];
  automated_decisions: string;
  transfers: string | null;
}

export interface DataCopyEntry { item_id: string; source: SourceType; title: string; timestamp: string; excerpt_redacted: string }
export interface DataCopySection { category: Category; label: string; entries: DataCopyEntry[] }

export interface QACheck { id: QACheckId; label: string; status: QAStatus; detail: string }
export interface QAReport { passed: boolean; checks: QACheck[] }

export interface Package {
  case_id: string;
  run_id: string;
  language: Language;
  generated_at: string;
  letter: LetterContent;
  letter_en: LetterContent | null;  // English preview for judges
  art15: Art15Info;
  data_copy: DataCopySection[];
  redaction_log: { item_id: string; span_id: string; kind: SpanKind; replacement: string }[];
  qa: QAReport;
}

export interface AuditEvent {
  id: string;
  ts: string;
  case_id: string;
  run_id: string | null;
  actor: "system" | "agent" | "reviewer";
  action: string;                   // case_created, identity_verified, run_started, step_completed, tool_call,
                                    // finding_override, span_override, package_generated, approved, webhook_sent
  detail: string;
  model: string | null;
  tokens: number | null;
  cost_usd: number | null;
}

export interface BenchmarkSystem {
  id: BenchmarkSystemId;
  label: string;
  model: string | null;
  provider: string | null;
  item_recall: number;
  item_precision: number;
  item_f1: number;
  wrong_person_items: number;
  redaction_recall: number;
  redaction_precision: number;
  redaction_f1: number;
  leaks: number;
  over_redactions: number;
  latency_p50_s: number;
  cost_per_request_usd: number;
  notes: string | null;
  image_items_found?: number;       // ADDITIVE (Track A)
  image_items_total?: number;       // ADDITIVE (Track A)
}

export interface BenchmarkResult {
  generated_at: string;
  measured: boolean;                // false = illustrative fixture. Never show on stage.
  dataset: { subjects: number; items: number; gold_items: number; gold_third_party_spans: number };
  systems: BenchmarkSystem[];
  vision?: VisionBenchmark | null;  // ADDITIVE (Track A): image-reading benchmark
}

export interface VisionModelResult {
  model: string;
  label: string;
  transcription_accuracy: number;
  names_fully_hidden: number;
  names_total: number;
  mean_coverage: number;
  overshoot_ratio: number;
  latency_transcribe_p50_s: number;
  latency_locate_p50_s: number;
  cost_usd_per_image: number;
  errors: number;
}

export interface VisionBenchmark { generated_at: string; images: number; repeats: number; models: VisionModelResult[] }

export interface EventBase { seq: number; ts: string; run_id: string }
export type RunEvent = EventBase & (
  | { type: "run_started"; case_id: string }
  | { type: "step_started"; step: StepId; label: string }
  | { type: "step_completed"; step: StepId; summary: string; duration_ms: number }
  | { type: "tool_call"; step: StepId; tool: string; args: Record<string, unknown>; result_count: number; duration_ms: number }
  | { type: "confusable_excluded"; crm_id: string; name: string; city: string; reason: string }
  | { type: "item_classified"; item_id: string; source: SourceType; title: string; relation: Relation; included: boolean; confidence: number }
  | { type: "redaction"; item_id: string; kind: SpanKind; replacement: string }
  | { type: "metrics"; metrics: Partial<RunMetrics> }
  | { type: "log"; level: "info" | "warn"; message: string }
  | { type: "run_completed"; metrics: RunMetrics }
  | { type: "run_failed"; error: string }
);

export interface GoldenRun {
  version: 1;
  exported_at: string;
  health: Health;
  cases: CaseSummary[];             // inbox at export time
  case: CaseDetail;
  run: Run;
  events: (RunEvent & { offset_ms: number })[];
  findings: Finding[];
  items: ItemDetail[];              // every candidate item
  package: Package;
  audit: AuditEvent[];
  benchmark: BenchmarkResult | null;
}

export interface Settings { employee_names: "role" | "keep" | "redact"; review_threshold: number }

export interface CreateCaseRequest { from: string; to?: string; subject: string; body: string; date?: string }
export interface VerifyRequest { verified: boolean; method: string }   // e.g. "sender_email_matches_account"
export interface FindingPatch { included?: boolean; needs_review?: false }
export interface SpanPatch { action: SpanAction }
export interface ApproveRequest { reviewer: string; note?: string; override_warnings?: boolean }
export interface ApiError { error: { code: string; message: string } }
