"use client";

import { Bar, BarChart, CartesianGrid, XAxis, YAxis } from "recharts";
import { FlaskConical } from "lucide-react";
import { useBenchmark } from "@/lib/hooks/queries";
import type { BenchmarkResult, BenchmarkSystem } from "@/lib/types";
import { fmtDateTime } from "@/lib/format";
import { ChartContainer, ChartLegend, ChartLegendContent, ChartTooltip, ChartTooltipContent, type ChartConfig } from "@/components/ui/chart";
import { Accordion, AccordionContent, AccordionItem, AccordionTrigger } from "@/components/ui/accordion";
import { Skeleton } from "@/components/ui/skeleton";
import { cn } from "@/lib/utils";

export default function BenchmarkPage() {
  const { data, isLoading, isError, error } = useBenchmark();
  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-end justify-between gap-4">
        <div>
          <h2 className="text-2xl font-semibold tracking-tight">Benchmark</h2>
          <p className="text-sm text-muted-foreground">Sherlock vs what a DPO does by hand today, on a labelled synthetic dataset.</p>
        </div>
        {data && (
          data.measured
            ? <span className="rounded-md border border-success/30 bg-success-soft px-2 py-1 text-xs font-medium text-success">Measured · {fmtDateTime(data.generated_at)}</span>
            : <span className="rounded-md border border-warning/40 bg-warning-soft px-2 py-1 text-xs font-medium text-warning-strong">Illustrative data, not measured</span>
        )}
      </div>
      {isLoading && <Skeleton className="h-96 w-full" />}
      {isError && (
        <div className="rounded-xl border border-dashed p-12 text-center text-sm text-muted-foreground">
          No benchmark results yet ({(error as Error)?.message}). Run the eval harness to produce them.
        </div>
      )}
      {data && <BenchmarkBody data={data} />}
    </div>
  );
}

function BenchmarkBody({ data }: { data: BenchmarkResult }) {
  const ours = data.systems.find((s) => s.id === "sherlock");
  return (
    <div className="relative space-y-6">
      {!data.measured && (
        <div aria-hidden className="pointer-events-none absolute inset-0 z-10 flex items-center justify-center overflow-hidden">
          <span className="-rotate-12 text-7xl font-bold tracking-widest text-warning/15 select-none">ILLUSTRATIVE</span>
        </div>
      )}
      {ours && <BenchmarkKpis s={ours} />}
      {ours && (
        <p className="rounded-xl border border-primary/30 bg-info-soft px-5 py-3 text-sm font-medium text-subject-foreground">
          {ours.item_recall >= 1 ? "Finds every record" : `Finds ${(ours.item_recall * 100).toFixed(1)}% of records`}, {ours.leaks} leaks,{" "}
          {ours.wrong_person_items} wrong-person, at ${ours.cost_per_request_usd.toFixed(3)} per request.
        </p>
      )}
      <BenchmarkChart systems={data.systems} />
      <BenchmarkTable systems={data.systems} />
      <Methodology data={data} />
    </div>
  );
}

function BenchmarkKpis({ s }: { s: BenchmarkSystem }) {
  const tiles: [string, string, boolean?][] = [
    ["Item recall", s.item_recall.toFixed(3)],
    ["Different-person records", String(s.wrong_person_items), s.wrong_person_items === 0],
    ["Third-party leaks", String(s.leaks), s.leaks === 0],
    ["Redaction F1", s.redaction_f1.toFixed(3)],
    ["Cost per request", `$${s.cost_per_request_usd.toFixed(3)}`],
    ["Median time", `${s.latency_p50_s.toFixed(0)} s`],
  ];
  return (
    <div className="grid grid-cols-2 gap-3 md:grid-cols-3 xl:grid-cols-6">
      {tiles.map(([label, value, good]) => (
        <div key={label} className="rounded-xl border border-primary/20 bg-card p-4 shadow-sm">
          <p className="text-xs text-muted-foreground">Sherlock · {label}</p>
          <p className={cn("mt-1 font-mono text-2xl font-semibold tabular", good && "text-success")}>{value}</p>
        </div>
      ))}
    </div>
  );
}

const chartConfig = {
  item_recall: { label: "Item recall", color: "var(--chart-1)" },
  item_precision: { label: "Item precision", color: "var(--chart-2)" },
  redaction_f1: { label: "Redaction F1", color: "var(--chart-4)" },
} satisfies ChartConfig;

