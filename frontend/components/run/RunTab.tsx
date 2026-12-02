"use client";

import { useEffect, useState } from "react";
import { useQueryClient } from "@tanstack/react-query";
import { AnimatePresence, motion } from "framer-motion";
import {
  ArrowRight, Check, CircleCheck, FileSearch, FileText, Fingerprint, Loader2, Mail, Play, ScanEye, ScanSearch, ShieldCheck, ShieldOff, UserX,
} from "lucide-react";
import { qk, useHealth, usePackage } from "@/lib/hooks/queries";
import { STEPS, useRunStream, type RunStreamState, type ToolCallEvent } from "@/lib/sse";
import type { CaseDetail, StepId } from "@/lib/types";
import { fmtSecs, fmtUsd, modelShortName } from "@/lib/format";
import { Button } from "@/components/ui/button";
import { Progress } from "@/components/ui/progress";
import { RelationBadge } from "@/components/shell/badges";
import { useStartRun } from "@/components/case/CaseHeader";
import type { Tab } from "@/components/case/tabs";
import { AnimatedNumber } from "./AnimatedNumber";
import { SherlockMark } from "@/components/brand/SherlockMark";
import { cn } from "@/lib/utils";

const STEP_ICON: Record<StepId, typeof Mail> = {
  intake: Mail, resolve: Fingerprint, search: ScanSearch, classify: FileSearch, redact: ShieldOff, compose: FileText, verify: ShieldCheck,
};

const fade = { initial: { opacity: 0, y: 4 }, animate: { opacity: 1, y: 0 }, transition: { duration: 0.2, ease: "easeOut" as const } };

export function RunTab({ c, setTab }: { c: CaseDetail; setTab: (t: Tab) => void }) {
  const qc = useQueryClient();
  const runId = c.latest_run_id;
  const s = useRunStream(runId, () => {
    qc.invalidateQueries({ queryKey: qk.case(c.id) });
    qc.invalidateQueries({ queryKey: qk.findings(c.id) });
    qc.invalidateQueries({ queryKey: qk.pkg(c.id) });
    qc.invalidateQueries({ queryKey: qk.cases });
  });
  const start = useStartRun(c.id);

  if (!runId) {
    return (
      <div className="rounded-xl border border-dashed p-12 text-center">
        <p className="text-sm text-muted-foreground">
          {c.identity_verified ? "No run yet. Start Sherlock to search all systems for this requester." : "Verify the requester's identity first, then run Sherlock."}
        </p>
        <Button className="mt-4" onClick={() => start.mutate()} disabled={!c.identity_verified || start.isPending}>
          <Play /> Run Sherlock
        </Button>
      </div>
    );
  }

  return (
    <div className="space-y-6">
      <AnimatePresence>{s.status === "completed" && <CompletionBanner s={s} caseId={c.id} onReview={() => setTab("findings")} />}</AnimatePresence>
      {s.status === "failed" && (
        <div role="alert" className="rounded-xl border border-danger/30 bg-danger-soft p-4 text-sm text-danger">Run failed: {s.error}</div>
      )}
      <div className="grid gap-6 lg:grid-cols-[1fr_340px]">
        <RunTimeline s={s} />
        <div className="space-y-6">
          {(s.status === "running" || s.status === "connecting") && (
            <div className="flex items-center gap-4 rounded-xl border bg-info-soft p-4 shadow-sm">
              <SherlockMark size={64} scanning title="Sherlock is investigating" />
              <div>
                <p className="text-sm font-semibold text-subject-foreground">Sherlock is investigating</p>
                <p className="text-xs text-muted-foreground">Searching every system for this requester.</p>
              </div>
            </div>
          )}
          <LiveCounters s={s} />
          <ModelCard />
        </div>
      </div>
    </div>
  );
}

function CompletionBanner({ s, caseId, onReview }: { s: RunStreamState; caseId: string; onReview: () => void }) {
  const m = s.metrics;
  const { data: pkg } = usePackage(caseId);
  const leak = pkg?.qa.checks.find((x) => x.id === "leak_check");
  const leakText = !leak ? "leak check pending" : leak.status === "pass" ? "0 leaks" : `leak check ${leak.status}`;
  return (
    <motion.div {...fade} className="flex flex-wrap items-center justify-between gap-4 rounded-xl border border-success/30 bg-success-soft px-5 py-4 shadow-sm">
      <div className="flex items-center gap-3">
        <CircleCheck className="size-5 text-success" />
        <p className="text-sm">
          <span className="font-semibold">Draft ready in {m.duration_s?.toFixed(0)}s for {fmtUsd(m.cost_usd)}</span>
          <span className="text-muted-foreground">: {m.items_included} records · {m.redactions} redactions · <span className={cn("font-medium", leak?.status === "pass" ? "text-success" : "text-danger")}>{leakText}</span>{m.needs_review ? <span className="font-medium text-warning-strong"> · {m.needs_review} to review</span> : null}</span>
        </p>
      </div>
      <Button onClick={onReview}>Review findings <ArrowRight /></Button>
    </motion.div>
  );
}

