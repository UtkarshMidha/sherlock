"use client";

import { useState } from "react";
import { useMutation, useQueryClient } from "@tanstack/react-query";
import { Image as ImageIcon, Search, Sparkles, TriangleAlert } from "lucide-react";
import { Button } from "@/components/ui/button";
import { toast } from "sonner";
import { api } from "@/lib/api";
import { qk, useFindings } from "@/lib/hooks/queries";
import type { CaseDetail, Finding, FindingPatch } from "@/lib/types";
import { motion } from "framer-motion";
import { CATEGORY_LABEL, fmtDate, itemRef } from "@/lib/format";
import { Input } from "@/components/ui/input";
import { Switch } from "@/components/ui/switch";
import { Skeleton } from "@/components/ui/skeleton";
import { Chip, RelationBadge, SourceIcon } from "@/components/shell/badges";
import { ItemDrawer } from "./ItemDrawer";
import { cn } from "@/lib/utils";

type Filter = "all" | "included" | "review" | "excluded" | "other" | "images";
const FILTERS: { id: Filter; label: string; test: (f: Finding) => boolean }[] = [
  { id: "all", label: "All", test: () => true },
  { id: "included", label: "Included", test: (f) => f.included },
  { id: "review", label: "Needs review", test: (f) => f.included && f.needs_review },
  { id: "excluded", label: "Excluded", test: (f) => !f.included },
  { id: "other", label: "Different person", test: (f) => f.relation === "other_person" },
  { id: "images", label: "Images", test: (f) => !!f.has_image },
];

const FOUND_BY_LABEL = { identifier: "Identifier", thread: "Thread", agent_search: "Agent" } as const;

export function usePatchFinding(caseId: string) {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: ({ itemId, patch }: { itemId: string; patch: FindingPatch }) => api.patchFinding(caseId, itemId, patch),
    onSuccess: (f) => {
      qc.setQueryData<Finding[]>(qk.findings(caseId), (old) => old?.map((x) => (x.item_id === f.item_id ? f : x)));
      qc.invalidateQueries({ queryKey: qk.item(caseId, f.item_id) });
      qc.invalidateQueries({ queryKey: qk.pkg(caseId) });
      qc.invalidateQueries({ queryKey: qk.case(caseId) });
      qc.invalidateQueries({ queryKey: qk.audit(caseId) });
    },
    onError: (e: Error) => toast.error(e.message),
  });
}

