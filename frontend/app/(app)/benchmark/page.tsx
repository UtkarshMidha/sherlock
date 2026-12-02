"use client";

import { ArrowRight } from "lucide-react";
import { useBenchmark } from "@/lib/hooks/queries";
import type { BenchmarkResult, BenchmarkSystem } from "@/lib/types";
import { Skeleton } from "@/components/ui/skeleton";
import { Grow } from "@/components/motion/gsap";
import { Kpi, LegendDot, MethodBoxes, PageHeader, pct, Watermark } from "@/components/analysis/shared";

const NAMES: Partial<Record<BenchmarkSystem["id"], { name: string; bar: string }>> = {
  keyword_presidio: { name: "By hand", bar: "bg-chart-2" },
  sherlock_no_agent: { name: "Sherlock, no agent", bar: "bg-chart-mid" },
  sherlock: { name: "Sherlock", bar: "bg-chart-1" },
};

const METRICS: { key: "item_recall" | "item_precision" | "redaction_f1"; label: string; hint: string }[] = [
  { key: "item_recall", label: "Records found", hint: "of the requester's records make it into the response" },
  { key: "item_precision", label: "Right person", hint: "of the included records really belong to the requester" },
  { key: "redaction_f1", label: "Others protected", hint: "how well other people's details are blacked out" },
];

export default function BenchmarkPage() {
  const { data, isLoading, isError } = useBenchmark();
  return (
    <div className="space-y-8">
      <PageHeader title="Benchmark" subtitle="How Sherlock compares with searching and blacking out by hand, on the same requests." data={data} />
      {isLoading && <Skeleton className="h-96 w-full rounded-2xl" />}
      {isError && <p className="rounded-2xl border border-dashed p-12 text-center text-sm text-muted-foreground">No results yet. They appear here after the first measured run.</p>}
      {data && <Body data={data} />}
    </div>
  );
}

function Body({ data }: { data: BenchmarkResult }) {
  const by = (id: BenchmarkSystem["id"]) => data.systems.find((s) => s.id === id);
  const ours = by("sherlock");
  const manual = by("keyword_presidio");
  const trio = [manual, by("sherlock_no_agent"), ours].filter((s): s is BenchmarkSystem => !!s);
  if (!ours) return null;

  return (
    <div className="relative space-y-6">
      {!data.measured && <Watermark />}
      <section className="rounded-2xl border bg-linear-to-br from-info-soft via-card to-card p-5 shadow-sm sm:p-8">
        <p className="max-w-3xl font-display text-2xl leading-tight tracking-tight sm:text-[34px]">
          Sherlock finds {pct(ours.item_recall)} of a requester&apos;s records{ours.wrong_person_items === 0 ? " and never mixes people up." : "."}
        </p>
        <div className="mt-6 grid grid-cols-2 gap-6 sm:mt-8 sm:gap-8 md:grid-cols-4">
          <Kpi label="Records found" value={ours.item_recall * 100} format={(n) => `${n.toFixed(1)}%`} />
          <Kpi label="Right person" value={ours.item_precision * 100} format={(n) => `${n.toFixed(1)}%`} delay={0.1} />
          <Kpi label="Wrong-person records" value={ours.wrong_person_items} format={(n) => String(Math.round(n))} tone={ours.wrong_person_items === 0 ? "good" : undefined} delay={0.2} />
          <Kpi label="Other people left visible" value={ours.leaks} format={(n) => String(Math.round(n))} tone={ours.leaks === 0 ? "good" : undefined} delay={0.3} />
        </div>
      </section>

      <div className="grid gap-6 lg:grid-cols-[3fr_2fr]">
        <section className="rounded-2xl border bg-card p-4 shadow-sm sm:p-6">
          <div className="flex flex-wrap items-center justify-between gap-3">
            <h2 className="text-base font-semibold">Side by side</h2>
            <div className="flex flex-wrap gap-3">{trio.map((s) => <LegendDot key={s.id} className={NAMES[s.id]?.bar ?? "bg-chart-2"}>{NAMES[s.id]?.name ?? s.label}</LegendDot>)}</div>
          </div>
          <Grow className="mt-5 space-y-6">
            {METRICS.map((m) => (
              <div key={m.key}>
                <p className="text-sm"><span className="font-medium">{m.label}</span> <span className="text-muted-foreground">· {m.hint}</span></p>
                <div className="mt-2.5 space-y-2">
                  {trio.map((s) => (
                    <div key={s.id} className="grid grid-cols-[100px_1fr_52px] items-center gap-2 text-sm sm:grid-cols-[130px_1fr_60px] sm:gap-3" title={`${NAMES[s.id]?.name ?? s.label}: ${pct(s[m.key])}`}>
                      <span className={s.id === "sherlock" ? "font-medium" : "text-muted-foreground"}>{NAMES[s.id]?.name ?? s.label}</span>
                      <div className="h-2.5 overflow-hidden rounded-full bg-muted">
                        <div data-grow className={`h-full rounded-full ${NAMES[s.id]?.bar ?? "bg-chart-2"}`} style={{ width: `${s[m.key] * 100}%` }} />
                      </div>
                      <span className={`text-right tabular ${s.id === "sherlock" ? "font-semibold" : "text-muted-foreground"}`}>{pct(s[m.key])}</span>
                    </div>
                  ))}
                </div>
              </div>
            ))}
          </Grow>
        </section>

        {manual && (
          <section className="flex flex-col rounded-2xl border bg-card p-4 shadow-sm sm:p-6">
            <h2 className="text-base font-semibold">Mistakes that would reach the requester</h2>
            <p className="text-sm text-muted-foreground">Across all {data.dataset.subjects} test requests.</p>
            <div className="mt-5 flex flex-1 flex-col justify-center gap-4">
              <Mistake label="Records of a different person sent out" manual={manual.wrong_person_items} ours={ours.wrong_person_items} />
              <Mistake label="Other people's details left visible" manual={manual.leaks} ours={ours.leaks} />
            </div>
          </section>
        )}
      </div>

      <MethodBoxes data={data} />
    </div>
  );
}

function Mistake({ label, manual, ours }: { label: string; manual: number; ours: number }) {
  return (
    <div className="rounded-xl border bg-surface p-4">
      <p className="text-sm font-medium">{label}</p>
      <div className="mt-3 flex items-end gap-4">
        <div>
          <p className="font-display text-4xl leading-none text-muted-foreground tabular">{manual}</p>
          <p className="mt-1 text-xs text-muted-foreground">By hand</p>
        </div>
        <ArrowRight className="mb-5 size-5 text-muted-foreground" />
        <div>
          <p className={`font-display text-4xl leading-none tabular ${ours === 0 ? "text-success" : ""}`}>{ours}</p>
          <p className="mt-1 text-xs font-medium">Sherlock</p>
        </div>
      </div>
    </div>
  );
}
