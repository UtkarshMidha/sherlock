"use client";

import { useState } from "react";
import { motion } from "framer-motion";
import { Bot, Copy, Cog, Download, ListTree, SquareTerminal, UserCheck } from "lucide-react";
import { toast } from "sonner";
import { useAudit } from "@/lib/hooks/queries";
import type { AuditEvent } from "@/lib/types";
import { fmtDateTime, fmtUsd, humanize, modelShortName } from "@/lib/format";
import { Skeleton } from "@/components/ui/skeleton";
import { Button } from "@/components/ui/button";
import { cn } from "@/lib/utils";

const ACTOR: Record<AuditEvent["actor"], { icon: typeof Bot; label: string; cls: string; term: string }> = {
  system: { icon: Cog, label: "System", cls: "bg-surface text-muted-foreground", term: "text-terminal-muted" },
  agent: { icon: Bot, label: "Agent", cls: "bg-info-soft text-primary", term: "text-terminal-accent" },
  reviewer: { icon: UserCheck, label: "Reviewer", cls: "bg-success-soft text-success", term: "text-terminal-success" },
};

const ts = (iso: string) => {
  const d = new Date(iso);
  const p = new Intl.DateTimeFormat("en-GB", { timeZone: "Europe/Berlin", day: "2-digit", month: "2-digit", hour: "2-digit", minute: "2-digit", second: "2-digit" }).format(d);
  return `${p}.${String(d.getMilliseconds()).padStart(3, "0")}`;
};

const meta = (e: AuditEvent) =>
  [e.model && modelShortName(e.model), e.tokens != null && `${e.tokens.toLocaleString("en-US")} tok`, e.cost_usd != null && fmtUsd(e.cost_usd)].filter(Boolean).join(" · ");

const asLine = (e: AuditEvent) =>
  `${ts(e.ts)}  ${e.actor.toUpperCase().padEnd(8)} ${e.action.padEnd(18)} ${e.detail}${meta(e) ? `  [${meta(e)}]` : ""}${e.run_id ? `  run=${e.run_id}` : ""}`;

