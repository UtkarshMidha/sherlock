// In-memory API over a GoldenRun (PRD §12.7). Used by both `mock` (fixture) and `replay` (golden_run.json).
import { addMonths, differenceInCalendarDays } from "date-fns";
import type {
  ApproveRequest, AuditEvent, CaseDetail, CaseSummary, CreateCaseRequest, Finding, FindingPatch, GoldenRun,
  ItemDetail, Package, Run, RunEvent, Settings, Span, SpanPatch, VerifyRequest,
} from "@/lib/types";
import { ApiRequestError, type Api, type StreamHandlers } from "@/lib/api-types";
import { applyRedactions, seededCases } from "./fixture";

const clone = <T,>(v: T): T => JSON.parse(JSON.stringify(v));
const DAY = 86_400_000;

interface CaseResults { findings: Finding[]; items: ItemDetail[]; pkg: Package; dirty: boolean }
interface MockRun { run: Run; startedAt: number }

function daysLeft(due: string) {
  // shortcut: calendar days in the browser's zone, not strictly Europe/Berlin; fine for the demo.
  return differenceInCalendarDays(new Date(due), new Date());
}

function toSummary(c: CaseDetail): CaseSummary {
  const { raw_email: _r, identity_hint: _i, request_profile: _p, subject_profile: _s, ...rest } = c;
  return { ...rest, days_left: daysLeft(c.due_at) };
}

const fail = (status: number, code: string, message: string): never => {
  throw new ApiRequestError(status, code, message);
};

export class MockEngine implements Api {
  private cases = new Map<string, CaseDetail>();
  private runs = new Map<string, MockRun>();
  private results = new Map<string, CaseResults>();
  private audits = new Map<string, AuditEvent[]>();
  private settings: Settings = { employee_names: "role", review_threshold: 0.8 };
  private counter = 4;
  private lastOffset: number;

  constructor(private golden: GoldenRun, private speed = 1) {
    this.lastOffset = golden.events.at(-1)?.offset_ms ?? 0;
    this.seed();
  }

  private seed() {
    this.cases.clear(); this.runs.clear(); this.results.clear(); this.audits.clear();
    const now = Date.now();
    const fromGolden = this.golden.cases.filter((c) => c.id !== this.golden.case.id);
    if (fromGolden.length) {
      for (const s of fromGolden) {
        this.cases.set(s.id, {
          ...s, raw_email: { from: `${s.requester_name} <${s.requester_email}>`, to: "datenschutz@kesselberg-home.example", subject: "Data-subject request", body: "", date: s.received_at },
          identity_hint: null, request_profile: null, subject_profile: null,
        });
      }
    } else {
      for (const { received_days_ago, ...c } of seededCases) {
        const received = new Date(now - received_days_ago * DAY);
        const due = addMonths(received, 1);
        this.cases.set(c.id, { ...clone(c), received_at: received.toISOString(), due_at: due.toISOString(), raw_email: { ...c.raw_email, date: received.toISOString() } });
      }
    }
  }

  private audit(caseId: string, actor: AuditEvent["actor"], action: string, detail: string, run_id: string | null = null) {
    const list = this.audits.get(caseId) ?? [];
    list.push({ id: `aud_${caseId}_${list.length + 1}`, ts: new Date().toISOString(), case_id: caseId, run_id, actor, action, detail, model: null, tokens: null, cost_usd: null });
    this.audits.set(caseId, list);
  }

  /** Complete runs whose replay time has passed. */
  private tick() {
    for (const [id, r] of this.runs) {
      if (r.run.status !== "running") continue;
      if ((Date.now() - r.startedAt) * this.speed < this.lastOffset) continue;
      r.run = { ...r.run, status: "completed", finished_at: new Date().toISOString(), metrics: clone(this.golden.run.metrics) };
      const c = this.cases.get(r.run.case_id);
      const findings = clone(this.golden.findings);
      const items = clone(this.golden.items);
      const pkg = { ...clone(this.golden.package), case_id: r.run.case_id, run_id: id, generated_at: new Date().toISOString() };
      this.results.set(r.run.case_id, { findings, items, pkg, dirty: false });
      if (c) {
        c.status = "review";
        c.subject_profile = clone(this.golden.case.subject_profile);
        c.stats = this.stats(findings, items);
      }
      for (const a of this.golden.audit) {
        if (a.run_id) this.audits.get(r.run.case_id)?.push({ ...a, id: `${a.id}_${id}`, case_id: r.run.case_id, run_id: id });
      }
    }
  }

