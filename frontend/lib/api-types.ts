import type {
  ApproveRequest, AuditEvent, BenchmarkResult, CaseDetail, CaseSummary, CreateCaseRequest, Finding, FindingPatch,
  GoldenRun, Health, ItemDetail, Package, Run, RunEvent, Settings, Span, SpanPatch, VerifyRequest,
} from "@/lib/types";

export class ApiRequestError extends Error {
  constructor(public status: number, public code: string, message: string) {
    super(message);
  }
}

export interface StreamHandlers {
  onEvent: (e: RunEvent) => void;
  onError?: (message: string) => void;
}

/** One function per PRD §10.3 endpoint. Implemented by the live client and the mock/replay engine. */
export interface Api {
  health(): Promise<Health>;
  listCases(): Promise<CaseSummary[]>;
  createCase(req: CreateCaseRequest): Promise<CaseDetail>;
  getCase(id: string): Promise<CaseDetail>;
  verify(id: string, req: VerifyRequest): Promise<CaseDetail>;
  startRun(caseId: string): Promise<{ run_id: string }>;
  getRun(runId: string): Promise<Run>;
  /** Returns an unsubscribe function. */
  streamRun(runId: string, fromSeq: number, h: StreamHandlers): () => void;
  exportRun(runId: string): Promise<GoldenRun>;
  listFindings(caseId: string): Promise<Finding[]>;
  getItem(caseId: string, itemId: string): Promise<ItemDetail>;
  patchFinding(caseId: string, itemId: string, patch: FindingPatch): Promise<Finding>;
  patchSpan(caseId: string, spanId: string, patch: SpanPatch): Promise<Span>;
  getPackage(caseId: string): Promise<Package>;
  approve(caseId: string, req: ApproveRequest): Promise<CaseDetail>;
  downloadPackageJson(caseId: string): Promise<void>;
  listAudit(caseId: string): Promise<AuditEvent[]>;
  benchmark(): Promise<BenchmarkResult>;
  simulateEmail(subjectId?: string): Promise<CaseDetail>;
  simulateLetter(): Promise<CaseDetail>;
  reset(): Promise<{ ok: true }>;
  getSettings(): Promise<Settings>;
  putSettings(s: Settings): Promise<Settings>;
}
