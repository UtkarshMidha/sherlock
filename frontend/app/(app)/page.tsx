"use client";

import { useState, useSyncExternalStore } from "react";
import { useRouter } from "next/navigation";
import { AnimatePresence, motion } from "framer-motion";
import { ChevronRight, Mail, ScanEye, Search } from "lucide-react";
import { useCases } from "@/lib/hooks/queries";
import type { CaseSummary } from "@/lib/types";
import { WORKSPACE } from "@/lib/config";
import { fmtRelative, greetingFor, REQUEST_TYPE_LABEL } from "@/lib/format";
import { Input } from "@/components/ui/input";
import { Skeleton } from "@/components/ui/skeleton";
import { Avatar, Chip, DeadlinePill, StatusBadge } from "@/components/shell/badges";
import { SherlockMark } from "@/components/brand/SherlockMark";
import { SplitReveal } from "@/components/motion/gsap";
import { cn } from "@/lib/utils";

const isOpen = (c: CaseSummary) => !["approved", "sent"].includes(c.status);
const FILTERS: { id: string; label: string; test: (c: CaseSummary) => boolean }[] = [
  { id: "all", label: "All", test: () => true },
  { id: "open", label: "Open", test: isOpen },
  { id: "due", label: "Due within 7 days", test: (c) => isOpen(c) && c.days_left < 7 },
  { id: "review", label: "Ready for review", test: (c) => c.status === "review" },
  { id: "done", label: "Completed", test: (c) => !isOpen(c) },
];

const noop = () => () => {};
/** Time-of-day values differ between build and browser: render them on the client only. */
const useClientText = (get: () => string) => useSyncExternalStore(noop, get, () => "");

