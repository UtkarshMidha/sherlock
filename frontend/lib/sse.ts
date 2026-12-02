"use client";

import { useEffect, useReducer } from "react";
import { getApi } from "@/lib/api";
import type { Confusable, RunEvent, RunMetrics, SpanKind, StepId } from "@/lib/types";

export const STEPS: { id: StepId; label: string }[] = [
  { id: "intake", label: "Reading the request" },
  { id: "resolve", label: "Identifying the requester" },
  { id: "search", label: "Searching all systems" },
  { id: "classify", label: "Checking every record" },
  { id: "redact", label: "Protecting third parties" },
  { id: "compose", label: "Drafting the Art. 15 response" },
  { id: "verify", label: "Quality and leak checks" },
];

export interface StepState {
  state: "pending" | "running" | "done";
  label: string;
  summary?: string;
  duration_ms?: number;
  startedAt?: string;
}

export type ToolCallEvent = Extract<RunEvent, { type: "tool_call" }>;
export type ClassifiedEvent = Extract<RunEvent, { type: "item_classified" }>;

export interface RunStreamState {
  status: "idle" | "connecting" | "running" | "completed" | "failed";
  steps: Record<StepId, StepState>;
  toolCalls: ToolCallEvent[];
  classified: ClassifiedEvent[];
  confusables: Confusable[];
  redactions: { item_id: string; kind: SpanKind; replacement: string }[];
  logs: { level: "info" | "warn"; message: string }[];
  metrics: Partial<RunMetrics>;
  startedAt?: string;
  finishedAt?: string;
  error?: string;
  lastSeq: number;
}

const initial = (): RunStreamState => ({
  status: "idle",
  steps: Object.fromEntries(STEPS.map((s) => [s.id, { state: "pending", label: s.label }])) as Record<StepId, StepState>,
  toolCalls: [],
  classified: [],
  confusables: [],
  redactions: [],
  logs: [],
  metrics: {},
  lastSeq: 0,
});

type Action = { type: "reset" } | { type: "connecting" } | { type: "event"; e: RunEvent } | { type: "error"; message: string };

export function runReducer(s: RunStreamState, a: Action): RunStreamState {
  if (a.type === "reset") return initial();
  if (a.type === "connecting") return { ...s, status: s.status === "idle" ? "connecting" : s.status };
  if (a.type === "error") return { ...s, error: a.message };
  const e = a.e;
  if (e.seq <= s.lastSeq) return s;
  const n: RunStreamState = { ...s, lastSeq: e.seq, status: s.status === "completed" || s.status === "failed" ? s.status : "running" };
  switch (e.type) {
    case "run_started":
      n.startedAt = e.ts;
      break;
    case "step_started":
      n.steps = { ...s.steps, [e.step]: { ...s.steps[e.step], state: "running", label: e.label, startedAt: e.ts } };
      break;
    case "step_completed":
      n.steps = { ...s.steps, [e.step]: { ...s.steps[e.step], state: "done", summary: e.summary, duration_ms: e.duration_ms } };
      break;
    case "tool_call":
      n.toolCalls = [...s.toolCalls, e];
      n.metrics = { ...s.metrics, tool_calls: Math.max(s.metrics.tool_calls ?? 0, n.toolCalls.length) };
      break;
    case "confusable_excluded":
      n.confusables = [...s.confusables, { crm_id: e.crm_id, name: e.name, city: e.city, reason: e.reason }];
      break;
    case "item_classified":
      n.classified = [...s.classified, e];
      break;
    case "redaction":
      n.redactions = [...s.redactions, { item_id: e.item_id, kind: e.kind, replacement: e.replacement }];
      break;
    case "metrics":
      n.metrics = { ...s.metrics, ...e.metrics };
      break;
    case "log":
      n.logs = [...s.logs, { level: e.level, message: e.message }];
      break;
    case "run_completed":
      n.status = "completed";
      n.metrics = { ...s.metrics, ...e.metrics };
      n.finishedAt = e.ts;
      break;
    case "run_failed":
      n.status = "failed";
      n.error = e.error;
      n.finishedAt = e.ts;
      break;
  }
  return n;
}

/** Subscribes to a run's event stream (live SSE, or timed replay in mock/replay) and reduces it to UI state. */
export function useRunStream(runId: string | null | undefined, onDone?: () => void) {
  const [state, dispatch] = useReducer(runReducer, undefined, initial);

  useEffect(() => {
    dispatch({ type: "reset" });
    if (!runId) return;
    let unsub: (() => void) | null = null;
    let cancelled = false;
    dispatch({ type: "connecting" });
    getApi().then((api) => {
      if (cancelled) return;
      unsub = api.streamRun(runId, 0, {
        onEvent: (e) => {
          dispatch({ type: "event", e });
          if (e.type === "run_completed" || e.type === "run_failed") onDone?.();
        },
        onError: (message) => dispatch({ type: "error", message }),
      });
    });
    return () => {
      cancelled = true;
      unsub?.();
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps -- onDone is a callback, not a stream input
  }, [runId]);

  return state;
}