export function AuditTab({ caseId }: { caseId: string }) {
  const { data, isLoading, isError, refetch } = useAudit(caseId);
  const [actor, setActor] = useState<AuditEvent["actor"] | "all">("all");
  const [view, setView] = useState<"terminal" | "timeline">("terminal");
  if (isLoading) return <Skeleton className="h-64 w-full" />;
  if (isError || !data) return <p className="text-sm text-muted-foreground">Could not load the audit log. <button className="text-primary underline" onClick={() => refetch()}>Retry</button></p>;
  const rows = data.filter((e) => actor === "all" || e.actor === actor);
  const count = (a: AuditEvent["actor"]) => data.filter((e) => e.actor === a).length;
  const tokens = data.reduce((n, e) => n + (e.tokens ?? 0), 0);
  const cost = data.reduce((n, e) => n + (e.cost_usd ?? 0), 0);
  const text = rows.map(asLine).join("\n");

  const copy = () => navigator.clipboard.writeText(text).then(() => toast.success("Audit log copied"), () => toast.error("Could not copy"));
  const download = () => {
    const a = document.createElement("a");
    a.href = URL.createObjectURL(new Blob([text + "\n"], { type: "text/plain" }));
    a.download = `sherlock-audit-${caseId}.log`;
    a.click();
    URL.revokeObjectURL(a.href);
  };

  return (
    <div className="space-y-4">
      <div className="grid grid-cols-2 gap-3 md:grid-cols-5">
        {([["Events", String(data.length)], ["Reviewer actions", String(count("reviewer"))], ["Agent steps", String(count("agent"))], ["Model tokens", tokens.toLocaleString("en-US")], ["Model cost", fmtUsd(cost)]] as const).map(([k, v]) => (
          <div key={k} className="rounded-xl border bg-card p-3 shadow-sm"><p className="text-xs text-muted-foreground">{k}</p><p className="font-mono text-lg font-semibold tabular">{v}</p></div>
        ))}
      </div>

      <div className="flex flex-wrap items-center justify-between gap-3">
        <div className="flex gap-1.5">
          {(["all", "system", "agent", "reviewer"] as const).map((a) => (
            <button key={a} onClick={() => setActor(a)} aria-pressed={actor === a}
              className={cn("rounded-full border px-3 py-1 text-xs capitalize focus-visible:ring-2 focus-visible:ring-ring focus-visible:outline-none", actor === a ? "border-primary bg-info-soft text-primary" : "text-muted-foreground hover:bg-surface")}>
              {a} <span className="ml-0.5 tabular opacity-70">{a === "all" ? data.length : count(a)}</span>
            </button>
          ))}
        </div>
        <div role="group" aria-label="Audit view" className="inline-flex rounded-lg border bg-card p-0.5 text-xs">
          {([["terminal", "Terminal", SquareTerminal], ["timeline", "Timeline", ListTree]] as const).map(([v, label, Icon]) => (
            <button key={v} onClick={() => setView(v)} aria-pressed={view === v}
              className={cn("flex items-center gap-1.5 rounded-md px-2.5 py-1 font-medium focus-visible:ring-2 focus-visible:ring-ring focus-visible:outline-none", view === v ? "bg-primary text-primary-foreground" : "text-muted-foreground hover:text-foreground")}>
              <Icon className="size-3.5" /> {label}
            </button>
          ))}
        </div>
      </div>

      {rows.length === 0 ? (
        <p className="rounded-xl border border-dashed p-10 text-center text-sm text-muted-foreground">No audit events yet.</p>
      ) : view === "terminal" ? (
        <div className="overflow-hidden rounded-2xl border border-terminal bg-terminal text-terminal-foreground shadow-sm">
          <div className="flex items-center justify-between gap-3 border-b border-terminal-muted/20 px-4 py-2.5">
            <div className="flex items-center gap-3">
              <span className="flex gap-1.5" aria-hidden><span className="size-2.5 rounded-full bg-terminal-muted/40" /><span className="size-2.5 rounded-full bg-terminal-muted/40" /><span className="size-2.5 rounded-full bg-terminal-muted/40" /></span>
              <span className="font-mono text-xs text-terminal-muted">audit.log · {caseId}</span>
            </div>
            <div className="flex gap-1">
              <Button size="sm" variant="ghost" className="h-7 text-terminal-muted hover:bg-terminal-muted/15 hover:text-terminal-foreground" onClick={copy}><Copy /> Copy</Button>
              <Button size="sm" variant="ghost" className="h-7 text-terminal-muted hover:bg-terminal-muted/15 hover:text-terminal-foreground" onClick={download}><Download /> .log</Button>
            </div>
          </div>
          <div className="max-h-[560px] overflow-auto p-4 font-mono text-[12px] leading-6">
            {rows.map((e, i) => (
              <motion.div key={e.id} initial={{ opacity: 0 }} animate={{ opacity: 1 }} transition={{ delay: Math.min(i, 40) * 0.015 }} className="whitespace-pre-wrap break-words">
                <span className="text-terminal-muted">{ts(e.ts)}</span>{"  "}
                <span className={cn("inline-block w-[8ch] font-semibold", ACTOR[e.actor].term)}>{e.actor.toUpperCase()}</span>{" "}
                <span className="text-terminal-warn">{e.action}</span>{"  "}
                <span>{e.detail}</span>
                {meta(e) && <span className="text-terminal-muted">{"  "}[{meta(e)}]</span>}
                {e.run_id && <span className="text-terminal-muted">{"  "}run={e.run_id}</span>}
              </motion.div>
            ))}
            <div><span className="text-terminal-success">$</span> <span className="caret inline-block h-3.5 w-2 translate-y-0.5 bg-terminal-foreground/80" /></div>
          </div>
        </div>
      ) : (
        <ol className="relative space-y-4 border-l pl-6">
          {rows.map((e) => {
            const A = ACTOR[e.actor];
            return (
              <li key={e.id} className="relative">
                <span className={cn("absolute top-0 -left-[37px] flex size-6 items-center justify-center rounded-full border", A.cls)}>
                  <A.icon className="size-3.5" />
                </span>
                <div className="flex flex-wrap items-baseline gap-x-2">
                  <span className="text-sm font-medium">{humanize(e.action)}</span>
                  <span className="text-xs text-muted-foreground">{fmtDateTime(e.ts)} · {A.label}</span>
                </div>
                <p className="text-sm text-muted-foreground">{e.detail}</p>
                {meta(e) && <p className="text-[11px] text-muted-foreground">{meta(e)}</p>}
              </li>
            );
          })}
        </ol>
      )}
    </div>
  );
}
