"use client";

import { useState } from "react";
import { Bot, Cog, UserCheck } from "lucide-react";
import { useAudit } from "@/lib/hooks/queries";
import type { AuditEvent } from "@/lib/types";
import { fmtDateTime, fmtUsd, modelShortName } from "@/lib/format";
import { Skeleton } from "@/components/ui/skeleton";
import { cn } from "@/lib/utils";

const ACTOR: Record<AuditEvent["actor"], { icon: typeof Bot; label: string; cls: string }> = {
  system: { icon: Cog, label: "System", cls: "bg-surface text-muted-foreground" },
  agent: { icon: Bot, label: "Agent", cls: "bg-info-soft text-primary" },
  reviewer: { icon: UserCheck, label: "Reviewer", cls: "bg-success-soft text-success" },
};

export function AuditTab({ caseId }: { caseId: string }) {
  const { data, isLoading, isError, refetch } = useAudit(caseId);
  const [actor, setActor] = useState<AuditEvent["actor"] | "all">("all");
  if (isLoading) return <Skeleton className="h-64 w-full" />;
  if (isError || !data) return <p className="text-sm text-muted-foreground">Could not load the audit log. <button className="text-primary underline" onClick={() => refetch()}>Retry</button></p>;
  const rows = data.filter((e) => actor === "all" || e.actor === actor);
  const count = (a: AuditEvent["actor"]) => data.filter((e) => e.actor === a).length;
  const tokens = data.reduce((n, e) => n + (e.tokens ?? 0), 0);
  const cost = data.reduce((n, e) => n + (e.cost_usd ?? 0), 0);

  return (
    <div className="space-y-4">
      <div className="grid grid-cols-2 gap-3 md:grid-cols-5">
        {([["Events", String(data.length)], ["Reviewer actions", String(count("reviewer"))], ["Agent steps", String(count("agent"))], ["Model tokens", tokens.toLocaleString("en-US")], ["Model cost", fmtUsd(cost)]] as const).map(([k, v]) => (
          <div key={k} className="rounded-xl border bg-card p-3 shadow-sm"><p className="text-xs text-muted-foreground">{k}</p><p className="font-mono text-lg font-semibold tabular">{v}</p></div>
        ))}
      </div>
      <div className="flex gap-1.5">
        {(["all", "system", "agent", "reviewer"] as const).map((a) => (
          <button key={a} onClick={() => setActor(a)} aria-pressed={actor === a}
            className={cn("rounded-full border px-3 py-1 text-xs capitalize focus-visible:ring-2 focus-visible:ring-ring focus-visible:outline-none", actor === a ? "border-primary bg-info-soft text-primary" : "text-muted-foreground hover:bg-surface")}>
            {a}
          </button>
        ))}
      </div>
      {rows.length === 0 ? (
        <p className="rounded-xl border border-dashed p-10 text-center text-sm text-muted-foreground">No audit events yet.</p>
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
                  <span className="font-mono text-xs font-medium">{e.action}</span>
                  <span className="text-xs text-muted-foreground">{fmtDateTime(e.ts)} · {A.label}</span>
                </div>
                <p className="text-sm">{e.detail}</p>
                {(e.model || e.tokens != null || e.cost_usd != null) && (
                  <p className="font-mono text-[11px] text-muted-foreground">
                    {[e.model && modelShortName(e.model), e.tokens != null && `${e.tokens} tok`, e.cost_usd != null && fmtUsd(e.cost_usd)].filter(Boolean).join(" · ")}
                  </p>
                )}
              </li>
            );
          })}
        </ol>
      )}
    </div>
  );
}
