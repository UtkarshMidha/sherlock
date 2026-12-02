"use client";

import { useState } from "react";
import Link from "next/link";
import { useMutation, useQueryClient } from "@tanstack/react-query";
import { AnimatePresence, motion } from "framer-motion";
import { ChevronDown, CircleCheck, CircleMinus, CircleX, Download, FileJson, Loader2, Stamp, TriangleAlert } from "lucide-react";
import { toast } from "sonner";
import { api, ApiRequestError } from "@/lib/api";
import { qk, usePackage } from "@/lib/hooks/queries";
import type { CaseDetail, Package, QACheck, QACheckId, QAReport, QAStatus } from "@/lib/types";
import { WORKSPACE } from "@/lib/config";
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
  const [lang, setLang] = useState<"en" | "de">("en");
  const [approveOpen, setApproveOpen] = useState(false);

  if (!ready) return <div className="rounded-2xl border border-dashed p-12 text-center text-sm text-muted-foreground">The package is drafted as soon as Sherlock has finished searching.</div>;
  if (isLoading) return <Skeleton className="h-96 w-full" />;
  if (isError || !pkg) return <p className="text-sm text-muted-foreground">Could not load the package. <button className="text-primary underline" onClick={() => refetch()}>Retry</button></p>;

  const shown = lang === "en" && !pkg.letter_en ? "de" : lang;
  const approved = c.status === "approved" || c.status === "sent";
  const hasFail = pkg.qa.checks.some((x) => x.status === "fail");

  return (
    <div className="grid gap-6 lg:grid-cols-[2fr_1fr]">
      <div className="space-y-3">
        <div className="flex items-center justify-between">
          <p className="text-sm font-medium text-muted-foreground">Draft response</p>
          {pkg.letter_en && (
            <div role="group" aria-label="Letter language" className="relative inline-flex rounded-full border bg-card p-0.5 text-xs">
              {(["en", "de"] as const).map((l) => (
                <button key={l} onClick={() => setLang(l)} aria-pressed={shown === l}
                  className={cn("relative rounded-full px-3 py-1 font-semibold uppercase transition-colors focus-visible:ring-2 focus-visible:ring-ring focus-visible:outline-none", shown === l ? "text-primary-foreground" : "text-muted-foreground hover:text-foreground")}>
                  {shown === l && <motion.span layoutId="pkg-lang" className="absolute inset-0 rounded-full bg-primary" transition={{ type: "spring", stiffness: 500, damping: 36 }} />}
                  <span className="relative">{l}</span>
                </button>
              ))}
            </div>
          )}
        </div>
        <div className="rounded-2xl border bg-card p-10 shadow-sm">
          <PackageDocument pkg={pkg} lang={shown} />
        </div>
        <p className="text-xs text-muted-foreground">Draft for review by your privacy team. Not legal advice.</p>
      </div>

      <div className="space-y-4 lg:sticky lg:top-6 lg:self-start">
        <QAChecklist qa={pkg.qa} caseId={c.id} />
        {approved ? (
          <div className="flex items-center gap-2 rounded-xl border border-success/30 bg-success-soft p-4 text-sm font-medium text-success">
            <Stamp className="size-4" /> Approved and ready to send
          </div>
        ) : (
          <Button className="h-11 w-full text-[15px]" size="lg" disabled={hasFail} onClick={() => setApproveOpen(true)}>
            <Stamp /> Approve
          </Button>
        )}
        <div className="grid grid-cols-2 gap-2">
          <Button variant="outline" onClick={() => window.open(`/print/${c.id}?auto=1&lang=${shown}`, "_blank")}><Download /> PDF</Button>
          <Button variant="outline" onClick={() => api.downloadPackageJson(c.id).catch((e: Error) => toast.error(e.message))}><FileJson /> JSON</Button>
        </div>
        <ApproveDialog c={c} pkg={pkg} open={approveOpen} onOpenChange={setApproveOpen} />
      </div>
    </div>
  );
}

const QA_ICON: Record<QAStatus, { icon: typeof CircleCheck; cls: string; label: string }> = {
  pass: { icon: CircleCheck, cls: "text-success", label: "Passed" },
  warn: { icon: TriangleAlert, cls: "text-warning-strong", label: "Look at this" },
  fail: { icon: CircleX, cls: "text-danger", label: "Blocks approval" },
  skipped: { icon: CircleMinus, cls: "text-muted-foreground", label: "Skipped" },
};

