"use client";

import { BadgeCheck, FlaskConical } from "lucide-react";
import type { BenchmarkResult, BenchmarkSystem } from "@/lib/types";
import { fmtDate, modelShortName } from "@/lib/format";
import { CountUp } from "@/components/motion/gsap";

export const pct = (n: number, d = 1) => `${(n * 100).toFixed(d)}%`;
export const isClosed = (s: BenchmarkSystem) => s.id.startsWith("closed");
/** Model behind a system, as people say it ("Claude Haiku 5.5"), without "Same pipeline on ..." */
export const modelName = (s: BenchmarkSystem) => (s.model ? modelShortName(s.model) : s.label);

export function PageHeader({ title, subtitle, data }: { title: string; subtitle: string; data?: BenchmarkResult }) {
  return (
    <div className="flex flex-wrap items-end justify-between gap-4">
      <div>
        <h1 className="font-display text-4xl leading-tight tracking-tight sm:text-5xl">{title}</h1>
        <p className="mt-1 max-w-2xl text-muted-foreground">{subtitle}</p>
      </div>
      {data &&
        (data.measured ? (
          <span className="inline-flex items-center gap-1.5 rounded-full border border-success/30 bg-success-soft px-3 py-1 text-xs font-medium text-success">
            <BadgeCheck className="size-3.5" /> Measured {fmtDate(data.generated_at)}
          </span>
        ) : (
          <span className="inline-flex items-center gap-1.5 rounded-full border border-warning/40 bg-warning-soft px-3 py-1 text-xs font-medium text-warning-strong">
            <FlaskConical className="size-3.5" /> Illustrative, not measured
          </span>
        ))}
    </div>
  );
}

export function Kpi({ label, value, format, tone, delay = 0 }: { label: string; value: number; format: (n: number) => string; tone?: "good"; delay?: number }) {
  return (
    <div>
      <p className={tone === "good" ? "font-display text-4xl leading-none text-success sm:text-5xl" : "font-display text-4xl leading-none sm:text-5xl"}>
        <CountUp value={value} format={format} delay={delay} />
      </p>
      <p className="mt-2 text-sm text-muted-foreground">{label}</p>
    </div>
  );
}

export function MethodBoxes({ data }: { data: BenchmarkResult }) {
  const d = data.dataset;
  const boxes: [string, string][] = [
    ["Test data", `${d.items.toLocaleString("en-US")} records across 7 company systems, from ${d.subjects} people asking for their data.`],
    ["Answer key", `${d.gold_items} records and ${d.gold_third_party_spans} details of other people, labelled by hand before any run.`],
    ["Scoring", "A record counts when it is in the response. A detail of someone else counts as hidden when it is blacked out."],
    ["Fair comparison", `Every system gets the same requests, the same records and the same prompts. Measured ${fmtDate(data.generated_at)}.`],
  ];
  return (
    <section>
      <h2 className="mb-3 text-sm font-semibold text-muted-foreground">How this was measured</h2>
      <div className="grid gap-3 sm:grid-cols-2 xl:grid-cols-4">
        {boxes.map(([k, v]) => (
          <div key={k} className="rounded-xl border bg-card p-4 shadow-sm">
            <p className="text-sm font-semibold">{k}</p>
            <p className="mt-1 text-sm leading-relaxed text-muted-foreground">{v}</p>
          </div>
        ))}
      </div>
    </section>
  );
}

export function Watermark() {
  return (
    <div aria-hidden className="pointer-events-none absolute inset-0 z-10 flex items-center justify-center overflow-hidden">
      <span className="-rotate-12 text-7xl font-bold tracking-widest text-warning/15 select-none">ILLUSTRATIVE</span>
    </div>
  );
}

export function LegendDot({ className, children }: { className: string; children: React.ReactNode }) {
  return <span className="inline-flex items-center gap-1.5 text-xs text-muted-foreground"><span className={`size-2.5 rounded-full ${className}`} />{children}</span>;
}
