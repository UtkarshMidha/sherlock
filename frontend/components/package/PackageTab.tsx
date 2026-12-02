"use client";

import { useState } from "react";
import { useMutation, useQueryClient } from "@tanstack/react-query";
import { CircleCheck, CircleMinus, CircleX, Download, FileJson, Stamp, TriangleAlert } from "lucide-react";
import { toast } from "sonner";
import { api } from "@/lib/api";
import { qk, usePackage } from "@/lib/hooks/queries";
import type { CaseDetail, Package, QAReport, QAStatus } from "@/lib/types";
import { Button } from "@/components/ui/button";
import { Skeleton } from "@/components/ui/skeleton";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Textarea } from "@/components/ui/textarea";
import { Checkbox } from "@/components/ui/checkbox";
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { PackageDocument } from "./PackageDocument";
import { cn } from "@/lib/utils";

export function PackageTab({ c }: { c: CaseDetail }) {
  const ready = !!c.latest_run_id && c.status !== "running";
  const { data: pkg, isLoading, isError, refetch } = usePackage(c.id, ready);
  const [lang, setLang] = useState<"de" | "en">("de");
  const [approveOpen, setApproveOpen] = useState(false);

  if (!ready) return <div className="rounded-xl border border-dashed p-12 text-center text-sm text-muted-foreground">The package is drafted when the run completes.</div>;
  if (isLoading) return <Skeleton className="h-96 w-full" />;
  if (isError || !pkg) return <p className="text-sm text-muted-foreground">Could not load the package. <button className="text-primary underline" onClick={() => refetch()}>Retry</button></p>;

  const approved = c.status === "approved" || c.status === "sent";
  const hasFail = pkg.qa.checks.some((x) => x.status === "fail");

  return (
    <div className="grid gap-6 lg:grid-cols-[2fr_1fr]">
      <div className="space-y-3">
        <div className="flex items-center justify-between">
          <p className="text-xs text-muted-foreground">Draft response · Art. 15 GDPR</p>
          {pkg.letter_en && (
            <div role="group" aria-label="Letter language" className="inline-flex rounded-lg border p-0.5 text-xs">
              {(["de", "en"] as const).map((l) => (
                <button key={l} onClick={() => setLang(l)} aria-pressed={lang === l}
                  className={cn("rounded-md px-2.5 py-1 font-medium uppercase focus-visible:ring-2 focus-visible:ring-ring focus-visible:outline-none", lang === l ? "bg-primary text-primary-foreground" : "text-muted-foreground")}>
                  {l}
                </button>
              ))}
            </div>
          )}
        </div>
        <div className="rounded-xl border bg-white p-10 shadow-sm">
          <PackageDocument pkg={pkg} lang={lang} />
        </div>
        <p className="text-xs text-muted-foreground">Draft for review by your privacy team. Not legal advice.</p>
      </div>

      <div className="space-y-4 lg:sticky lg:top-20 lg:self-start">
        <QAChecklist qa={pkg.qa} />
        {approved ? (
          <div className="flex items-center gap-2 rounded-xl border border-success/30 bg-success-soft p-4 text-sm font-medium text-success">
            <Stamp className="size-4" /> Approved. Ready to send.
          </div>
        ) : (
          <Button className="w-full" size="lg" disabled={hasFail} onClick={() => setApproveOpen(true)}>
            <Stamp /> Approve
          </Button>
        )}
        <div className="grid grid-cols-2 gap-2">
          <Button variant="outline" onClick={() => window.open(`/print/${c.id}?auto=1&lang=${lang}`, "_blank")}><Download /> PDF</Button>
          <Button variant="outline" onClick={() => api.downloadPackageJson(c.id).catch((e: Error) => toast.error(e.message))}><FileJson /> JSON</Button>
        </div>
        <ApproveDialog c={c} pkg={pkg} qa={pkg.qa} open={approveOpen} onOpenChange={setApproveOpen} />
      </div>
    </div>
  );
}

const QA_ICON: Record<QAStatus, { icon: typeof CircleCheck; cls: string }> = {
  pass: { icon: CircleCheck, cls: "text-success" },
  warn: { icon: TriangleAlert, cls: "text-warning-strong" },
  fail: { icon: CircleX, cls: "text-danger" },
  skipped: { icon: CircleMinus, cls: "text-muted-foreground" },
};