export default function InboxPage() {
  const router = useRouter();
  const { data: cases, isLoading, isError, refetch } = useCases();
  const [filter, setFilter] = useState("all");
  const [q, setQ] = useState("");
  const greeting = useClientText(() => greetingFor(new Date())) || "Welcome back";
  const today = useClientText(() => new Intl.DateTimeFormat("en-GB", { timeZone: "Europe/Berlin", weekday: "long", day: "numeric", month: "long" }).format(new Date()));

  const all = cases ?? [];
  const needle = q.trim().toLowerCase();
  const test = FILTERS.find((f) => f.id === filter)!.test;
  const rows = all.filter(test).filter((c) => !needle || `${c.requester_name} ${c.requester_email}`.toLowerCase().includes(needle));

  return (
    <div className="space-y-8">
      <header className="relative overflow-hidden rounded-2xl border bg-linear-to-br from-info-soft via-card to-background px-8 py-8 shadow-sm">
        <div className="flex items-center justify-between gap-6">
          <div className="min-w-0">
            <p className="h-5 text-sm text-muted-foreground">{today}</p>
            <SplitReveal key={greeting} text={`${greeting}, ${WORKSPACE.user.first}`} className="mt-1 font-display text-5xl leading-[1.08] tracking-tight" />
            <motion.p initial={{ opacity: 0, y: 6 }} animate={{ opacity: 1, y: 0 }} transition={{ delay: 0.5, duration: 0.5 }} className="mt-3 max-w-xl text-base text-muted-foreground">
              {cases ? <Summary cases={all} /> : " "}
            </motion.p>
          </div>
          <motion.div
            initial={{ opacity: 0, scale: 0.8, rotate: -8 }}
            animate={{ opacity: 1, scale: 1, rotate: 0 }}
            transition={{ type: "spring", stiffness: 180, damping: 14, delay: 0.25 }}
            className="hidden shrink-0 md:block"
          >
            <SherlockMark size={104} title="" />
          </motion.div>
        </div>
      </header>

      <section className="overflow-hidden rounded-2xl border bg-card shadow-sm">
        <div className="flex flex-wrap items-center justify-between gap-3 border-b px-4 py-3">
          <div role="tablist" aria-label="Filter requests" className="flex flex-wrap gap-1">
            {FILTERS.map((f) => {
              const n = all.filter(f.test).length;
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
                  {active && <motion.span layoutId="inbox-filter" className="absolute inset-0 rounded-lg bg-info-soft ring-1 ring-primary/20" transition={{ type: "spring", stiffness: 420, damping: 34 }} />}
                  <span className="relative">{f.label}</span>
                  <span className={cn("relative ml-1.5 rounded-full px-1.5 py-px text-[11px] tabular", active ? "bg-primary text-primary-foreground" : "bg-muted")}>{n}</span>
                </button>
              );
            })}
          </div>
          <div className="relative w-64">
            <Search className="absolute top-2.5 left-2.5 size-4 text-muted-foreground" />
            <Input value={q} onChange={(e) => setQ(e.target.value)} placeholder="Search name or email" className="pl-8" aria-label="Search requests" />
          </div>
        </div>

        <table className="w-full text-sm">
          <thead className="text-left text-xs text-muted-foreground">
            <tr>
              <th className="px-5 py-2.5 font-medium">Requester</th>
              <th className="px-4 py-2.5 font-medium">Request</th>
              <th className="px-4 py-2.5 font-medium">Received</th>
              <th className="px-4 py-2.5 font-medium">Deadline</th>
              <th className="px-4 py-2.5 font-medium">Status</th>
              <th className="px-4 py-2.5 text-right font-medium">Records</th>
              <th className="w-10" />
            </tr>
          </thead>
          <tbody>
            {isLoading &&
              Array.from({ length: 3 }).map((_, i) => (
                <tr key={i} className="border-t"><td colSpan={7} className="px-5 py-3"><Skeleton className="h-9 w-full" /></td></tr>
              ))}
            {isError && (
              <tr className="border-t">
                <td colSpan={7} className="px-5 py-10 text-center text-muted-foreground">
                  Could not load requests. <button className="text-primary underline" onClick={() => refetch()}>Retry</button>
                </td>
              </tr>
            )}
            {!isLoading && !isError && rows.length === 0 && (
              <tr className="border-t">
                <td colSpan={7} className="px-5 py-14 text-center text-muted-foreground">
                  <SherlockMark size={120} title="" className="mx-auto mb-4 block" />
                  {all.length === 0 ? "No requests yet. New requests arrive here by email or by post." : "No requests match this view."}
                </td>
              </tr>
            )}
            <AnimatePresence initial={false}>
              {rows.map((c, i) => (
                <motion.tr
                  key={c.id}
                  layout
                  initial={{ opacity: 0, y: 8 }}
                  animate={{ opacity: 1, y: 0, transition: { delay: Math.min(i, 8) * 0.04, duration: 0.3, ease: "easeOut" } }}
                  exit={{ opacity: 0 }}
                  tabIndex={0}
                  onClick={() => router.push(`/cases/${c.id}`)}
                  onKeyDown={(e) => e.key === "Enter" && router.push(`/cases/${c.id}`)}
                  className="group cursor-pointer border-t outline-none hover:bg-surface focus-visible:bg-surface focus-visible:ring-2 focus-visible:ring-ring focus-visible:ring-inset"
                >
                  <td className="px-5 py-3.5">
                    <div className="flex items-center gap-3">
                      <Avatar name={c.requester_name} />
                      <div className="min-w-0">
                        <div className="truncate font-medium">{c.requester_name}</div>
                        <div className="flex items-center gap-1 truncate text-xs text-muted-foreground">
                          {c.requester_email.includes("@") ? <Mail className="size-3" /> : <ScanEye className="size-3" />}
                          {c.requester_email.includes("@") ? c.requester_email : "Letter by post"}
                        </div>
                      </div>
                    </div>
                  </td>
                  <td className="px-4 py-3.5"><div className="flex gap-1">{c.request_types.map((t) => <Chip key={t}>{REQUEST_TYPE_LABEL[t]}</Chip>)}</div></td>
                  <td className="px-4 py-3.5 text-muted-foreground">{fmtRelative(c.received_at)}</td>
                  <td className="px-4 py-3.5">{isOpen(c) ? <DeadlinePill daysLeft={c.days_left} /> : <span className="text-xs text-muted-foreground">Done</span>}</td>
                  <td className="px-4 py-3.5"><StatusBadge status={c.status} /></td>
                  <td className="px-4 py-3.5 text-right font-mono tabular">{c.stats?.items_included ?? "–"}</td>
                  <td className="pr-4"><ChevronRight className="size-4 text-muted-foreground opacity-0 transition-all group-hover:translate-x-0.5 group-hover:opacity-100" /></td>
                </motion.tr>
              ))}
            </AnimatePresence>
          </tbody>
        </table>
      </section>
    </div>
  );
}

function Summary({ cases }: { cases: CaseSummary[] }) {
  const open = cases.filter(isOpen);
  const due = open.filter((c) => c.days_left < 7).length;
  const review = cases.filter((c) => c.status === "review").length;
  if (open.length === 0) return <>Your inbox is clear. Nothing to answer today.</>;
  return (
    <>
      You have <b className="font-semibold text-foreground">{open.length} open {open.length === 1 ? "request" : "requests"}</b> to answer.
      {due > 0 && <> <b className="font-semibold text-danger">{due} {due === 1 ? "is" : "are"} due within 7 days.</b></>}
      {review > 0 && <> {review} {review === 1 ? "draft is" : "drafts are"} waiting for your review.</>}
    </>
  );
}
