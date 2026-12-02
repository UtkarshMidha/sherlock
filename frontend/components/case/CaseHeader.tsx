"use client";

import { useState } from "react";
import { useMutation, useQueryClient } from "@tanstack/react-query";
import { ArrowRight, BadgeCheck, Play, RotateCw, ShieldQuestion } from "lucide-react";
import { toast } from "sonner";
import { api } from "@/lib/api";
import { qk } from "@/lib/hooks/queries";
import type { CaseDetail } from "@/lib/types";
import { REQUEST_TYPE_LABEL } from "@/lib/format";
import { Button } from "@/components/ui/button";
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { Chip, DeadlinePill, StatusBadge } from "@/components/shell/badges";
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

export function CaseHeader({ c, tab, setTab }: { c: CaseDetail; tab: Tab; setTab: (t: Tab) => void }) {
  const start = useStartRun(c.id, () => setTab("run"));
  const hasRun = !!c.latest_run_id;

  let primary: React.ReactNode = null;
  if (c.status === "running") {
    primary = tab !== "run" && <Button size="lg" className="px-4 shadow-sm" onClick={() => setTab("run")}>View live trace <ArrowRight /></Button>;
  } else if (!hasRun || c.status === "failed") {
    primary = (
      <Button size="lg" className="px-4 shadow-sm" onClick={() => start.mutate()} disabled={!c.identity_verified || start.isPending} title={c.identity_verified ? undefined : "Verify identity first"}>
        <Play /> {c.status === "failed" ? "Re-run" : "Run Sherlock"}
      </Button>
    );
  } else if (c.status === "review") {
    primary =
      tab === "package" ? null
      : tab === "findings" ? <Button size="lg" className="px-4 shadow-sm" onClick={() => setTab("package")}>Review package <ArrowRight /></Button>
      : <Button size="lg" className="px-4 shadow-sm" onClick={() => setTab("findings")}>Review findings <ArrowRight /></Button>;
  } else if (c.status === "approved" || c.status === "sent") {
    primary = <Button variant="outline" onClick={() => window.open(`/print/${c.id}?auto=1`, "_blank")}>Download PDF</Button>;
  }

  return (
    <div className="flex flex-wrap items-start justify-between gap-4">
      <div className="space-y-1.5">
        <div className="flex flex-wrap items-center gap-2">
          <h2 className="text-2xl font-semibold tracking-tight">{c.requester_name}</h2>
          <IdentityBadge c={c} />
        </div>
        <div className="flex flex-wrap items-center gap-2 text-sm text-muted-foreground">
          <span>{c.requester_email}</span>
          {c.request_types.map((t) => <Chip key={t}>{REQUEST_TYPE_LABEL[t]}</Chip>)}
          <DeadlinePill daysLeft={c.days_left} />
          <StatusBadge status={c.status} />
        </div>
      </div>
      <div className="flex items-center gap-2">
        {hasRun && c.status === "review" && (
          <Button variant="ghost" onClick={() => start.mutate()} disabled={start.isPending}>
            <RotateCw /> Re-run
          </Button>
        )}
        {primary}
      </div>
    </div>
  );
}

function IdentityBadge({ c }: { c: CaseDetail }) {
  const qc = useQueryClient();
  const [open, setOpen] = useState(false);
  const verify = useMutation({
    mutationFn: () => api.verify(c.id, { verified: true, method: "sender_email_matches_account" }),
    onSuccess: (d) => {
      qc.setQueryData(qk.case(c.id), d);
      qc.invalidateQueries({ queryKey: qk.cases });
      setOpen(false);
      toast.success("Identity verified");
    },
    onError: (e: Error) => toast.error(e.message),
  });

  if (c.identity_verified)
    return (
      <span className="inline-flex items-center gap-1 rounded-md border border-success/30 bg-success-soft px-1.5 py-0.5 text-xs font-medium text-success">
        <BadgeCheck className="size-3.5" /> Verified
      </span>
    );

  return (
    <>
      <Button size="sm" variant="outline" onClick={() => setOpen(true)} className="border-warning/50 text-warning-strong">
        <ShieldQuestion /> Verify identity
      </Button>
      <Dialog open={open} onOpenChange={setOpen}>
        <DialogContent>
          <DialogHeader>
            <DialogTitle>Verify the requester&apos;s identity</DialogTitle>
            <DialogDescription>
              Art. 12(6) GDPR: confirm identity before disclosing any data. Sherlock does not run until a human has verified it.
            </DialogDescription>
          </DialogHeader>
          <div className="space-y-3 text-sm">
            <div className="rounded-lg border bg-surface p-3">
              <p className="text-xs text-muted-foreground">Identity hint</p>
              <p className="mt-0.5 font-medium">{c.identity_hint ?? "No automatic match. Check the request manually."}</p>
            </div>
            <dl className="grid grid-cols-[120px_1fr] gap-y-1 text-sm">
              <dt className="text-muted-foreground">Sender</dt><dd className="font-mono text-xs leading-5">{c.raw_email.from}</dd>
              <dt className="text-muted-foreground">Method</dt><dd>Sender email matches the customer account</dd>
            </dl>
          </div>
          <DialogFooter>
            <Button variant="ghost" onClick={() => setOpen(false)}>Cancel</Button>
            <Button onClick={() => verify.mutate()} disabled={verify.isPending}><BadgeCheck /> Confirm identity</Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
    </>
  );
}
