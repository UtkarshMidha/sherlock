"use client";

import { useEffect, useState } from "react";
import { useQueryClient } from "@tanstack/react-query";
import { AnimatePresence, motion } from "framer-motion";
import {
  ArrowRight, Check, ChevronDown, CircleCheck, FileSearch, FileText, Fingerprint, GitBranch, Layers, Loader2, Mail, ScanEye, ScanSearch,
  Search, ShieldCheck, ShieldOff, Sparkles, UserX,
} from "lucide-react";
import { qk, useHealth, usePackage } from "@/lib/hooks/queries";
import { STEPS, useRunStream, type RunStreamState, type ToolCallEvent } from "@/lib/sse";
import type { CaseDetail, StepId } from "@/lib/types";
import { fmtSecs, humanize, itemRef, modelShortName, SOURCE_LABEL } from "@/lib/format";
import { Button } from "@/components/ui/button";
import { Progress } from "@/components/ui/progress";
import { RelationBadge } from "@/components/shell/badges";
import type { Tab } from "@/components/case/tabs";
import { AnimatedNumber } from "./AnimatedNumber";
import { SherlockMark } from "@/components/brand/SherlockMark";
import { cn } from "@/lib/utils";

const STEP_ICON: Record<StepId, typeof Mail> = {
  intake: Mail, resolve: Fingerprint, search: ScanSearch, classify: FileSearch, redact: ShieldOff, compose: FileText, verify: ShieldCheck,
};

const fade = { initial: { opacity: 0, y: 6 }, animate: { opacity: 1, y: 0 }, transition: { duration: 0.25, ease: "easeOut" as const } };

export function RunTab({ c, setTab }: { c: CaseDetail; setTab: (t: Tab) => void }) {
  const qc = useQueryClient();
  const runId = c.latest_run_id;
  const s = useRunStream(runId, () => {
    qc.invalidateQueries({ queryKey: qk.case(c.id) });
    qc.invalidateQueries({ queryKey: qk.findings(c.id) });
    qc.invalidateQueries({ queryKey: qk.pkg(c.id) });
    qc.invalidateQueries({ queryKey: qk.cases });
  });

  if (!runId) {
    return (
      <div className="flex flex-col items-center rounded-2xl border border-dashed px-6 py-14 text-center">
        <SherlockMark size={88} title="" />
        <p className="mt-4 font-display text-2xl">Nothing searched yet</p>
        <p className="mt-1 max-w-md text-sm text-muted-foreground">
          {c.identity_verified ? "Press Run Sherlock below. It searches every system for this requester and shows each step here, live." : "Verify the requester's identity first. Then Sherlock can search every system."}
        </p>
      </div>
    );
  }

  return (
    <div className="space-y-6">
      <AnimatePresence>{s.status === "completed" && <CompletionBanner s={s} caseId={c.id} onReview={() => setTab("findings")} />}</AnimatePresence>
      {s.status === "failed" && (
        <div role="alert" className="rounded-xl border border-danger/30 bg-danger-soft p-4 text-sm text-danger">The run failed: {s.error}</div>
      )}
      <div className="grid gap-6 lg:grid-cols-[1fr_340px]">
        <RunTimeline s={s} />
        <div className="space-y-6">
          {(s.status === "running" || s.status === "connecting") && (
            <motion.div {...fade} className="flex items-center gap-4 rounded-xl border bg-info-soft p-4 shadow-sm">
              <SherlockMark size={64} scanning title="Sherlock is investigating" />
              <div>
                <p className="text-sm font-semibold text-subject-foreground">Sherlock is investigating</p>
                <p className="text-xs text-muted-foreground">Searching every system for this requester.</p>
              </div>
            </motion.div>
          )}
          <LiveCounters s={s} />
          <AgentsCard />
        </div>
      </div>
    </div>
  );
}

function CompletionBanner({ s, caseId, onReview }: { s: RunStreamState; caseId: string; onReview: () => void }) {
  const m = s.metrics;
  const { data: pkg } = usePackage(caseId);
  const leak = pkg?.qa.checks.find((x) => x.id === "leak_check");
  const leakText = !leak ? "leak check pending" : leak.status === "pass" ? "no data of others exposed" : `leak check: ${leak.status}`;
  return (
    <motion.div {...fade} className="flex flex-wrap items-center justify-between gap-4 rounded-xl border border-success/30 bg-success-soft px-5 py-4 shadow-sm">
      <div className="flex items-center gap-3">
        <CircleCheck className="size-5 text-success" />
        <p className="text-sm">
          <span className="font-semibold">Draft ready in {m.duration_s?.toFixed(0)} seconds</span>
          <span className="text-muted-foreground">
            {" "}· {m.items_included} records · {m.redactions} passages blacked out ·{" "}
            <span className={cn("font-medium", leak?.status === "pass" ? "text-success" : "text-danger")}>{leakText}</span>
            {m.needs_review ? <span className="font-medium text-warning-strong"> · {m.needs_review} to review</span> : null}
          </span>
        </p>
      </div>
      <Button onClick={onReview}>Review findings <ArrowRight /></Button>
    </motion.div>
  );
}

