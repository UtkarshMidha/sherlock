"use client";

import { useState } from "react";
import Link from "next/link";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { motion } from "framer-motion";
import { ArrowRight, Cpu, Database, EyeOff, Gauge, Info, ScanEye, Search, ShieldCheck, Sparkles, UserRound, Users } from "lucide-react";
import { toast } from "sonner";
import { api } from "@/lib/api";
import { qk, useApiMode, useBenchmark, useHealth } from "@/lib/hooks/queries";
import type { Settings } from "@/lib/types";
import { config, setApiModeOverride, WORKSPACE, type ApiMode } from "@/lib/config";
import { modelShortName } from "@/lib/format";
import { Skeleton } from "@/components/ui/skeleton";
import { Tooltip, TooltipContent, TooltipTrigger } from "@/components/ui/tooltip";
import { cn } from "@/lib/utils";

const POLICIES: { id: Settings["employee_names"]; icon: typeof Users; label: string; shows: string; help: string }[] = [
  { id: "role", icon: Users, label: "Show their team", shows: "Customer service", help: "Replaces a colleague's name with their team. The record stays readable and the colleague stays private. Recommended." },
  { id: "keep", icon: UserRound, label: "Keep the name", shows: "Lena Fischer", help: "Colleagues' names stay visible. Only choose this if your staff have agreed that their names may be shared." },
  { id: "redact", icon: EyeOff, label: "Hide completely", shows: "Employee", help: "Replaces every colleague's name with the word Employee, without the team." },
];

const MODES: { id: ApiMode; label: string; help: string }[] = [
  { id: "live", label: "Live", help: "Talks to the Sherlock backend." },
  { id: "replay", label: "Replay", help: "Plays back a recorded real run. Use it when the backend is unreachable." },
  { id: "mock", label: "Mock", help: "Illustrative data in the browser, for development." },
];

const VISION_FALLBACK = "nvidia/Nemotron-3.5-Super-VL";

export default function SettingsPage() {
  const qc = useQueryClient();
  const mode = useApiMode();
  const { data: s, isLoading, isError } = useQuery({ queryKey: qk.settings, queryFn: () => api.getSettings(), retry: 0 });
  const save = useMutation({
    mutationFn: (n: Settings) => api.putSettings(n),
    onSuccess: (n) => { qc.setQueryData(qk.settings, n); toast.success("Saved"); },
    onError: (e: Error) => toast.error(e.message),
  });

  return (
    <div className="max-w-5xl space-y-8">
      <div>
        <h1 className="font-display text-4xl leading-tight tracking-tight sm:text-5xl">Settings</h1>
        <p className="mt-1 text-muted-foreground">How Sherlock prepares responses for {WORKSPACE.company}.</p>
      </div>

      <Section icon={Users} title="Colleagues' names" subtitle="When a record mentions one of your staff, what should the requester see?">
        {isLoading && <Skeleton className="h-32 w-full" />}
        {isError && <p className="text-sm text-muted-foreground">These settings are not available on this backend.</p>}
        {s && (
          <div className="grid gap-3 md:grid-cols-3">
            {POLICIES.map((p) => {
              const on = s.employee_names === p.id;
              return (
                <button key={p.id} onClick={() => save.mutate({ ...s, employee_names: p.id })} aria-pressed={on}
                  className={cn("relative rounded-xl border p-5 text-left transition-colors focus-visible:ring-2 focus-visible:ring-ring focus-visible:outline-none", on ? "border-primary bg-info-soft" : "bg-card hover:bg-surface")}>
                  {on && <motion.span layoutId="policy-on" className="absolute inset-0 rounded-xl ring-2 ring-primary" transition={{ type: "spring", stiffness: 420, damping: 34 }} />}
                  <div className="flex items-start justify-between gap-2">
                    <span className={cn("flex size-9 items-center justify-center rounded-lg", on ? "bg-primary text-primary-foreground" : "bg-surface text-muted-foreground")}><p.icon className="size-4" /></span>
                    <Help text={p.help} />
                  </div>
                  <p className="mt-3 text-[15px] font-semibold">{p.label}</p>
                  <p className="mt-2 text-xs text-muted-foreground">The requester sees</p>
                  <p className={cn("mt-1 inline-block rounded-md px-2 py-1 text-sm font-medium", p.id === "keep" ? "bg-surface" : "bg-redact text-redact-foreground")}>{p.shows}</p>
                </button>
              );
            })}
          </div>
        )}
      </Section>

      <Section icon={Gauge} title="When to ask you" subtitle="Sherlock marks records it is not sure about. You confirm those before you approve.">
        {s ? <Threshold key={s.review_threshold} value={s.review_threshold} onCommit={(v) => save.mutate({ ...s, review_threshold: v })} /> : <Skeleton className="h-20 w-full" />}
      </Section>

      <Section icon={Cpu} title="Models" subtitle="Every step runs on open-weight models.">
        <Models />
      </Section>

      <Section icon={Database} title="Data source" subtitle="Where this app gets its data.">
        <div className="grid gap-3 sm:grid-cols-3">
          {MODES.filter((m) => m.id !== "live" || config.liveEnabled).map((m) => (
            <button key={m.id} onClick={() => setApiModeOverride(m.id)} aria-pressed={mode === m.id}
              className={cn("rounded-xl border p-4 text-left focus-visible:ring-2 focus-visible:ring-ring focus-visible:outline-none", mode === m.id ? "border-primary bg-info-soft ring-1 ring-primary" : "bg-card hover:bg-surface")}>
              <p className="text-sm font-semibold">{m.label}</p>
              <p className="mt-1 text-xs text-muted-foreground">{m.help}</p>
            </button>
          ))}
        </div>
      </Section>
    </div>
  );
}

