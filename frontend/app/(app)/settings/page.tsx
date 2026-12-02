"use client";

import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { toast } from "sonner";
import { api } from "@/lib/api";
import { qk, useApiMode, useHealth } from "@/lib/hooks/queries";
import type { Settings } from "@/lib/types";
import { setApiModeOverride, type ApiMode } from "@/lib/config";
import { modelShortName } from "@/lib/format";
import { Skeleton } from "@/components/ui/skeleton";
import { cn } from "@/lib/utils";

const POLICIES: { id: Settings["employee_names"]; label: string; hint: string }[] = [
  { id: "role", label: "Replace with role", hint: "[Mitarbeiter:in Kundenservice]" },
  { id: "keep", label: "Keep names", hint: "Staff names stay visible" },
  { id: "redact", label: "Redact", hint: "[Mitarbeiter:in]" },
];

export default function SettingsPage() {
  const qc = useQueryClient();
  const { data: health } = useHealth();
  const mode = useApiMode();
  const { data: s, isLoading, isError } = useQuery({ queryKey: qk.settings, queryFn: () => api.getSettings(), retry: 0 });
  const save = useMutation({
    mutationFn: (n: Settings) => api.putSettings(n),
    onSuccess: (n) => { qc.setQueryData(qk.settings, n); toast.success("Settings saved"); },
    onError: (e: Error) => toast.error(e.message),
  });

  return (
    <div className="max-w-2xl space-y-6">
      <h2 className="text-2xl font-semibold tracking-tight">Settings</h2>

      <section className="rounded-xl border bg-card p-5 shadow-sm">
        <h3 className="text-sm font-semibold">Redaction policy</h3>
        {isLoading && <Skeleton className="mt-3 h-24 w-full" />}
        {isError && <p className="mt-2 text-sm text-muted-foreground">Settings are not available on this backend.</p>}
        {s && (
          <div className="mt-3 space-y-5">
            <fieldset>
              <legend className="mb-2 text-sm text-muted-foreground">Employee names in the copy</legend>
              <div className="grid gap-2 sm:grid-cols-3">
                {POLICIES.map((p) => (
                  <button key={p.id} onClick={() => save.mutate({ ...s, employee_names: p.id })} aria-pressed={s.employee_names === p.id}
                    className={cn("rounded-lg border p-3 text-left text-sm focus-visible:ring-2 focus-visible:ring-ring focus-visible:outline-none", s.employee_names === p.id ? "border-primary bg-info-soft" : "hover:bg-surface")}>
                    <span className="font-medium">{p.label}</span>
                    <span className="block font-mono text-[11px] text-muted-foreground">{p.hint}</span>
                  </button>
                ))}
              </div>
            </fieldset>
            <label className="block text-sm">
              <span className="text-muted-foreground">Review threshold: <span className="font-mono text-foreground">{s.review_threshold.toFixed(2)}</span></span>
              <input type="range" min={0.5} max={0.95} step={0.05} defaultValue={s.review_threshold}
                onPointerUp={(e) => save.mutate({ ...s, review_threshold: Number((e.target as HTMLInputElement).value) })}
                onKeyUp={(e) => save.mutate({ ...s, review_threshold: Number((e.target as HTMLInputElement).value) })}
                className="mt-2 w-full accent-primary" />
              <span className="text-xs text-muted-foreground">Included records below this confidence are marked for human review.</span>
            </label>
          </div>
        )}
      </section>

      <section className="rounded-xl border bg-card p-5 text-sm shadow-sm">
        <h3 className="mb-3 font-semibold">Models and residency</h3>
        {health ? (
          <dl className="grid grid-cols-[140px_1fr] gap-y-1.5">
            <dt className="text-muted-foreground">Provider</dt><dd>{health.provider} · {health.endpoint_label}</dd>
            <dt className="text-muted-foreground">Agent</dt><dd>{modelShortName(health.models.agent)} <span className="font-mono text-xs text-muted-foreground">{health.models.agent}</span></dd>
            <dt className="text-muted-foreground">Judge</dt><dd className="font-mono text-xs leading-5">{health.models.judge ?? "–"}</dd>
            <dt className="text-muted-foreground">Embeddings</dt><dd className="font-mono text-xs leading-5">{health.models.embed}</dd>
            <dt className="text-muted-foreground">Data residency</dt><dd>{health.data_residency}</dd>
            <dt className="text-muted-foreground">Zero data retention</dt><dd>{health.zdr_enabled ? "On" : "Off"}</dd>
          </dl>
        ) : <Skeleton className="h-24 w-full" />}
      </section>

      <section className="rounded-xl border bg-card p-5 text-sm shadow-sm">
        <h3 className="mb-1 font-semibold">Data source</h3>
        <p className="mb-3 text-muted-foreground">Live talks to the backend. Replay plays a recorded real run when the backend is unavailable.</p>
        <div className="flex gap-2">
          {(["live", "replay", "mock"] as ApiMode[]).map((m) => (
            <button key={m} onClick={() => setApiModeOverride(m)}
              className={cn("rounded-lg border px-3 py-1.5 text-xs font-medium capitalize focus-visible:ring-2 focus-visible:ring-ring focus-visible:outline-none", mode === m ? "border-primary bg-info-soft text-primary" : "hover:bg-surface")}>
              {m}
            </button>
          ))}
        </div>
      </section>
    </div>
  );
}