function BenchmarkChart({ systems }: { systems: BenchmarkSystem[] }) {
  const rows = systems.map((s) => ({ name: s.label, item_recall: s.item_recall, item_precision: s.item_precision, redaction_f1: s.redaction_f1 }));
  return (
    <div className="rounded-xl border bg-card p-5 shadow-sm">
      <h3 className="mb-4 text-sm font-semibold">Quality by system</h3>
      <ChartContainer config={chartConfig} className="h-[280px] w-full">
        <BarChart data={rows} barGap={4}>
          <CartesianGrid vertical={false} />
          <XAxis dataKey="name" tickLine={false} axisLine={false} fontSize={12} />
          <YAxis domain={[0, 1]} tickFormatter={(v) => `${Math.round(v * 100)}%`} tickLine={false} axisLine={false} width={40} fontSize={12} />
          <ChartTooltip content={<ChartTooltipContent />} />
          <ChartLegend content={<ChartLegendContent />} />
          <Bar dataKey="item_recall" fill="var(--chart-1)" radius={4} isAnimationActive={false} />
          <Bar dataKey="item_precision" fill="var(--chart-2)" radius={4} isAnimationActive={false} />
          <Bar dataKey="redaction_f1" fill="var(--chart-4)" radius={4} isAnimationActive={false} />
        </BarChart>
      </ChartContainer>
    </div>
  );
}

function BenchmarkTable({ systems }: { systems: BenchmarkSystem[] }) {
  const cols: [string, (s: BenchmarkSystem) => string][] = [
    ["Recall", (s) => s.item_recall.toFixed(3)],
    ["Precision", (s) => s.item_precision.toFixed(3)],
    ["F1", (s) => s.item_f1.toFixed(3)],
    ["Wrong person", (s) => String(s.wrong_person_items)],
    ["Red. recall", (s) => s.redaction_recall.toFixed(3)],
    ["Red. precision", (s) => s.redaction_precision.toFixed(3)],
    ["Red. F1", (s) => s.redaction_f1.toFixed(3)],
    ["Leaks", (s) => String(s.leaks)],
    ["Over-redactions", (s) => String(s.over_redactions)],
    ["p50 s", (s) => s.latency_p50_s.toFixed(1)],
    ["$ / request", (s) => s.cost_per_request_usd.toFixed(4)],
  ];
  if (systems.some((s) => s.image_items_total != null)) {
    cols.push(["Image records", (s) => (s.image_items_total != null ? `${s.image_items_found ?? 0}/${s.image_items_total}` : "–")]);
  }
  return (
    <div className="overflow-x-auto rounded-xl border bg-card shadow-sm">
      <table className="w-full text-sm">
        <thead className="bg-surface text-left text-xs text-muted-foreground">
          <tr>
            <th className="px-3 py-2.5 font-medium">System</th>
            {cols.map(([h]) => <th key={h} className="px-3 py-2.5 text-right font-medium whitespace-nowrap">{h}</th>)}
          </tr>
        </thead>
        <tbody>
          {systems.map((s) => (
            <tr key={s.id} className={cn("border-t", s.id === "sherlock" && "bg-info-soft/60")}>
              <td className="px-3 py-2.5">
                <div className="font-medium">{s.label}</div>
                <div className="text-xs text-muted-foreground">{[s.provider, s.notes].filter(Boolean).join(" · ") || "–"}</div>
              </td>
              {cols.map(([h, f]) => <td key={h} className="px-3 py-2.5 text-right font-mono tabular">{f(s)}</td>)}
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  );
}

function Methodology({ data }: { data: BenchmarkResult }) {
  const d = data.dataset;
  return (
    <Accordion type="single" collapsible className="rounded-xl border bg-card px-5 shadow-sm">
      <AccordionItem value="m" className="border-none">
        <AccordionTrigger><span className="flex items-center gap-2"><FlaskConical className="size-4" /> Methodology</span></AccordionTrigger>
        <AccordionContent className="space-y-2 text-sm text-muted-foreground">
          <p>Dataset: {d.subjects} synthetic requesters, {d.items} records across 7 systems, {d.gold_items} gold items, {d.gold_third_party_spans} labelled third-party spans. 100% synthetic, generated with a fixed seed.</p>
          <ul className="list-disc space-y-1 pl-5">
            <li><b>Item recall / precision / F1</b>: micro-averaged over subjects; gold = labelled items, predicted = included findings.</li>
            <li><b>Different-person records</b>: included items that belong to a look-alike (same or similar name).</li>
            <li><b>Redaction recall / precision / F1</b>: on included gold items; a prediction matches a gold third-party span when it overlaps at least 50% of it.</li>
            <li><b>Leaks</b>: gold third-party spans in included gold items left unredacted.</li>
            <li><b>Over-redactions</b>: redactions that hit the requester&apos;s own data.</li>
            <li><b>Latency</b>: median wall time per request. <b>Cost</b>: mean model cost per request from the token ledger.</li>
            <li><b>Keyword + Presidio</b>: includes records containing the requester&apos;s full name or email; redacts with Microsoft Presidio. This is what a DPO does by hand today.</li>
          </ul>
        </AccordionContent>
      </AccordionItem>
    </Accordion>
  );
}