  private stats(findings: Finding[], items: ItemDetail[]) {
    return {
      items_included: findings.filter((f) => f.included).length,
      needs_review: findings.filter((f) => f.included && f.needs_review).length,
      redactions: items.reduce((n, i) => n + (i.finding?.included ? i.spans.filter((s) => s.action === "redact").length : 0), 0),
    };
  }

  private getCaseOr404(id: string) {
    this.tick();
    return this.cases.get(id) ?? fail(404, "not_found", `Case ${id} not found`);
  }

  private resultsFor(caseId: string): CaseResults {
    this.tick();
    const r = this.results.get(caseId);
    if (r) return r;
    // A fresh tab (e.g. print view) has no run state: fall back to the golden results.
    if (caseId === this.golden.case.id || !this.cases.has(caseId)) {
      const fresh = { findings: clone(this.golden.findings), items: clone(this.golden.items), pkg: { ...clone(this.golden.package), case_id: caseId }, dirty: false };
      this.results.set(caseId, fresh);
      return fresh;
    }
    return fail(404, "not_found", "No completed run for this case yet");
  }

  // ------------------------------------------------------------ Api

  async health() { return clone(this.golden.health); }

  async listCases() {
    this.tick();
    return [...this.cases.values()].map(toSummary).sort((a, b) => b.received_at.localeCompare(a.received_at));
  }

  async getCase(id: string) {
    const c = this.cases.get(id) ?? (id === this.golden.case.id ? this.restoreGoldenCase() : undefined);
    if (!c) return fail(404, "not_found", `Case ${id} not found`);
    this.tick();
    return { ...clone(c), days_left: daysLeft(c.due_at) };
  }

  /** Fresh tab on the golden case id: show it as completed so deep links still work in mock/replay. */
  private restoreGoldenCase() {
    const c = clone(this.golden.case);
    c.status = "review"; c.identity_verified = true; c.latest_run_id = this.golden.run.id;
    c.subject_profile = clone(this.golden.case.subject_profile);
    this.cases.set(c.id, c);
    this.runs.set(this.golden.run.id, { run: clone(this.golden.run), startedAt: 0 });
    const r = this.resultsFor(c.id);
    c.stats = this.stats(r.findings, r.items);
    return c;
  }

  async createCase(req: CreateCaseRequest) {
    const now = new Date();
    const received = req.date ? new Date(req.date) : now;
    const id = `case_${String(++this.counter).padStart(4, "0")}`;
    const name = req.from.replace(/<.*>/, "").trim() || req.from;
    const email = req.from.match(/<(.+)>/)?.[1] ?? req.from;
    const c: CaseDetail = {
      id, status: "new", requester_name: name, requester_email: email, request_types: ["access"], language: "de",
      received_at: received.toISOString(), due_at: addMonths(received, 1).toISOString(), days_left: 0,
      identity_verified: false, latest_run_id: null, stats: null,
      raw_email: { from: req.from, to: req.to ?? "datenschutz@kesselberg-home.example", subject: req.subject, body: req.body, date: received.toISOString() },
      identity_hint: null, request_profile: null, subject_profile: null,
    };
    this.cases.set(id, c);
    this.audit(id, "system", "case_created", "Case created from email");
    return this.getCase(id);
  }

  async simulateEmail() {
    const now = new Date();
    const id = this.cases.has(this.golden.case.id) ? `case_${String(++this.counter).padStart(4, "0")}` : this.golden.case.id;
    const c: CaseDetail = {
      ...clone(this.golden.case), id, status: "new", identity_verified: false, latest_run_id: null, stats: null, subject_profile: null,
      received_at: now.toISOString(), due_at: addMonths(now, 1).toISOString(),
    };
    c.raw_email.date = now.toISOString();
    this.cases.set(id, c);
    this.audit(id, "system", "case_created", "Case created from email (simulated)");
    this.audit(id, "agent", "intake_extracted", "Request profile extracted");
    return this.getCase(id);
  }

  async simulateLetter() {
    const c = await this.simulateEmail();
    const stored = this.cases.get(c.id)!;
    stored.raw_email = { ...stored.raw_email, from: "Briefpost (gescannt)", to: "Kesselberg Home GmbH, Datenschutz" };
    stored.identity_hint = null; // no sender address on paper; identity is checked by hand
    stored.source_image_url = "/mock/letter.svg";
    return this.getCase(c.id);
  }

