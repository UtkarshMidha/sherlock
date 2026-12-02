import { Check } from "lucide-react";
import type { CaseDetail } from "@/lib/types";
import { cn } from "@/lib/utils";

const STAGES = [
  { id: "received", label: "Received" },
  { id: "verified", label: "Identity verified" },
  { id: "run", label: "Sherlock run" },
  { id: "review", label: "Human review" },
  { id: "approved", label: "Approved" },
] as const;

/** Where the case is in the workflow, and what comes next (workflow-first layout). */
function stageIndex(c: CaseDetail): number {
  if (c.status === "approved" || c.status === "sent") return 5;
  if (c.status === "review") return 3;
  if (c.status === "running") return 2;
  if (c.identity_verified) return 2;
  return 1;
}

export function CaseProgress({ c }: { c: CaseDetail }) {
  const current = stageIndex(c);
  return (
    <ol aria-label="Case progress" className="flex flex-wrap items-center gap-x-2 gap-y-2 rounded-xl border bg-card px-4 py-3 shadow-sm">
      {STAGES.map((s, i) => {
        const done = i < current;
        const active = i === current;
        return (
          <li key={s.id} className="flex items-center gap-2" aria-current={active ? "step" : undefined}>
            <span
              className={cn(
                "flex size-6 items-center justify-center rounded-full border text-[11px] font-semibold tabular",
                done && "border-primary bg-primary text-primary-foreground",
                active && "border-primary bg-info-soft text-primary ring-4 ring-primary/10",
                !done && !active && "bg-surface text-muted-foreground",
              )}
            >
              {done ? <Check className="size-3.5" /> : i + 1}
            </span>
            {/* phones: only the current stage is named */}
            <span className={cn("text-sm", active ? "font-semibold text-foreground" : done ? "hidden text-foreground sm:inline" : "hidden text-muted-foreground sm:inline")}>{s.label}</span>
            {i < STAGES.length - 1 && <span aria-hidden className={cn("mx-1 h-px w-4 sm:w-10", done ? "bg-primary/50" : "bg-border")} />}
          </li>
        );
      })}
      {c.status === "failed" && <li className="ml-auto text-sm font-medium text-danger">Run failed: re-run to continue</li>}
    </ol>
  );
}