function RunTimeline({ s }: { s: RunStreamState }) {
  return (
    <ol className="rounded-2xl border bg-card p-4 shadow-sm sm:p-6">
      {STEPS.map(({ id }, i) => {
        const st = s.steps[id];
        const Icon = STEP_ICON[id];
        const calls = s.toolCalls.filter((t) => t.step === id);
        return (
          <li key={id} className="relative flex gap-4 pb-7 last:pb-0">
            {i < STEPS.length - 1 && <span className={cn("absolute top-10 left-[19px] h-[calc(100%-40px)] w-px transition-colors duration-500", st.state === "done" ? "bg-primary/40" : "bg-border")} />}
            <span
              className={cn(
                "flex size-10 shrink-0 items-center justify-center rounded-full border transition-colors duration-300",
                st.state === "done" && "border-primary bg-primary text-primary-foreground",
                st.state === "running" && "border-primary bg-info-soft text-primary ring-4 ring-primary/15",
                st.state === "pending" && "bg-surface text-muted-foreground",
              )}
            >
              {st.state === "done" ? <Check className="size-4" /> : st.state === "running" ? <Loader2 className="size-4 animate-spin" /> : <Icon className="size-4" strokeWidth={1.75} />}
            </span>
            <div className="min-w-0 flex-1 pt-2">
              <div className="flex items-baseline justify-between gap-2">
                <p className={cn("text-[15px] font-medium", st.state === "pending" && "text-muted-foreground")}>{STEPS[i].label}</p>
                {st.duration_ms != null && <span className="text-xs text-muted-foreground tabular">{fmtSecs(st.duration_ms)}</span>}
              </div>
              {st.summary && <motion.p {...fade} className="mt-0.5 text-sm text-muted-foreground">{st.summary}</motion.p>}
              {id === "resolve" && s.confusables.length > 0 && (
                <ul className="mt-3 space-y-1.5">
                  <AnimatePresence initial={false}>
                    {s.confusables.map((x) => (
                      <motion.li key={x.crm_id} {...fade} className="flex items-start gap-2 text-sm">
                        <UserX className="mt-0.5 size-4 shrink-0 text-warning-strong" />
                        <span><span className="font-medium">Not the same person: {x.name}</span> <span className="text-muted-foreground">from {x.city}. {x.reason}</span></span>
                      </motion.li>
                    ))}
                  </AnimatePresence>
                </ul>
              )}
              {calls.length > 0 && (
                <div className="mt-3 space-y-2">
                  <AnimatePresence initial={false}>
                    {calls.map((t) => <ToolMessage key={t.seq} t={t} />)}
                  </AnimatePresence>
                </div>
              )}
              {id === "classify" && st.state !== "pending" && <ClassifyProgress s={s} />}
              {id === "redact" && s.redactions.length > 0 && st.state === "running" && (
                <p className="mt-2 text-sm text-muted-foreground">
                  Blacking out other people in {itemRef(s.redactions.at(-1)!.item_id)}{" "}
                  <span className="rounded bg-redact px-1.5 py-px text-xs text-redact-foreground">{s.redactions.at(-1)!.replacement}</span>
                </p>
              )}
            </div>
          </li>
        );
      })}
    </ol>
  );
}

const plural = (n: number, one: string, many = `${one}s`) => `${n} ${n === 1 ? one : many}`;

/** A tool call told as a sentence: who did what, and what came back. */
function describe(t: ToolCallEvent): { who: string; icon: typeof Mail; text: React.ReactNode; result?: string; agent: boolean } {
  const a = t.args as Record<string, unknown>;
  const n = t.result_count;
  switch (t.tool) {
    case "identifier_sweep":
      return { who: "Sherlock", icon: Layers, agent: false, text: `Checked every system for the requester's ${a.identifiers ?? ""} known identifiers`.replace("  ", " "), result: `${plural(n, "record")} found` };
    case "thread_expansion":
      return { who: "Sherlock", icon: GitBranch, agent: false, text: `Followed ${plural(Number(a.threads ?? 0), "conversation thread")}`, result: `${plural(n, "record")} in those threads` };
    case "search_items": {
      const src = Array.isArray(a.sources) && a.sources.length ? a.sources.map((x) => SOURCE_LABEL[x as keyof typeof SOURCE_LABEL] ?? String(x)).join(", ") : "all systems";
      return {
        who: "Search agent", icon: Search, agent: true,
        text: <>Searched {src} for <q className="font-medium text-foreground">{String(a.query ?? "")}</q>{a.mode === "semantic" ? ", by meaning" : ""}</>,
        result: n ? `${plural(n, "match", "matches")}` : "Nothing new",
      };
    }
    case "get_item":
      return { who: "Search agent", icon: FileText, agent: true, text: `Opened ${itemRef(String(a.item_id ?? ""))} to read it in full` };
    case "finish":
      return { who: "Search agent", icon: CircleCheck, agent: true, text: a.reason ? `Done searching: ${String(a.reason)}` : "Done searching" };
    case "read_image":
      return { who: "Image reader", icon: ScanEye, agent: true, text: `Read the image in ${itemRef(String(a.item_id ?? ""))}`, result: n ? `${plural(n, "name")} to black out` : "No other people in it" };
    case "read_letter":
      return { who: "Image reader", icon: ScanEye, agent: true, text: "Read the scanned letter", result: `${plural(n, "line")} transcribed` };
    default:
      return { who: "Sherlock", icon: Sparkles, agent: true, text: humanize(t.tool), result: plural(n, "result") };
  }
}