function RunTimeline({ s }: { s: RunStreamState }) {
  return (
    <ol className="rounded-xl border bg-card p-5 shadow-sm">
      {STEPS.map(({ id }, i) => {
        const st = s.steps[id];
        const Icon = STEP_ICON[id];
        return (
          <li key={id} className="relative flex gap-4 pb-6 last:pb-0">
            {i < STEPS.length - 1 && <span className={cn("absolute top-9 left-[17px] h-[calc(100%-36px)] w-px", st.state === "done" ? "bg-primary/40" : "bg-border")} />}
            <span
              className={cn(
                "flex size-9 shrink-0 items-center justify-center rounded-full border transition-colors",
                st.state === "done" && "border-primary bg-primary text-primary-foreground",
                st.state === "running" && "border-primary bg-info-soft text-primary ring-4 ring-primary/15 animate-pulse motion-reduce:animate-none",
                st.state === "pending" && "bg-surface text-muted-foreground",
              )}
            >
              {st.state === "done" ? <Check className="size-4" /> : st.state === "running" ? <Loader2 className="size-4 animate-spin" /> : <Icon className="size-4" strokeWidth={1.75} />}
            </span>
            <div className="min-w-0 flex-1 pt-1.5">
              <div className="flex items-baseline justify-between gap-2">
                <p className={cn("text-sm font-medium", st.state === "pending" && "text-muted-foreground")}>{st.label}</p>
                {st.duration_ms != null && <span className="font-mono text-xs text-muted-foreground tabular">{fmtSecs(st.duration_ms)}</span>}
              </div>
              {st.summary && <motion.p {...fade} className="mt-0.5 text-sm text-muted-foreground">{st.summary}</motion.p>}
              {id === "resolve" && s.confusables.length > 0 && (
                <ul className="mt-2 space-y-1">
                  <AnimatePresence initial={false}>
                    {s.confusables.map((x) => (
                      <motion.li key={x.crm_id} {...fade} className="flex items-center gap-2 text-xs">
                        <UserX className="size-3.5 text-warning-strong" />
                        <span className="font-medium">Excluded {x.name}</span>
                        <span className="text-muted-foreground">({x.city}, <span className="font-mono">{x.crm_id}</span>): {x.reason}</span>
                      </motion.li>
                    ))}
                  </AnimatePresence>
                </ul>
              )}
              {s.toolCalls.some((t) => t.step === id) && (
                <div className="mt-2 flex flex-col items-start gap-1.5">
                  <AnimatePresence initial={false}>
                    {s.toolCalls.filter((t) => t.step === id).map((t) => <ToolCallChip key={t.seq} t={t} />)}
                  </AnimatePresence>
                </div>
              )}
              {id === "classify" && st.state !== "pending" && <ClassifyProgress s={s} />}
              {id === "redact" && s.redactions.length > 0 && st.state === "running" && (
                <p className="mt-1 font-mono text-xs text-muted-foreground">
                  latest: {s.redactions.at(-1)!.item_id} → <span className="rounded bg-redact px-1 py-px text-redact-foreground">{s.redactions.at(-1)!.replacement}</span>
                </p>
              )}
            </div>
          </li>
        );
      })}
    </ol>
  );
}

function ToolCallChip({ t }: { t: ToolCallEvent }) {
  const agent = !["identifier_sweep", "thread_expansion"].includes(t.tool);
  const vision = t.tool === "read_image" || t.tool === "read_letter";
  const arg = t.args.query ?? t.args.item_id ?? t.args.reason ?? Object.entries(t.args).map(([k, v]) => `${k}: ${v}`).join(", ");
  return (
    <motion.span
      {...fade}
      className={cn(
        "max-w-full truncate rounded-md border px-2 py-1 font-mono text-xs",
        agent ? "border-primary/30 bg-info-soft text-subject-foreground" : "bg-surface text-muted-foreground",
      )}
      title={JSON.stringify(t.args)}
    >
      {vision && <ScanEye className="mr-1 inline size-3.5 align-[-2px]" aria-label="Read by Nemotron VL" />}
      {t.tool}({typeof arg === "string" && (t.args.query || t.args.item_id) ? `"${arg}"` : String(arg)}) → {t.result_count}
      {t.tool === "read_image" && " third-party boxes"}
      {t.tool === "read_letter" && " lines"}
      <span className="ml-2 text-muted-foreground">{t.duration_ms}ms</span>
    </motion.span>
  );
}