/** Plain-language names for the checks; the backend detail stays as the specific reason. */
const QA_TEXT: Record<QACheckId, { title: string; ok: string }> = {
  leak_check: { title: "Nobody else's data is visible", ok: "No other customer, staff member or blacked-out value shows anywhere in the package." },
  completeness: { title: "Everything required is included", ok: "Why the data is used, what is held, who receives it, how long it is kept, the person's rights, and a copy of the data." },
  deadline: { title: "Within the deadline", ok: "" },
  review_resolved: { title: "Flagged records reviewed", ok: "Every record Sherlock was unsure about has been confirmed." },
  judge: { title: "Second opinion", ok: "An independent model read the draft and found nothing to fix." },
};

/** "Score 3/5: point one.; point two." -> score + list of points */
function judgeNotes(detail: string) {
  const m = detail.match(/^Score\s+(\d+)\s*\/\s*(\d+):?\s*/i);
  const rest = m ? detail.slice(m[0].length) : detail;
  return { score: m ? `${m[1]} of ${m[2]}` : null, points: rest.split(/;\s*/).map((p) => p.trim().replace(/\.$/, "")).filter(Boolean) };
}

export function QAChecklist({ qa, caseId }: { qa: QAReport; caseId: string }) {
  const passed = qa.checks.filter((x) => x.status === "pass").length;
  return (
    <div className="rounded-2xl border bg-card shadow-sm">
      <div className="flex items-center justify-between gap-3 border-b px-5 py-4">
        <div>
          <h3 className="text-sm font-semibold">Quality checks</h3>
          <p className="text-xs text-muted-foreground">{passed} of {qa.checks.length} passed</p>
        </div>
        <span className={cn("rounded-full px-2.5 py-1 text-xs font-semibold", qa.passed ? "bg-success-soft text-success" : "bg-danger-soft text-danger")}>
          {qa.passed ? "Ready to approve" : "Blocked"}
        </span>
      </div>
      <ul className="divide-y">
        {qa.checks.map((ch, i) => <QARow key={ch.id} ch={ch} caseId={caseId} i={i} />)}
      </ul>
    </div>
  );
}

function QARow({ ch, caseId, i }: { ch: QACheck; caseId: string; i: number }) {
  const [open, setOpen] = useState(false);
  const { icon: Icon, cls, label } = QA_ICON[ch.status];
  const text = QA_TEXT[ch.id] ?? { title: ch.label, ok: "" };
  const judge = ch.id === "judge" && ch.status !== "pass" ? judgeNotes(ch.detail) : null;
  const body = ch.status === "pass" ? text.ok || ch.detail : judge ? (judge.score ? `Rated the draft ${judge.score}.` : "") : ch.detail;
  return (
    <motion.li initial={{ opacity: 0, x: 8 }} animate={{ opacity: 1, x: 0 }} transition={{ delay: i * 0.06 }} className="flex gap-3 px-5 py-3.5">
      <Icon className={cn("mt-0.5 size-[18px] shrink-0", cls)} aria-label={label} />
      <div className="min-w-0 flex-1">
        <p className="text-sm font-medium">{text.title}</p>
        {body && <p className="mt-0.5 text-xs leading-relaxed text-muted-foreground">{body}</p>}
        {ch.id === "review_resolved" && ch.status !== "pass" && (
          <Link href={`/cases/${caseId}?tab=findings`} className="mt-1 inline-block text-xs font-medium text-primary underline underline-offset-2">Review them now</Link>
        )}
        {judge && judge.points.length > 0 && (
          <>
            <button onClick={() => setOpen((o) => !o)} aria-expanded={open} className="mt-1 inline-flex items-center gap-1 text-xs font-medium text-primary">
              {open ? "Hide" : "Show"} {judge.points.length} {judge.points.length === 1 ? "note" : "notes"}
              <ChevronDown className={cn("size-3.5 transition-transform", open && "rotate-180")} />
            </button>
            <AnimatePresence initial={false}>
              {open && (
                <motion.ul initial={{ height: 0, opacity: 0 }} animate={{ height: "auto", opacity: 1 }} exit={{ height: 0, opacity: 0 }} className="overflow-hidden">
                  {judge.points.map((p) => <li key={p} className="mt-1.5 border-l-2 border-warning/50 pl-2 text-xs leading-relaxed text-muted-foreground">{p}</li>)}
                </motion.ul>
              )}
            </AnimatePresence>
          </>
        )}
      </div>
    </motion.li>
  );
}