function Section({ icon: Icon, title, subtitle, children }: { icon: typeof Users; title: string; subtitle: string; children: React.ReactNode }) {
  return (
    <section className="rounded-2xl border bg-card p-4 shadow-sm sm:p-7">
      <div className="mb-5 flex items-start gap-3">
        <span className="flex size-10 shrink-0 items-center justify-center rounded-xl bg-info-soft text-primary"><Icon className="size-5" /></span>
        <div>
          <h2 className="text-lg font-semibold">{title}</h2>
          <p className="text-sm text-muted-foreground">{subtitle}</p>
        </div>
      </div>
      {children}
    </section>
  );
}

function Help({ text }: { text: string }) {
  return (
    <Tooltip>
      <TooltipTrigger asChild>
        <span role="img" tabIndex={0} aria-label={text} className="rounded-full p-0.5 text-muted-foreground outline-none hover:text-foreground focus-visible:ring-2 focus-visible:ring-ring">
          <Info className="size-4" />
        </span>
      </TooltipTrigger>
      <TooltipContent className="max-w-xs text-xs leading-relaxed">{text}</TooltipContent>
    </Tooltip>
  );
}

function Threshold({ value, onCommit }: { value: number; onCommit: (v: number) => void }) {
  const [v, setV] = useState(value);
  const commit = () => v !== value && onCommit(v);
  return (
    <div className="grid gap-6 md:grid-cols-[1fr_260px] md:items-center">
      <div>
        <div className="flex items-baseline justify-between gap-3">
          <label htmlFor="threshold" className="text-sm font-medium">Ask me when Sherlock is less than</label>
          <span className="font-display text-3xl leading-none tabular sm:text-4xl">{Math.round(v * 100)}%</span>
        </div>
        <input id="threshold" type="range" min={0.5} max={0.95} step={0.05} value={v}
          onChange={(e) => setV(Number(e.target.value))} onPointerUp={commit} onKeyUp={commit}
          className="mt-3 w-full accent-primary" />
        <div className="mt-1 flex justify-between text-xs text-muted-foreground"><span>50% · fewer questions</span><span>95% · more questions</span></div>
      </div>
      <div className="flex gap-2 rounded-xl bg-surface p-4 text-sm text-muted-foreground">
        <Help text="Every included record gets a confidence score. Records below this line are marked Review and approval waits until you have confirmed them. A higher line means more records to check by hand." />
        <p>Records below {Math.round(v * 100)}% confidence are marked <b className="font-medium text-warning-strong">Review</b>.</p>
      </div>
    </div>
  );
}

function Models() {
  const { data: h } = useHealth();
  const { data: bench } = useBenchmark();
  if (!h) return <Skeleton className="h-40 w-full" />;
  const agents = [
    { role: "Search agent", does: "Plans the searches and decides what belongs to the requester", model: h.models.agent, icon: Sparkles },
    { role: "Image reader", does: "Reads photos and scanned letters", model: h.models.vision ?? VISION_FALLBACK, icon: ScanEye },
    { role: "Semantic search", does: "Finds records by meaning, not only by keywords", model: h.models.embed, icon: Search },
    ...(h.models.judge ? [{ role: "Independent reviewer", does: "Checks every draft before you see it", model: h.models.judge, icon: ShieldCheck }] : []),
  ];
  const ours = bench?.systems.find((x) => x.id === "sherlock");
  const big = bench?.systems.find((x) => x.id === "nemotron_super");
  const facts: [string, string, string][] = [
    ["Provider", h.provider, `Runs the models. "${h.endpoint_label}" means shared, pay-per-use capacity instead of a dedicated server reserved for you.`],
    ["Data region", h.data_residency, "Where the models process requests, as reported by the backend. Serverless capacity is not pinned to one country; a dedicated endpoint can be."],
    ["Data retention", h.zdr_enabled ? "Zero data retention" : "Provider default", "With zero data retention the provider keeps no prompts or answers after it has replied."],
  ];
  return (
    <div className="space-y-5">
      <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
        {agents.map((a) => (
          <div key={a.role} className="rounded-xl border bg-surface p-4">
            <span className="flex size-8 items-center justify-center rounded-lg bg-info-soft text-primary"><a.icon className="size-4" /></span>
            <p className="mt-3 text-sm font-semibold">{modelShortName(a.model)}</p>
            <p className="text-xs font-medium text-muted-foreground">{a.role}</p>
            <p className="mt-1 text-xs leading-relaxed text-muted-foreground">{a.does}</p>
          </div>
        ))}
      </div>
      <dl className="divide-y rounded-xl border">
        {facts.map(([k, v, help]) => (
          <div key={k} className="grid grid-cols-[96px_1fr_auto] items-center gap-3 px-3 py-3 text-sm sm:grid-cols-[160px_1fr_auto] sm:px-4">
            <dt className="text-muted-foreground">{k}</dt>
            <dd className="font-medium">{v}</dd>
            <Help text={help} />
          </div>
        ))}
      </dl>
      {ours && big && (
        <Link href="/analysis" className="group flex items-center justify-between gap-4 rounded-xl border border-primary/30 bg-info-soft px-5 py-4 text-sm transition-colors hover:border-primary/60">
          <span>
            <span className="font-semibold">Bigger search agent available:</span> {modelShortName(big.model ?? "")} found {Math.round(big.item_recall * 100)}% of records with {Math.round(big.item_precision * 100)}% precision in the analysis,
            at {(big.cost_per_request_usd / ours.cost_per_request_usd).toFixed(1)}× the cost per request. Switching is a backend setting.
          </span>
          <ArrowRight className="size-4 shrink-0 transition-transform group-hover:translate-x-0.5" />
        </Link>
      )}
    </div>
  );
}
