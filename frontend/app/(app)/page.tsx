"use client";

import { useState } from "react";
import { useRouter } from "next/navigation";
import { useMutation, useQueryClient } from "@tanstack/react-query";
import { AnimatePresence, motion } from "framer-motion";
import { Mail, RotateCcw, ScanEye } from "lucide-react";
import { toast } from "sonner";
import { api } from "@/lib/api";
import { qk, useCases } from "@/lib/hooks/queries";
import { fmtRelative, REQUEST_TYPE_LABEL } from "@/lib/format";
import { Button } from "@/components/ui/button";
import { Skeleton } from "@/components/ui/skeleton";
import { Avatar, Chip, DeadlinePill, StatusBadge } from "@/components/shell/badges";
import { SherlockMark } from "@/components/brand/SherlockMark";
import { cn } from "@/lib/utils";

type Filter = "all" | "open" | "due";

export default function InboxPage() {
  const router = useRouter();
  const qc = useQueryClient();
  const { data: cases, isLoading, isError, refetch } = useCases();
  const [filter, setFilter] = useState<Filter>("all");
  const [highlight, setHighlight] = useState<string | null>(null);


  const simulate = useMutation({
    mutationFn: (kind: "email" | "letter") => (kind === "letter" ? api.simulateLetter() : api.simulateEmail("S01")),
    onSuccess: (c, kind) => {
      setHighlight(c.id);
      setTimeout(() => setHighlight(null), 2000);
      qc.invalidateQueries({ queryKey: qk.cases });
      toast.success(kind === "letter" ? `Scanned letter from ${c.requester_name}` : `New request from ${c.requester_name}`);
    },
    onError: (e: Error) => toast.error(`Could not simulate: ${e.message}`),
  });

  const reset = useMutation({
    mutationFn: () => api.reset(),
    onSuccess: () => { qc.invalidateQueries(); toast.success("Demo reset"); },
    onError: (e: Error) => toast.error(`Reset failed: ${e.message}`),
  });

  const open = (s: string) => !["approved", "sent"].includes(s);
  const rows = (cases ?? []).filter((c) => filter === "all" || (filter === "open" ? open(c.status) : open(c.status) && c.days_left < 7));

  return (
    <div className="space-y-6">
      <section className="flex items-center gap-5 rounded-xl border bg-info-soft px-6 py-5 shadow-sm">
        <SherlockMark size={56} title="" />
        <div>
          <p className="text-lg font-semibold tracking-tight text-subject-foreground">Every access request, answered in minutes</p>
          <p className="text-sm text-muted-foreground">Sherlock finds every record about the requester, blacks out everyone else and drafts the Art. 15 response. A human approves before anything is sent.</p>
        </div>
      </section>
      <div className="flex flex-wrap items-end justify-between gap-4">
        <div>
          <h2 className="text-2xl font-semibold tracking-tight">Requests</h2>
          <p className="text-sm text-muted-foreground">Data-subject requests · Kesselberg Home GmbH</p>
        </div>
        <div className="flex flex-wrap items-center gap-2">
          <FilterPill active={filter === "open"} onClick={() => setFilter(filter === "open" ? "all" : "open")}>Open</FilterPill>
          <FilterPill active={filter === "due"} onClick={() => setFilter(filter === "due" ? "all" : "due")}>Due in &lt; 7 days</FilterPill>
          <Button variant="ghost" size="sm" onClick={() => reset.mutate()} disabled={reset.isPending} title="Reset demo data">
            <RotateCcw /> Reset
          </Button>
          <Button variant="outline" onClick={() => simulate.mutate("letter")} disabled={simulate.isPending}>
            <ScanEye /> Simulate letter by post
          </Button>
          <Button onClick={() => simulate.mutate("email")} disabled={simulate.isPending}>
            <Mail /> Simulate incoming request
          </Button>
        </div>
      </div>

      <div className="overflow-hidden rounded-xl border bg-card shadow-sm">
        <table className="w-full text-sm">
          <thead className="bg-surface text-left text-xs text-muted-foreground">
            <tr>
              <th className="px-4 py-2.5 font-medium">Requester</th>
              <th className="px-4 py-2.5 font-medium">Type</th>
              <th className="px-4 py-2.5 font-medium">Received</th>
              <th className="px-4 py-2.5 font-medium">Deadline</th>
              <th className="px-4 py-2.5 font-medium">Status</th>
              <th className="px-4 py-2.5 text-right font-medium">Items</th>
            </tr>
          </thead>
          <tbody>
            {isLoading &&
              Array.from({ length: 3 }).map((_, i) => (
                <tr key={i} className="border-t"><td colSpan={6} className="px-4 py-3"><Skeleton className="h-8 w-full" /></td></tr>
              ))}
            {isError && (
              <tr className="border-t">
                <td colSpan={6} className="px-4 py-8 text-center text-muted-foreground">
                  Could not load requests. <button className="text-primary underline" onClick={() => refetch()}>Retry</button>
                </td>
              </tr>
            )}
            {!isLoading && !isError && rows.length === 0 && (
              <tr className="border-t">
                <td colSpan={6} className="px-4 py-12 text-center text-muted-foreground">
                  <SherlockMark size={160} title="" className="mx-auto mb-4 block" />
                  No requests yet.{" "}
                  <button className="text-primary underline underline-offset-2" onClick={() => simulate.mutate("email")}>Simulate an incoming request</button>
                </td>
              </tr>
            )}
            <AnimatePresence initial={false}>
              {rows.map((c) => (
                <motion.tr
                  key={c.id}
                  layout
                  initial={{ opacity: 0, y: -6 }}
                  animate={{ opacity: 1, y: 0 }}
                  transition={{ duration: 0.2, ease: "easeOut" }}
                  tabIndex={0}
                  onClick={() => router.push(`/cases/${c.id}`)}
                  onKeyDown={(e) => e.key === "Enter" && router.push(`/cases/${c.id}`)}
                  className={cn(
                    "cursor-pointer border-t transition-colors duration-700 outline-none hover:bg-surface focus-visible:bg-surface focus-visible:ring-2 focus-visible:ring-ring focus-visible:ring-inset",
                    highlight === c.id && "bg-info-soft",
                  )}
                >
                  <td className="px-4 py-3">
                    <div className="flex items-center gap-3"><Avatar name={c.requester_name} /><div>
                    <div className="font-medium">{c.requester_name}</div>
                    <div className="text-xs text-muted-foreground">{c.requester_email}</div></div></div>
                  </td>
                  <td className="px-4 py-3">
                    <div className="flex gap-1">{c.request_types.map((t) => <Chip key={t}>{REQUEST_TYPE_LABEL[t]}</Chip>)}</div>
                  </td>
                  <td className="px-4 py-3 text-muted-foreground">{fmtRelative(c.received_at)}</td>
                  <td className="px-4 py-3"><DeadlinePill daysLeft={c.days_left} /></td>
                  <td className="px-4 py-3"><StatusBadge status={c.status} /></td>
                  <td className="px-4 py-3 text-right font-mono tabular">{c.stats?.items_included ?? "–"}</td>
                </motion.tr>
              ))}
            </AnimatePresence>
          </tbody>
        </table>
      </div>
    </div>
  );
}

function FilterPill({ active, onClick, children }: { active: boolean; onClick: () => void; children: React.ReactNode }) {
  return (
    <button
      onClick={onClick}
      aria-pressed={active}
      className={cn(
        "rounded-full border px-3 py-1 text-xs transition-colors focus-visible:ring-2 focus-visible:ring-ring focus-visible:outline-none",
        active ? "border-primary bg-info-soft text-primary" : "text-muted-foreground hover:bg-surface",
      )}
    >
      {children}
    </button>
  );
}