function ApproveDialog({ c, pkg, open, onOpenChange }: { c: CaseDetail; pkg: Package; open: boolean; onOpenChange: (o: boolean) => void }) {
  const qc = useQueryClient();
  const [reviewer, setReviewer] = useState(`${WORKSPACE.user.name} (DPO)`);
  const [note, setNote] = useState("");
  const [override, setOverride] = useState(false);
  const qa = pkg.qa;
  const warns = qa.checks.filter((x) => x.status === "warn");
  const approve = useMutation({
    mutationFn: () => api.approve(c.id, { reviewer, note: note || undefined, override_warnings: override }),
    onSuccess: (d) => {
      qc.setQueryData(qk.case(c.id), d);
      qc.invalidateQueries({ queryKey: qk.cases });
      qc.invalidateQueries({ queryKey: qk.audit(c.id) });
      onOpenChange(false);
      toast.success("Approved. The response is ready to send.");
    },
    onError: (e: Error) => {
      if (e instanceof ApiRequestError && e.status === 404) {
        // the shared demo inbox was reset and this id now belongs to a fresh request without a run
        onOpenChange(false);
        toast.info("This request was reset on the server (demo reset). Reloading its current state.");
        qc.invalidateQueries({ queryKey: qk.case(c.id) });
        return;
      }
      toast.error(e.message);
    },
  });
  const blocked = !reviewer.trim() || (warns.length > 0 && !override) || !qa.passed;

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="flex max-h-[88vh] flex-col gap-0 p-0 sm:max-w-lg">
        <DialogHeader className="border-b px-6 pt-6 pb-4">
          <DialogTitle className="text-lg">Approve the response</DialogTitle>
          <DialogDescription>Your decision is recorded in the audit log, then the response goes out.</DialogDescription>
        </DialogHeader>
        <div className="min-h-0 flex-1 space-y-5 overflow-y-auto px-6 py-5">
          <EvidenceSummary c={c} pkg={pkg} />
          {warns.length > 0 && (
            <div className="rounded-xl border border-warning/40 bg-warning-soft">
              <p className="flex items-center gap-2 px-4 pt-3 text-sm font-medium text-warning-strong"><TriangleAlert className="size-4" /> {warns.length} {warns.length === 1 ? "point" : "points"} to look at</p>
              <ul className="max-h-40 space-y-1.5 overflow-y-auto px-4 py-2 text-xs leading-relaxed">
                {warns.map((w) => (
                  <li key={w.id}><span className="font-medium">{QA_TEXT[w.id]?.title ?? w.label}:</span> {w.id === "judge" ? judgeNotes(w.detail).points.join(" · ") : w.detail}</li>
                ))}
              </ul>
              <label className="flex items-center gap-2.5 border-t border-warning/30 px-4 py-3 text-sm">
                <Checkbox checked={override} onCheckedChange={(v) => setOverride(v === true)} />
                I have read these points and approve anyway.
              </label>
            </div>
          )}
          <div className="space-y-1.5">
            <Label htmlFor="reviewer">Approved by</Label>
            <Input id="reviewer" value={reviewer} onChange={(e) => setReviewer(e.target.value)} />
          </div>
          <div className="space-y-1.5">
            <Label htmlFor="note">Note (optional)</Label>
            <Textarea id="note" value={note} onChange={(e) => setNote(e.target.value)} rows={2} />
          </div>
        </div>
        <DialogFooter className="mx-0 mb-0 rounded-b-xl px-6 py-4">
          <Button variant="ghost" onClick={() => onOpenChange(false)}>Cancel</Button>
          <Button onClick={() => approve.mutate()} disabled={blocked || approve.isPending}>
            {approve.isPending ? <Loader2 className="animate-spin" /> : <Stamp />} Approve
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}

/** What the reviewer is about to approve: shown before the decision, not after. */
function EvidenceSummary({ c, pkg }: { c: CaseDetail; pkg: Package }) {
  const records = pkg.data_copy.reduce((n, s) => n + s.entries.length, 0);
  const people = pkg.redaction_log.filter((r) => r.kind === "third_party_person" || r.kind === "employee").length;
  const passed = pkg.qa.checks.filter((q) => q.status === "pass").length;
  const rows: [string, string][] = [
    ["Recipient", c.requester_email.includes("@") ? `${c.requester_name} <${c.requester_email}>` : `${c.requester_name} (by post)`],
    ["Copy of the data", `${records} records in ${pkg.data_copy.length} categories`],
    ["Blacked out", `${pkg.redaction_log.length} passages (${people} names of other people)`],
    ["Quality checks", `${passed} of ${pkg.qa.checks.length} passed`],
  ];
  return (
    <div className="rounded-xl border bg-surface p-4">
      <p className="mb-2.5 text-xs font-semibold tracking-wide text-muted-foreground uppercase">You are approving</p>
      <dl className="grid grid-cols-[130px_1fr] gap-x-3 gap-y-2 text-sm">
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