export function FindingsTab({ c }: { c: CaseDetail }) {
  const running = c.status === "running";
  const { data, isLoading, isError, refetch } = useFindings(c.id, !!c.latest_run_id && !running);
  const [filter, setFilter] = useState<Filter>("all");
  const [q, setQ] = useState("");
  const [openItem, setOpenItem] = useState<string | null>(null);
  const patch = usePatchFinding(c.id);

  if (!c.latest_run_id) return <Empty>No findings yet. Run Sherlock first.</Empty>;
  if (running) return <Empty>The run is still in progress. Findings appear when it completes.</Empty>;
  if (isLoading) return <Skeleton className="h-64 w-full" />;
  if (isError || !data) return <Empty>Could not load findings. <button className="text-primary underline" onClick={() => refetch()}>Retry</button></Empty>;

  const reviewCount = data.filter((f) => f.included && f.needs_review).length;
  const needle = q.trim().toLowerCase();
  const rows = data
    .filter(FILTERS.find((f) => f.id === filter)!.test)
    .filter((f) => !needle || `${f.title} ${itemRef(f.item_id)} ${f.rationale}`.toLowerCase().includes(needle))
    .sort((a, b) => Number(b.included) - Number(a.included) || Number(b.needs_review) - Number(a.needs_review) || b.timestamp.localeCompare(a.timestamp));

  return (
    <div className="space-y-4">
      {reviewCount > 0 && filter !== "review" && (
        <div role="status" className="flex flex-wrap items-center justify-between gap-3 rounded-xl border border-warning/40 bg-warning-soft px-4 py-3">
          <p className="flex items-center gap-2 text-sm font-medium text-warning-strong"><TriangleAlert className="size-4" /> {reviewCount} {reviewCount === 1 ? "record needs" : "records need"} your review before approval</p>
          <Button size="sm" variant="outline" onClick={() => setFilter("review")}>Review now</Button>
        </div>
      )}
      <div className="overflow-x-auto rounded-2xl border bg-card shadow-sm">
        <div className="flex flex-col gap-3 border-b px-3 py-3 sm:px-4 lg:flex-row lg:items-center lg:justify-between">
          <div role="tablist" aria-label="Filter findings" className="-mx-3 flex gap-1 overflow-x-auto px-3 whitespace-nowrap sm:mx-0 sm:px-0 lg:flex-wrap">
            {FILTERS.map((f) => {
              const active = filter === f.id;
              return (
                <button
                  key={f.id}
                  role="tab"
                  aria-selected={active}
                  onClick={() => setFilter(f.id)}
                  className={cn(
                    "relative rounded-lg px-3 py-1.5 text-sm transition-colors focus-visible:ring-2 focus-visible:ring-ring focus-visible:outline-none",
                    active ? "font-medium text-primary" : "text-muted-foreground hover:text-foreground",
                  )}
                >
                  {active && <motion.span layoutId="findings-filter" className="absolute inset-0 rounded-lg bg-info-soft ring-1 ring-primary/20" transition={{ type: "spring", stiffness: 420, damping: 34 }} />}
                  <span className="relative">{f.label}</span>
                  <span className={cn("relative ml-1.5 rounded-full px-1.5 py-px text-[11px] tabular", active ? "bg-primary text-primary-foreground" : "bg-muted")}>{data.filter(f.test).length}</span>
                </button>
              );
            })}
          </div>
          <div className="relative w-full lg:w-60">
            <Search className="absolute top-2.5 left-2.5 size-4 text-muted-foreground" />
            <Input value={q} onChange={(e) => setQ(e.target.value)} placeholder="Search findings" className="pl-8" aria-label="Search findings" />
          </div>
        </div>
        <table className="w-full text-sm">
          <thead className="text-left text-xs text-muted-foreground">
            <tr>
              <th className="px-3 py-2.5 font-medium">Record</th>
              <th className="hidden px-3 py-2.5 font-medium md:table-cell">Date</th>
              <th className="hidden px-3 py-2.5 font-medium sm:table-cell">Relation</th>
              <th className="hidden px-3 py-2.5 font-medium lg:table-cell">Confidence</th>
              <th className="hidden px-3 py-2.5 font-medium xl:table-cell">Categories</th>
              <th className="hidden px-3 py-2.5 font-medium md:table-cell">Found by</th>
              <th className="hidden px-3 py-2.5 text-right font-medium sm:table-cell">Redactions</th>
              <th className="px-3 py-2.5 text-right font-medium">Include</th>
            </tr>
          </thead>
          <tbody>
            {rows.length === 0 && (
              <tr><td colSpan={8} className="px-3 py-10 text-center text-muted-foreground">No findings match this filter.</td></tr>
            )}
            {rows.map((f) => (
              <tr
                key={f.item_id}
                tabIndex={0}
                onClick={() => setOpenItem(f.item_id)}
                onKeyDown={(e) => e.key === "Enter" && setOpenItem(f.item_id)}
                className={cn("cursor-pointer border-t outline-none hover:bg-surface focus-visible:bg-surface focus-visible:ring-2 focus-visible:ring-ring focus-visible:ring-inset", !f.included && "text-muted-foreground")}
              >
                <td className="max-w-[240px] px-3 py-2.5 sm:max-w-[280px]">
                  <div className="flex items-center gap-2">
                    <SourceIcon source={f.source} />
                    <span className="truncate font-medium text-foreground">{f.title}</span>
                    {f.has_image && <ImageIcon className="size-3.5 shrink-0 text-primary" aria-label="Has an image" />}
                    {f.needs_review && f.included && <span className="shrink-0 rounded-md bg-warning-soft px-1.5 py-0.5 text-[11px] font-medium text-warning-strong">Review</span>}
                    {f.reviewer_override && <span className="shrink-0 text-[11px] text-muted-foreground">edited</span>}
                  </div>
                  <div className="ml-6 text-xs text-muted-foreground">{itemRef(f.item_id)}</div>
                </td>
                <td className="hidden px-3 py-2.5 whitespace-nowrap md:table-cell">{fmtDate(f.timestamp)}</td>
                <td className="hidden px-3 py-2.5 sm:table-cell"><RelationBadge relation={f.relation} /></td>
                <td className="hidden px-3 py-2.5 lg:table-cell"><ConfidenceBar value={f.confidence} /></td>
                <td className="hidden px-3 py-2.5 xl:table-cell"><div className="flex flex-wrap gap-1">{f.categories.slice(0, 2).map((x) => <Chip key={x}>{CATEGORY_LABEL[x]}</Chip>)}{f.categories.length > 2 && <Chip>+{f.categories.length - 2}</Chip>}</div></td>
                <td className="hidden px-3 py-2.5 md:table-cell">
                  <div className="flex flex-wrap gap-1">
                    {f.found_by.map((b) => (
                      <span key={b} className={cn("inline-flex items-center gap-1 rounded-md px-1.5 py-0.5 text-[11px]", b === "agent_search" ? "bg-primary text-primary-foreground" : "bg-muted text-muted-foreground")}>
                        {b === "agent_search" && <Sparkles className="size-3" />}{FOUND_BY_LABEL[b]}
                      </span>
                    ))}
                  </div>
                </td>
                <td className="hidden px-3 py-2.5 text-right tabular sm:table-cell">{f.redaction_count || "–"}</td>
                <td className="px-3 py-2.5 text-right" onClick={(e) => e.stopPropagation()}>
                  <Switch
                    checked={f.included}
                    aria-label={`Include ${f.title}`}
                    disabled={patch.isPending && patch.variables?.itemId === f.item_id}
                    onCheckedChange={(v) => patch.mutate({ itemId: f.item_id, patch: { included: v } })}
                  />
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
      <ItemDrawer caseId={c.id} itemId={openItem} onClose={() => setOpenItem(null)} />
    </div>
  );
}

function ConfidenceBar({ value }: { value: number }) {
  return (
    <div className="flex items-center gap-2" title={`Confidence ${value.toFixed(2)}`}>
      <div className="h-1.5 w-14 overflow-hidden rounded-full bg-muted">
        <div className={cn("h-full rounded-full", value >= 0.8 ? "bg-primary" : value >= 0.5 ? "bg-warning" : "bg-danger")} style={{ width: `${value * 100}%` }} />
      </div>
      <span className="font-mono text-xs tabular">{value.toFixed(2)}</span>
    </div>
  );
}

function Empty({ children }: { children: React.ReactNode }) {
  return <div className="rounded-xl border border-dashed p-12 text-center text-sm text-muted-foreground">{children}</div>;
}
