"use client";

import { createPortal } from "react-dom";
import { useMutation, useQueryClient } from "@tanstack/react-query";
import { AnimatePresence, motion } from "framer-motion";
import { ArrowRight, BadgeCheck, Download, Loader2, Mail, Play, RotateCw, ScanEye, ShieldCheck, Stamp, TriangleAlert } from "lucide-react";
import { toast } from "sonner";
import { api } from "@/lib/api";
import { qk } from "@/lib/hooks/queries";
import type { CaseDetail } from "@/lib/types";
import { fmtDate, REQUEST_TYPE_LABEL } from "@/lib/format";
import { Button } from "@/components/ui/button";
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { Avatar, Chip, DeadlinePill, StatusBadge } from "@/components/shell/badges";
import type { Tab } from "./tabs";

export function useStartRun(caseId: string, onStarted?: () => void) {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: () => api.startRun(caseId),
    onSuccess: async () => {
      await qc.invalidateQueries({ queryKey: qk.case(caseId) });
      qc.removeQueries({ queryKey: qk.findings(caseId) });
      qc.removeQueries({ queryKey: qk.pkg(caseId) });
      qc.invalidateQueries({ queryKey: qk.cases });
      onStarted?.();
    },
    onError: (e: Error) => toast.error(e.message),
  });
}

const isLetter = (c: CaseDetail) => !!c.source_image_url || !c.requester_email.includes("@");

export function CaseHeader({ c, onVerify }: { c: CaseDetail; onVerify: () => void }) {
  const letter = isLetter(c);
  return (
    <div className="grid gap-6 lg:grid-cols-[1fr_400px] lg:items-start">
      <div className="flex items-start gap-4 sm:gap-5">
        <Avatar name={c.requester_name} size="lg" />
        <div className="min-w-0">
          <h1 className="font-display text-3xl leading-[1.1] tracking-tight break-words sm:text-[44px] sm:leading-[1.05]">{c.requester_name}</h1>
          <p className="mt-1.5 flex min-w-0 items-center gap-1.5 text-sm text-muted-foreground">
            {letter ? <ScanEye className="size-4 shrink-0" /> : <Mail className="size-4 shrink-0" />}
            <span className="truncate">{letter ? "Letter by post" : c.requester_email}</span>
          </p>
          <div className="mt-5">
            {c.identity_verified ? (
              <span className="inline-flex items-center gap-1.5 rounded-full border border-success/30 bg-success-soft px-3 py-1.5 text-sm font-medium text-success">
                <BadgeCheck className="size-4" /> Identity verified
              </span>
            ) : (
              <Button size="lg" onClick={onVerify} className="h-11 rounded-full px-6 text-[15px] shadow-sm">
                <ShieldCheck /> Verify identity
              </Button>
            )}
          </div>
        </div>
      </div>

      <dl className="grid grid-cols-2 gap-x-4 gap-y-4 rounded-2xl border bg-card p-4 text-sm shadow-sm sm:gap-x-6 sm:p-5">
        <Detail label="Deadline">
          <div className="flex flex-col items-start gap-1"><DeadlinePill daysLeft={c.days_left} /><span className="text-xs text-muted-foreground">Due {fmtDate(c.due_at)}</span></div>
        </Detail>
        <Detail label="Request"><div className="flex flex-wrap gap-1">{c.request_types.map((t) => <Chip key={t} className="text-xs">{REQUEST_TYPE_LABEL[t]}</Chip>)}</div></Detail>
        <Detail label="Received">{fmtDate(c.received_at)}</Detail>
        <Detail label="Channel">{letter ? "Letter by post" : "Email"}</Detail>
        <Detail label="Status"><StatusBadge status={c.status} /></Detail>
        <Detail label="Language">{c.language === "de" ? "German" : "English"}</Detail>
      </dl>
    </div>
  );
}

function Detail({ label, children }: { label: string; children: React.ReactNode }) {
  return (
    <div className="min-w-0 space-y-1">
      <dt className="text-xs text-muted-foreground">{label}</dt>
      <dd className="font-medium">{children}</dd>
    </div>
  );
}