function ToolMessage({ t }: { t: ToolCallEvent }) {
  const m = describe(t);
  return (
    <motion.div {...fade} className="flex items-start gap-2.5">
      <span className={cn("mt-1 flex size-6 shrink-0 items-center justify-center rounded-full", m.agent ? "bg-primary text-primary-foreground" : "border bg-surface text-muted-foreground")}>
        <m.icon className="size-3.5" />
      </span>
      <div className="min-w-0 rounded-2xl rounded-tl-md border bg-surface px-3.5 py-2">
        <p className="text-[11px] font-medium text-muted-foreground">{m.who}</p>
        <p className="text-sm">{m.text}</p>
        {m.result && <p className="mt-0.5 text-xs font-medium text-primary">{m.result}</p>}
      </div>
    </motion.div>
  );
}

function ClassifyProgress({ s }: { s: RunStreamState }) {
  const total = s.metrics.candidates ?? s.classified.length;
  const done = s.steps.classify.state === "done" ? total : Math.min(total, s.classified.length);
  const recent = s.classified.slice(-4).reverse();
  return (
    <div className="mt-3 space-y-2">
      <div className="flex items-center gap-3">
        <Progress value={total ? (done / total) * 100 : 0} className="h-1.5" />
        <span className="shrink-0 text-xs text-muted-foreground tabular">{done} of {total}</span>
      </div>
      <ul className="space-y-1">
        <AnimatePresence initial={false}>
          {recent.map((e) => (
            <motion.li key={e.seq} {...fade} layout className="flex items-center justify-between gap-2 text-sm">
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
    ["Different person", m.excluded_other_person ?? 0, undefined, "text-danger"],
    ["Blacked out", m.redactions ?? 0],
    ["Agent actions", m.tool_calls ?? s.toolCalls.length],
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

const VISION_FALLBACK = "nvidia/Nemotron-3.5-Super-VL"; // backend config model_vision; /api/health does not list it yet

/** The models behind this run: the search agent up front, the rest one click away. */
function AgentsCard() {
  const { data: h } = useHealth();
  const [open, setOpen] = useState(false);
  if (!h) return null;
  const agents = [
    { role: "Search agent", does: "Plans the searches and decides what belongs to the requester", model: h.models.agent, icon: Sparkles },
    { role: "Image reader", does: "Reads photos and scanned letters", model: h.models.vision ?? VISION_FALLBACK, icon: ScanEye },
    { role: "Semantic search", does: "Finds records by meaning, not only by keywords", model: h.models.embed, icon: Search },
    ...(h.models.judge ? [{ role: "Independent reviewer", does: "Checks the draft before you see it", model: h.models.judge, icon: ShieldCheck }] : []),
  ];
  return (
    <div className="rounded-xl border bg-card shadow-sm">
      <div className="px-5 pt-5">
        <h3 className="text-sm font-semibold">Model</h3>
        <p className="text-xs text-muted-foreground">{h.provider}</p>
      </div>
      <ul className="px-5 pt-3">
        <AgentRow a={agents[0]} />
        <AnimatePresence initial={false}>
          {open && agents.slice(1).map((a, i) => (
            <motion.li key={a.role} initial={{ opacity: 0, height: 0 }} animate={{ opacity: 1, height: "auto", transition: { delay: i * 0.05 } }} exit={{ opacity: 0, height: 0 }} className="overflow-hidden">
              <AgentRow a={a} as="div" />
            </motion.li>
          ))}
        </AnimatePresence>
      </ul>
      <button
        onClick={() => setOpen((o) => !o)}
        aria-expanded={open}
        className="mt-2 flex w-full items-center justify-center gap-1.5 border-t px-5 py-2.5 text-xs font-medium text-muted-foreground transition-colors hover:bg-surface hover:text-foreground focus-visible:ring-2 focus-visible:ring-ring focus-visible:outline-none focus-visible:ring-inset"
      >
        {open ? "Hide agents" : `Show all ${agents.length} agents`}
        <ChevronDown className={cn("size-3.5 transition-transform duration-200", open && "rotate-180")} />
      </button>
    </div>
  );
}

function AgentRow({ a, as: As = "li" }: { a: { role: string; does: string; model: string; icon: typeof Mail }; as?: "li" | "div" }) {
  return (
    <As className="flex items-start gap-3 py-2.5">
      <span className="flex size-8 shrink-0 items-center justify-center rounded-lg bg-info-soft text-primary"><a.icon className="size-4" /></span>
      <div className="min-w-0">
        <p className="text-sm font-medium">{modelShortName(a.model)}</p>
        <p className="text-xs text-muted-foreground"><span className="font-medium text-foreground/80">{a.role}</span> · {a.does}</p>
      </div>
    </As>
  );
}
