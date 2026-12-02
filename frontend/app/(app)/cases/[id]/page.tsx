"use client";

import { Suspense, useEffect } from "react";
import { useParams, useRouter, useSearchParams } from "next/navigation";
import { toast } from "sonner";
import { ApiRequestError } from "@/lib/api";
import { useCase, useFindings } from "@/lib/hooks/queries";
import { CaseHeader } from "@/components/case/CaseHeader";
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
  const tabParam = search.get("tab") as Tab | null;
  const tab: Tab = tabParam && TABS.includes(tabParam) ? tabParam : "overview";
  const setTab = (t: Tab) => router.replace(`/cases/${id}?tab=${t}`, { scroll: false });

  const { data: c, isLoading, isError, error, refetch } = useCase(id);
  const hasRun = !!c?.latest_run_id;
  const { data: findings } = useFindings(id, hasRun && c?.status !== "running");
  const gone = error instanceof ApiRequestError && error.status === 404;

  useEffect(() => {
    if (!gone) return;
    toast.info("This request no longer exists (demo was reset)", { id: "case-gone" });
    router.replace("/");
  }, [gone, router]);

  if (isLoading || gone) return <div className="space-y-4"><Skeleton className="h-16 w-full" /><Skeleton className="h-64 w-full" /></div>;
  if (isError || !c)
    return (
      <p className="text-sm text-muted-foreground">
        Could not load this request ({(error as Error)?.message}). <button className="text-primary underline" onClick={() => refetch()}>Retry</button>
      </p>
    );

  const labels: Record<Tab, string> = {
    overview: "Overview",
    run: "Run",
    findings: findings ? `Findings (${findings.length})` : "Findings",
    package: "Package",
    audit: "Audit",
  };

  return (
    <div className="space-y-6">
      <CaseHeader c={c} tab={tab} setTab={setTab} />
      <CaseProgress c={c} />
      <div role="tablist" aria-label="Case sections" className="flex gap-1 border-b">
        {TABS.map((t) => (
          <button
            key={t}
            role="tab"
            aria-selected={tab === t}
            onClick={() => setTab(t)}
            className={cn(
              "-mb-px border-b-2 px-3 py-2 text-sm transition-colors focus-visible:ring-2 focus-visible:ring-ring focus-visible:outline-none",
              tab === t ? "border-primary font-medium text-foreground" : "border-transparent text-muted-foreground hover:text-foreground",
            )}
          >
            {labels[t]}
          </button>
        ))}
      </div>
      <div role="tabpanel">
        {tab === "overview" && <OverviewTab c={c} />}
        {tab === "run" && <RunTab c={c} setTab={setTab} />}
        {tab === "findings" && <FindingsTab c={c} />}
        {tab === "package" && <PackageTab c={c} />}
        {tab === "audit" && <AuditTab caseId={c.id} />}
      </div>
    </div>
  );
}