export function VerifyDialog({ c, open, onOpenChange }: { c: CaseDetail; open: boolean; onOpenChange: (o: boolean) => void }) {
  const qc = useQueryClient();
  const letter = isLetter(c);
  const verify = useMutation({
    mutationFn: () => api.verify(c.id, { verified: true, method: letter ? "postal_address_matches_account" : "sender_email_matches_account" }),
    onSuccess: (d) => {
      qc.setQueryData(qk.case(c.id), d);
      qc.invalidateQueries({ queryKey: qk.cases });
      onOpenChange(false);
      toast.success("Identity verified");
    },
    onError: (e: Error) => toast.error(e.message),
  });
  const rows: [string, string, boolean?][] = [
    ["Sender", c.raw_email.from, true],
    ["Method", letter ? "Address on the letter matches the customer account" : "Sender email matches the customer account"],
    ["Identity hint", c.identity_hint ?? "No automatic match. Check the request manually."],
  ];
  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="sm:max-w-md">
        <DialogHeader>
          <DialogTitle className="flex items-center gap-2 text-lg"><ShieldCheck className="size-5 text-primary" /> Verify identity</DialogTitle>
          <DialogDescription>Check that this request really comes from the account holder.</DialogDescription>
        </DialogHeader>
        <dl className="divide-y rounded-xl border">
          {rows.map(([k, v, mono]) => (
            <div key={k} className="grid grid-cols-[110px_1fr] gap-3 px-4 py-3">
              <dt className="text-muted-foreground">{k}</dt>
              <dd className={mono ? "font-mono text-xs leading-5 break-all" : "font-medium"}>{v}</dd>
            </div>
          ))}
        </dl>
        <DialogFooter>
          <Button variant="ghost" onClick={() => onOpenChange(false)}>Cancel</Button>
          <Button size="lg" onClick={() => verify.mutate()} disabled={verify.isPending}>
            {verify.isPending ? <Loader2 className="animate-spin" /> : <BadgeCheck />} Confirm identity
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}

/** The one next action for this request, floating bottom-centre over the content (workflow-first layout). */
export function NextStepDock({ c, tab, setTab, onVerify }: { c: CaseDetail; tab: Tab; setTab: (t: Tab) => void; onVerify: () => void }) {
  const start = useStartRun(c.id, () => setTab("run"));
  const hasRun = !!c.latest_run_id;
  const toReview = c.stats?.needs_review ?? 0;
  let step: { key: string; text: React.ReactNode; actions: React.ReactNode } | null = null;

  if (!c.identity_verified) {
    step = { key: "verify", text: "Verify the requester's identity to continue.", actions: <Button size="lg" className="rounded-full px-5" onClick={onVerify}><ShieldCheck /> Verify identity</Button> };
  } else if (c.status === "running") {
    step = {
      key: "running",
      text: <span className="flex items-center gap-2"><Loader2 className="size-4 animate-spin text-primary" /> Sherlock is investigating</span>,
      actions: tab !== "run" ? <Button size="lg" className="rounded-full px-5" onClick={() => setTab("run")}>Watch live <ArrowRight /></Button> : null,
    };
  } else if (!hasRun || c.status === "failed") {
    step = {
      key: "run",
      text: c.status === "failed" ? <span className="flex items-center gap-2 text-danger"><TriangleAlert className="size-4" /> The last run failed</span> : "Ready to search every system for this requester.",
      actions: (
        <Button size="lg" className="rounded-full px-6" onClick={() => start.mutate()} disabled={start.isPending}>
          {start.isPending ? <Loader2 className="animate-spin" /> : <Play />} {c.status === "failed" ? "Run again" : "Run Sherlock"}
        </Button>
      ),
    };
  } else if (c.status === "review" && tab !== "package") {
    step = {
      key: `review-${tab === "findings" ? "findings" : "other"}`,
      text: toReview ? <>Draft ready · <b className="font-semibold text-warning-strong">{toReview} to review</b></> : "Draft ready for your review.",
      actions: (
        <>
          <Button variant="ghost" className="rounded-full" onClick={() => start.mutate()} disabled={start.isPending}><RotateCw /> Re-run</Button>
          {tab === "findings"
            ? <Button size="lg" className="rounded-full px-5" onClick={() => setTab("package")}>Review package <ArrowRight /></Button>
            : <Button size="lg" className="rounded-full px-5" onClick={() => setTab("findings")}>Review findings <ArrowRight /></Button>}
        </>
      ),
    };
  } else if (c.status === "approved" || c.status === "sent") {
    step = {
      key: "approved",
      text: <span className="flex items-center gap-2 text-success"><Stamp className="size-4" /> Approved and ready to send</span>,
      actions: <Button variant="outline" size="lg" className="rounded-full" onClick={() => window.open(`/print/${c.id}?auto=1&lang=en`, "_blank")}><Download /> Download PDF</Button>,
    };
  }

  if (typeof document === "undefined") return null;
  return createPortal(
    <div className="no-print pointer-events-none fixed inset-x-0 bottom-4 z-40 flex justify-center px-3 sm:bottom-6 lg:pl-(--sidebar-w)">
      <AnimatePresence mode="wait">
        {step && (
          <motion.div
            key={step.key}
            initial={{ opacity: 0, y: 24, scale: 0.96 }}
            animate={{ opacity: 1, y: 0, scale: 1 }}
            exit={{ opacity: 0, y: 16, scale: 0.98 }}
            transition={{ type: "spring", stiffness: 380, damping: 30 }}
            className="pointer-events-auto flex max-w-full items-center gap-4 rounded-full border bg-card/95 p-2 text-sm shadow-dock backdrop-blur sm:pl-6"
          >
            {/* phones: the action only; the status is already in the header */}
            <span className="hidden text-foreground sm:block">{step.text}</span>
            {step.actions && <div className="flex items-center gap-1.5">{step.actions}</div>}
          </motion.div>
        )}
      </AnimatePresence>
    </div>,
    document.body,
  );
}