export function QAChecklist({ qa }: { qa: QAReport }) {
  return (
    <div className="rounded-xl border bg-card p-4 shadow-sm">
      <div className="mb-3 flex items-center justify-between">
        <h3 className="text-sm font-semibold">Quality checks</h3>
        <span className={cn("rounded-md px-1.5 py-0.5 text-xs font-medium", qa.passed ? "bg-success-soft text-success" : "bg-danger-soft text-danger")}>
          {qa.passed ? "Passed" : "Failed"}
        </span>
      </div>
      <ul className="space-y-3">
        {qa.checks.map((ch) => {
          const { icon: Icon, cls } = QA_ICON[ch.status];
          return (
            <li key={ch.id} className="flex gap-2.5">
              <Icon className={cn("mt-0.5 size-4 shrink-0", cls)} aria-label={ch.status} />
              <div>
                <p className="text-sm font-medium">{ch.label}</p>
                <p className="text-xs text-muted-foreground">{ch.detail}</p>
              </div>
            </li>
          );
        })}
      </ul>
    </div>
  );
}

function ApproveDialog({ c, pkg, qa, open, onOpenChange }: { c: CaseDetail; pkg: Package; qa: QAReport; open: boolean; onOpenChange: (o: boolean) => void }) {
  const qc = useQueryClient();
  const [reviewer, setReviewer] = useState("Julia (DPO)");
  const [note, setNote] = useState("");
  const [override, setOverride] = useState(false);
  const warns = qa.checks.filter((x) => x.status === "warn");
  const approve = useMutation({
    mutationFn: () => api.approve(c.id, { reviewer, note: note || undefined, override_warnings: override }),
    onSuccess: (d) => {
      qc.setQueryData(qk.case(c.id), d);
      qc.invalidateQueries({ queryKey: qk.cases });
      qc.invalidateQueries({ queryKey: qk.audit(c.id) });
      onOpenChange(false);
      toast.success("Package approved");
    },
    onError: (e: Error) => toast.error(e.message),
  });
  const blocked = !reviewer.trim() || (warns.length > 0 && !override) || !qa.passed;

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent>
        <DialogHeader>
          <DialogTitle>Approve the Art. 15 response</DialogTitle>
          <DialogDescription>A human decision is recorded in the audit log. On approval the n8n send workflow is triggered.</DialogDescription>
        </DialogHeader>
        <div className="space-y-4">
          <EvidenceSummary c={c} pkg={pkg} />
          <div className="space-y-1.5">
            <Label htmlFor="reviewer">Decision owner (reviewer)</Label>
            <Input id="reviewer" value={reviewer} onChange={(e) => setReviewer(e.target.value)} />
          </div>
          <div className="space-y-1.5">
            <Label htmlFor="note">Note (optional)</Label>
            <Textarea id="note" value={note} onChange={(e) => setNote(e.target.value)} rows={2} />
          </div>
          {warns.length > 0 && (
            <label className="flex items-start gap-2 rounded-lg border border-warning/40 bg-warning-soft p-3 text-sm">
              <Checkbox checked={override} onCheckedChange={(v) => setOverride(v === true)} className="mt-0.5" />
              <span>
                I have reviewed the warnings and approve anyway.
                <span className="block text-xs text-muted-foreground">{warns.map((w) => w.detail).join(" · ")}</span>
              </span>
            </label>
          )}
        </div>
        <DialogFooter>
          <Button variant="ghost" onClick={() => onOpenChange(false)}>Cancel</Button>
          <Button onClick={() => approve.mutate()} disabled={blocked || approve.isPending}><Stamp /> Approve</Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}

/** What the reviewer is about to approve: shown before the decision, not after. */
function EvidenceSummary({ c, pkg }: { c: CaseDetail; pkg: Package }) {
  const records = pkg.data_copy.reduce((n, s) => n + s.entries.length, 0);
  const byKind = new Map<string, number>();
  for (const r of pkg.redaction_log) byKind.set(r.kind, (byKind.get(r.kind) ?? 0) + 1);
  const people = (byKind.get("third_party_person") ?? 0) + (byKind.get("employee") ?? 0);
  const rows: [string, string][] = [
    ["Recipient", `${c.requester_name} <${c.requester_email}>`],
    ["Data copy", `${records} records in ${pkg.data_copy.length} categories`],
    ["Blacked out", `${pkg.redaction_log.length} values (${people} people, ${pkg.redaction_log.length - people} identifiers)`],
    ["QA", pkg.qa.checks.map((q) => `${q.label}: ${q.status}`).join(" · ")],
  ];
  return (
    <div className="rounded-lg border bg-surface p-3">
      <p className="mb-2 text-xs font-medium text-muted-foreground">You are approving</p>
      <dl className="grid grid-cols-[96px_1fr] gap-x-3 gap-y-1.5 text-sm">
        {rows.map(([k, v]) => (
          <div key={k} className="contents">
            <dt className="text-muted-foreground">{k}</dt>
            <dd className="break-words">{v}</dd>
          </div>
        ))}
      </dl>
    </div>
  );
}