function ClassifyProgress({ s }: { s: RunStreamState }) {
  const total = s.metrics.candidates ?? s.classified.length;
  const done = s.steps.classify.state === "done" ? total : Math.min(total, s.classified.length);
  const recent = s.classified.slice(-4).reverse();
  return (
    <div className="mt-2 space-y-2">
      <div className="flex items-center gap-3">
        <Progress value={total ? (done / total) * 100 : 0} className="h-1.5" />
        <span className="shrink-0 font-mono text-xs text-muted-foreground tabular">{done} / {total}</span>
      </div>
      <ul className="space-y-1">
        <AnimatePresence initial={false}>
          {recent.map((e) => (
            <motion.li key={e.seq} {...fade} layout className="flex items-center justify-between gap-2 text-xs">
              <span className="truncate">{e.title}</span>
              <RelationBadge relation={e.relation} />
            </motion.li>
          ))}
        </AnimatePresence>
      </ul>
    </div>
  );
}

function useElapsed(s: RunStreamState) {
  const [now, setNow] = useState(() => Date.now());
  useEffect(() => {
    if (s.status !== "running") return;
    const t = setInterval(() => setNow(Date.now()), 250);
    return () => clearInterval(t);
  }, [s.status]);
  if (s.metrics.duration_s != null && s.status === "completed") return s.metrics.duration_s;
  if (!s.startedAt) return 0;
  return Math.max(0, (now - Date.parse(s.startedAt)) / 1000);
}

function LiveCounters({ s }: { s: RunStreamState }) {
  const m = s.metrics;
  const elapsed = useElapsed(s);
  const rows: [string, number, ((n: number) => string)?, string?][] = [
    ["Records scanned", m.items_scanned ?? 0],
    ["Candidates", m.candidates ?? 0],
    ["Included", m.items_included ?? 0],
    ["Excluded (different person)", m.excluded_other_person ?? 0, undefined, "text-danger"],
    ["Redactions", m.redactions ?? 0],
    ["Tool calls", m.tool_calls ?? s.toolCalls.length],
    ["Tokens", (m.tokens_in ?? 0) + (m.tokens_out ?? 0)],
    ["Cost", m.cost_usd ?? 0, (n) => `$${n.toFixed(4)}`],
    ["Elapsed", elapsed, (n) => `${n.toFixed(1)}s`],
  ];
  return (
    <div className="rounded-xl border bg-card p-5 shadow-sm">
      <h3 className="mb-3 text-sm font-semibold">Live counters</h3>
      <dl className="grid grid-cols-2 gap-x-4 gap-y-3">
        {rows.map(([label, v, f, cls]) => (
          <div key={label}>
            <dt className="text-xs text-muted-foreground">{label}</dt>
            <dd className={cn("font-mono text-xl font-semibold", cls)}>
              {label === "Elapsed" ? <span className="tabular">{f!(v)}</span> : <AnimatedNumber value={v} format={f} />}
            </dd>
          </div>
        ))}
      </dl>
    </div>
  );
}

function ModelCard() {
  const { data: h } = useHealth();
  if (!h) return null;
  return (
    <div className="rounded-xl border bg-card p-5 text-sm shadow-sm">
      <h3 className="mb-3 font-semibold">Model</h3>
      <dl className="grid grid-cols-[90px_1fr] gap-y-1.5">
        <dt className="text-muted-foreground">Agent</dt><dd className="font-medium">{modelShortName(h.models.agent)}</dd>
        <dt className="text-muted-foreground">Judge</dt><dd>{h.models.judge ? modelShortName(h.models.judge) : "–"}</dd>
        <dt className="text-muted-foreground">Embeddings</dt><dd>{modelShortName(h.models.embed)}</dd>
        <dt className="text-muted-foreground">Provider</dt><dd>{h.provider} · {h.endpoint_label}</dd>
        <dt className="text-muted-foreground">Residency</dt><dd>{h.data_residency}</dd>
        <dt className="text-muted-foreground">Retention</dt><dd>{h.zdr_enabled ? "Zero data retention on" : "ZDR off"}</dd>
      </dl>
    </div>
  );
}