  async verify(id: string, req: VerifyRequest) {
    const c = this.getCaseOr404(id);
    c.identity_verified = req.verified;
    if (req.verified && c.status === "new") c.status = "verified";
    this.audit(id, "reviewer", "identity_verified", `Identity verified: ${req.method}`);
    return this.getCase(id);
  }

  async startRun(caseId: string) {
    const c = this.getCaseOr404(caseId);
    if (!c.identity_verified) fail(409, "identity_not_verified", "Verify the requester's identity first");
    if (c.status === "running") fail(409, "run_in_progress", "A run is already in progress");
    const id = `run_${Math.random().toString(16).slice(2, 10)}`;
    this.runs.set(id, { run: { id, case_id: caseId, status: "running", started_at: new Date().toISOString(), finished_at: null, metrics: null, error: null }, startedAt: Date.now() });
    c.status = "running";
    c.latest_run_id = id;
    this.results.delete(caseId);
    this.audit(caseId, "system", "run_started", "Run started", id);
    return { run_id: id };
  }

  async getRun(runId: string) {
    this.tick();
    const r = this.runs.get(runId) ?? fail(404, "not_found", "Run not found");
    return clone(r.run);
  }

  streamRun(runId: string, fromSeq: number, h: StreamHandlers) {
    const r = this.runs.get(runId);
    const timers: ReturnType<typeof setTimeout>[] = [];
    if (!r) {
      queueMicrotask(() => h.onError?.("Run not found"));
      return () => {};
    }
    const caseId = r.run.case_id;
    const elapsed = (Date.now() - r.startedAt) * this.speed;
    for (const e of this.golden.events) {
      if (e.seq <= fromSeq) continue;
      const { offset_ms, ...rest } = e;
      const ev = { ...rest, run_id: runId, ts: new Date(r.startedAt + offset_ms / this.speed).toISOString() } as RunEvent;
      if (ev.type === "run_started") ev.case_id = caseId;
      const delay = Math.max(0, (offset_ms - elapsed) / this.speed);
      timers.push(setTimeout(() => { if (ev.type === "run_completed") this.tick(); h.onEvent(ev); }, delay));
    }
    return () => timers.forEach(clearTimeout);
  }

  async exportRun(runId: string) {
    return { ...clone(this.golden), run: { ...clone(this.golden.run), id: runId } };
  }

  async listFindings(caseId: string) {
    this.getCaseOr404(caseId);
    if (!this.results.has(caseId) && !this.tryResults(caseId)) return [];
    return clone(this.resultsFor(caseId).findings);
  }

  private tryResults(caseId: string) {
    try { this.resultsFor(caseId); return true; } catch { return false; }
  }

  async getItem(caseId: string, itemId: string) {
    const r = this.resultsFor(caseId);
    const it = r.items.find((i) => i.item_id === itemId) ?? fail(404, "not_found", `Item ${itemId} not found`);
    return { ...clone(it), finding: clone(r.findings.find((f) => f.item_id === itemId) ?? null) };
  }

  async patchFinding(caseId: string, itemId: string, patch: FindingPatch) {
    const r = this.resultsFor(caseId);
    const f = r.findings.find((x) => x.item_id === itemId) ?? fail(404, "not_found", "Finding not found");
    if (patch.included !== undefined) f.included = patch.included;
    if (patch.needs_review === false) f.needs_review = false;
    f.reviewer_override = true;
    const it = r.items.find((i) => i.item_id === itemId);
    if (it) it.finding = clone(f);
    r.dirty = true;
    const c = this.cases.get(caseId);
    if (c) c.stats = this.stats(r.findings, r.items);
    this.audit(caseId, "reviewer", "finding_override", `${itemId}: ${patch.included !== undefined ? (patch.included ? "included" : "excluded") : "review confirmed"}`);
    return clone(f);
  }

  async patchSpan(caseId: string, spanId: string, patch: SpanPatch) {
    const r = this.resultsFor(caseId);
    let found: Span | undefined;
    for (const it of r.items) {
      const s = it.spans.find((x) => x.id === spanId);
      if (!s) continue;
      if (s.kind === "subject_data" && patch.action === "redact") fail(400, "validation_error", "Requester data is never redacted");
      s.action = patch.action;
      s.origin = "reviewer";
      if (patch.action === "redact" && !s.replacement) s.replacement = "[geschwärzt]";
      it.redacted_text = applyRedactions(it.text, it.spans);
      const f = r.findings.find((x) => x.item_id === it.item_id);
      if (f) { f.redaction_count = it.spans.filter((x) => x.action === "redact").length; f.reviewer_override = true; it.finding = clone(f); }
      found = s;
    }
    if (!found) return fail(404, "not_found", "Span not found");
    r.dirty = true;
    const c = this.cases.get(caseId);
    if (c) c.stats = this.stats(r.findings, r.items);
    this.audit(caseId, "reviewer", "span_override", `${spanId} -> ${patch.action}`);
    return clone(found);
  }

