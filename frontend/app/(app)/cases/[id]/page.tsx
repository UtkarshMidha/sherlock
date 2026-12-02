"use client";

import { Suspense, useEffect, useRef, useState } from "react";
import Link from "next/link";
import { useParams, useRouter, useSearchParams } from "next/navigation";
import { useQueryClient } from "@tanstack/react-query";
import { motion } from "framer-motion";
import { ArrowLeft } from "lucide-react";
import { toast } from "sonner";
import { ApiRequestError } from "@/lib/api";
import { qk, useCase, useFindings } from "@/lib/hooks/queries";
import { CaseHeader, NextStepDock, VerifyDialog } from "@/components/case/CaseHeader";
import { CaseProgress } from "@/components/case/CaseProgress";
import { OverviewTab } from "@/components/case/OverviewTab";
import { RunTab } from "@/components/run/RunTab";
import { FindingsTab } from "@/components/findings/FindingsTab";
import { PackageTab } from "@/components/package/PackageTab";
import { AuditTab } from "@/components/audit/AuditTab";
import { Skeleton } from "@/components/ui/skeleton";
import { cn } from "@/lib/utils";
import { TABS, type Tab } from "@/components/case/tabs";

export default function CasePage() {
  return (
    <Suspense fallback={<Skeleton className="h-40 w-full" />}>
      <CaseView />
    </Suspense>
  );
}

function CaseView() {
  const { id } = useParams<{ id: string }>();
  const search = useSearchParams();
  const router = useRouter();
  const qc = useQueryClient();
  const tabParam = search.get("tab") as Tab | null;
  const tab: Tab = tabParam && TABS.includes(tabParam) ? tabParam : "overview";
  const setTab = (t: Tab) => router.replace(`/cases/${id}?tab=${t}`, { scroll: false });
  const [verifyOpen, setVerifyOpen] = useState(false);

  const { data: c, isLoading, isError, error, refetch } = useCase(id);
  const hasRun = !!c?.latest_run_id;
  const { data: findings } = useFindings(id, hasRun && c?.status !== "running");
  const gone = error instanceof ApiRequestError && error.status === 404;

  useEffect(() => {
    if (!gone) return;
    toast.info("This request no longer exists (the inbox was reset)", { id: "case-gone" });
    router.replace("/");
  }, [gone, router]);

  // Case ids are reused after a demo reset: if this id lost its run, the request was reset under us.
  const lastRun = useRef<string | null | undefined>(undefined);
  const runId = c?.latest_run_id;
  useEffect(() => {
    if (runId === undefined) return;
    if (lastRun.current && !runId) {
      toast.info("This request was reset on the server. Showing its current state.", { id: "case-reset" });
      qc.removeQueries({ queryKey: qk.findings(id) });
      qc.removeQueries({ queryKey: qk.pkg(id) });
      qc.invalidateQueries({ queryKey: qk.audit(id) });
      router.replace(`/cases/${id}?tab=overview`, { scroll: false });
    }
    lastRun.current = runId;
  }, [runId, id, qc, router]);

  if (isLoading || gone) return <div className="space-y-4"><Skeleton className="h-28 w-full" /><Skeleton className="h-64 w-full" /></div>;
  if (isError || !c)
    return (
      <p className="text-sm text-muted-foreground">
        Could not load this request ({(error as Error)?.message}). <button className="text-primary underline" onClick={() => refetch()}>Retry</button>
      </p>
    );

  const labels: Record<Tab, React.ReactNode> = {
    overview: "Overview",
    run: "Run",
    findings: <>Findings{findings && <span className="ml-1.5 rounded-full bg-muted px-1.5 text-[11px] text-muted-foreground tabular">{findings.filter((f) => f.included).length}</span>}</>,
    package: "Package",
    audit: "Audit log",
  };

  return (
    <div className="space-y-7 pb-28">
      <Link href="/" className="inline-flex items-center gap-1.5 text-sm text-muted-foreground transition-colors hover:text-foreground">
        <ArrowLeft className="size-4" /> All requests
      </Link>
      <CaseHeader c={c} onVerify={() => setVerifyOpen(true)} />
      <CaseProgress c={c} />
      <div role="tablist" aria-label="Request sections" className="-mx-4 flex gap-1 overflow-x-auto border-b px-4 whitespace-nowrap sm:mx-0 sm:px-0">
        {TABS.map((t) => (
          <button
            key={t}
            role="tab"
            aria-selected={tab === t}
            onClick={() => setTab(t)}
            className={cn(
              "relative px-3.5 py-2.5 text-sm transition-colors focus-visible:ring-2 focus-visible:ring-ring focus-visible:outline-none",
              tab === t ? "font-medium text-foreground" : "text-muted-foreground hover:text-foreground",
            )}
          >
            {labels[t]}
            {tab === t && <motion.span layoutId="case-tab" className="absolute inset-x-1 -bottom-px h-0.5 rounded-full bg-primary" transition={{ type: "spring", stiffness: 500, damping: 38 }} />}
          </button>
        ))}
      </div>
      <motion.div key={tab} role="tabpanel" initial={{ opacity: 0, y: 6 }} animate={{ opacity: 1, y: 0 }} transition={{ duration: 0.25, ease: "easeOut" }}>
        {tab === "overview" && <OverviewTab c={c} />}
        {tab === "run" && <RunTab c={c} setTab={setTab} />}
        {tab === "findings" && <FindingsTab c={c} />}
        {tab === "package" && <PackageTab c={c} />}
        {tab === "audit" && <AuditTab caseId={c.id} />}
      </motion.div>
      <NextStepDock c={c} tab={tab} setTab={setTab} onVerify={() => setVerifyOpen(true)} />
      {!c.identity_verified && <VerifyDialog c={c} open={verifyOpen} onOpenChange={setVerifyOpen} />}
    </div>
  );
}