  async getPackage(caseId: string) {
    const r = this.resultsFor(caseId);
    if (r.dirty) this.recompose(caseId, r);
    return clone(r.pkg);
  }

  private recompose(caseId: string, r: CaseResults) {
    const inc = new Set(r.findings.filter((f) => f.included).map((f) => f.item_id));
    const byId = new Map(r.items.map((i) => [i.item_id, i]));
    const fById = new Map(r.findings.map((f) => [f.item_id, f]));
    // keep golden sections' order/labels, rebuild entries from current state
    const sections = clone(this.golden.package.data_copy).map((s) => ({ ...s, entries: [] as Package["data_copy"][number]["entries"] }));
    for (const id of inc) {
      const f = fById.get(id)!;
      const it = byId.get(id);
      const sec = sections.find((s) => s.category === f.categories[0]) ?? sections.at(-1)!;
      sec.entries.push({ item_id: id, source: f.source, title: f.title, timestamp: f.timestamp, excerpt_redacted: (it?.redacted_text ?? "").slice(0, 4000) });
    }
    r.pkg.data_copy = sections.filter((s) => s.entries.length);
    r.pkg.redaction_log = r.items.filter((i) => inc.has(i.item_id)).flatMap((i) => i.spans.filter((s) => s.action === "redact").map((s) => ({ item_id: i.item_id, span_id: s.id, kind: s.kind, replacement: s.replacement ?? "" })));
    const open = r.findings.filter((f) => f.included && f.needs_review).length;
    r.pkg.qa.checks = r.pkg.qa.checks.map((c) => c.id === "review_resolved"
      ? { ...c, status: open ? "warn" : "pass", detail: open ? `${open} included records still marked for review` : "All review items resolved" }
      : c.id === "leak_check" ? { ...c, detail: `0 leaks · ${r.pkg.redaction_log.length} redactions verified across letter and data copy` } : c);
    r.pkg.qa.passed = r.pkg.qa.checks.every((c) => c.status !== "fail");
    r.pkg.generated_at = new Date().toISOString();
    r.dirty = false;
    this.audit(caseId, "system", "package_generated", "Package recomposed after reviewer changes");
  }

  async approve(caseId: string, req: ApproveRequest) {
    const c = this.getCaseOr404(caseId);
    const pkg = await this.getPackage(caseId);
    if (!pkg.qa.passed) fail(409, "qa_failed", "QA has failing checks");
    if (pkg.qa.checks.some((x) => x.status === "warn") && !req.override_warnings) fail(409, "qa_failed", "QA has warnings; confirm override_warnings");
    c.status = "approved";
    this.audit(caseId, "reviewer", "approved", `Approved by ${req.reviewer}${req.note ? `: ${req.note}` : ""}`);
    this.audit(caseId, "system", "webhook_sent", "package_approved sent to n8n (mock)");
    return this.getCase(caseId);
  }

  async downloadPackageJson(caseId: string) {
    const pkg = await this.getPackage(caseId);
    const blob = new Blob([JSON.stringify(pkg, null, 2)], { type: "application/json" });
    const a = document.createElement("a");
    a.href = URL.createObjectURL(blob);
    a.download = `sherlock-${caseId}.json`;
    a.click();
    URL.revokeObjectURL(a.href);
  }

  async listAudit(caseId: string) {
    this.tick();
    if (!this.audits.has(caseId) && caseId === this.golden.case.id) return clone(this.golden.audit);
    return clone(this.audits.get(caseId) ?? []).sort((a, b) => a.ts.localeCompare(b.ts));
  }

  async benchmark() {
    return this.golden.benchmark ? clone(this.golden.benchmark) : fail(404, "not_found", "No benchmark yet");
  }

  async reset() { this.seed(); return { ok: true as const }; }
  async getSettings() { return { ...this.settings }; }
  async putSettings(s: Settings) { this.settings = { ...s }; return { ...s }; }
}
