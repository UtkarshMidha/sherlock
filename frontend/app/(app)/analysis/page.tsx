"use client";

import { ScanEye, Search, ShieldCheck, Sparkles } from "lucide-react";
import { useBenchmark, useHealth } from "@/lib/hooks/queries";
import type { BenchmarkResult, BenchmarkSystem, VisionBenchmark } from "@/lib/types";
import { modelShortName } from "@/lib/format";
import { Skeleton } from "@/components/ui/skeleton";
import { Grow } from "@/components/motion/gsap";
import { isClosed, LegendDot, MethodBoxes, modelName, PageHeader, pct, Watermark } from "@/components/analysis/shared";
import { cn } from "@/lib/utils";

const MODEL_SYSTEMS = new Set(["sherlock", "nemotron_super", "open_large", "closed_haiku", "closed_openai", "closed_sonnet", "closed_model"]);
const barFor = (s: BenchmarkSystem) => (s.id === "sherlock" ? "bg-chart-1" : isClosed(s) ? "bg-chart-2" : "bg-chart-mid");

export default function AnalysisPage() {
  const { data, isLoading, isError } = useBenchmark();
  return (
    <div className="space-y-8">
      <PageHeader title="Analysis" subtitle="Which model does the work and what it costs. Same pipeline and same data; only the model changes." data={data} />
      {isLoading && <Skeleton className="h-96 w-full rounded-2xl" />}
      {isError && <p className="rounded-2xl border border-dashed p-12 text-center text-sm text-muted-foreground">No results yet. They appear here after the first measured run.</p>}
      {data && <Body data={data} />}
    </div>
  );
}

function Body({ data }: { data: BenchmarkResult }) {
  const ours = data.systems.find((s) => s.id === "sherlock");
  const models = data.systems.filter((s) => MODEL_SYSTEMS.has(s.id)).sort((a, b) => a.cost_per_request_usd - b.cost_per_request_usd);
  const closed = models.filter(isClosed);
  if (!ours) return null;

  return (
    <div className="relative space-y-6">
      {!data.measured && <Watermark />}
      {closed.length > 0 && <Insight ours={ours} closed={closed} />}
      <ModelTable models={models} ours={ours} />
      <div className="grid gap-6 lg:grid-cols-2">
        <Ladder data={data} />
        <Roster />
      </div>
      {data.vision && data.vision.models.length > 0 && <Vision v={data.vision} />}
      <MethodBoxes data={data} />
    </div>
  );
}

function Insight({ ours, closed }: { ours: BenchmarkSystem; closed: BenchmarkSystem[] }) {
  const best = closed.reduce((a, b) => (b.item_f1 > a.item_f1 ? b : a));
  const gap = Math.max(0, (best.item_f1 - ours.item_f1) * 100);
  const ratios = closed.map((s) => ({ s, x: s.cost_per_request_usd / ours.cost_per_request_usd })).sort((a, b) => a.x - b.x);
  const lo = ratios[0];
  const hi = ratios[ratios.length - 1];
  return (
    <section className="rounded-2xl border bg-linear-to-br from-info-soft via-card to-card p-5 shadow-sm sm:p-8">
      <p className="max-w-3xl font-display text-2xl leading-tight tracking-tight sm:text-[34px]">Closed-model accuracy at a fraction of the cost, on open weights.</p>
      <p className="mt-3 max-w-3xl text-sm text-muted-foreground sm:text-base">
        At finding the right records, Sherlock on {modelName(ours)} is within {gap.toFixed(1)} points of {modelName(best)}, at 1/{Math.round(lo.x)} to 1/{Math.round(hi.x)} of the cost of the closed models.
      </p>
      <div className="mt-6 grid gap-3 sm:grid-cols-3">
        <Stat big={`${gap.toFixed(1)} pts`} small={`accuracy gap to the best closed model`} />
        <Stat big={`${lo.x.toFixed(1)}× cheaper`} small={`than ${modelName(lo.s)}`} />
        <Stat big={`${Math.round(hi.x)}× cheaper`} small={`than ${modelName(hi.s)}`} />
      </div>
    </section>
  );
}

function Stat({ big, small }: { big: string; small: string }) {
  return (
    <div className="rounded-xl border bg-card/80 px-4 py-3">
      <p className="font-display text-2xl leading-none sm:text-3xl">{big}</p>
      <p className="mt-1.5 text-xs text-muted-foreground">{small}</p>
    </div>
  );
}

function ModelTable({ models, ours }: { models: BenchmarkSystem[]; ours: BenchmarkSystem }) {
  const maxCost = Math.max(...models.map((s) => s.cost_per_request_usd));
  const cols: [string, keyof BenchmarkSystem][] = [["Records found", "item_recall"], ["Right person", "item_precision"], ["Others protected", "redaction_f1"]];
  return (
    <section className="overflow-hidden rounded-2xl border bg-card shadow-sm">
      <div className="flex flex-wrap items-center justify-between gap-3 border-b px-4 py-4 sm:px-6">
        <div>
          <h2 className="text-base font-semibold">Every model on the same pipeline</h2>
          <p className="text-sm text-muted-foreground">Sorted by cost per request.</p>
        </div>
        <div className="flex flex-wrap gap-3">
          <LegendDot className="bg-chart-1">Sherlock today</LegendDot>
          <LegendDot className="bg-chart-mid">Open weights</LegendDot>
          <LegendDot className="bg-chart-2">Closed</LegendDot>
        </div>
      </div>
      <Grow className="overflow-x-auto">
        {/* phones: the table scrolls sideways inside its card instead of squeezing */}
        <table className="w-full min-w-[760px] text-sm">
          <thead className="text-left text-xs text-muted-foreground">
            <tr>
              <th className="px-6 py-2.5 font-medium">Model</th>
              {cols.map(([h]) => <th key={h} className="px-3 py-2.5 text-right font-medium">{h}</th>)}
              <th className="px-3 py-2.5 text-right font-medium">Images read</th>
              <th className="w-[30%] px-6 py-2.5 font-medium">Cost per request</th>
            </tr>
          </thead>
          <tbody>
            {models.map((s) => {
              const me = s.id === "sherlock";
              return (
                <tr key={s.id} className={cn("border-t", me && "bg-info-soft/60")}>
                  <td className="px-6 py-3">
                    <div className="flex items-center gap-2">
                      <span className={cn("size-2.5 shrink-0 rounded-full", barFor(s))} />
                      <span className={cn("font-medium", me && "text-subject-foreground")}>{modelName(s)}</span>
                      {me && <span className="rounded-full bg-primary px-2 py-px text-[10px] font-semibold text-primary-foreground">In use</span>}
                    </div>
                    <p className="ml-[18px] text-xs text-muted-foreground">{isClosed(s) ? "Closed model" : "Open weights"}</p>
                  </td>
                  {cols.map(([h, k]) => {
                    const v = s[k] as number;
                    return <td key={h} className={cn("px-3 py-3 text-right tabular", v >= 0.995 ? "font-semibold" : v < 0.9 ? "text-muted-foreground" : "")}>{pct(v)}</td>;
                  })}
                  <td className="px-3 py-3 text-right tabular text-muted-foreground">{s.image_items_total ? `${s.image_items_found ?? 0} of ${s.image_items_total}` : "–"}</td>
                  <td className="px-6 py-3">
                    <div className="flex items-center gap-3" title={`$${s.cost_per_request_usd.toFixed(4)} per request`}>
                      <div className="h-2.5 flex-1 overflow-hidden rounded-full bg-muted">
                        <div data-grow className={cn("h-full rounded-full", barFor(s))} style={{ width: `${Math.max(1.5, (s.cost_per_request_usd / maxCost) * 100)}%` }} />
                      </div>
                      <span className="w-24 text-right tabular">
                        ${s.cost_per_request_usd.toFixed(s.cost_per_request_usd < 0.01 ? 4 : 3)}
                        {!me && <span className="block text-[11px] text-muted-foreground">{(s.cost_per_request_usd / ours.cost_per_request_usd).toFixed(1)}× Sherlock</span>}
                      </span>
                    </div>
                  </td>
                </tr>
              );
            })}
          </tbody>
        </table>
      </Grow>
    </section>
  );
}

/** How much each part of Sherlock adds to "records found". */
function Ladder({ data }: { data: BenchmarkResult }) {
  const steps = (
    [
      ["keyword_presidio", "By hand", "Keyword search and a redaction tool"],
      ["sherlock_no_agent", "Sherlock pipeline", "Known identifiers and conversation threads"],
      ["sherlock", "+ search agent", "The agent searches by meaning and follows leads"],
    ] as const
  ).flatMap(([id, name, does]) => {
    const s = data.systems.find((x) => x.id === id);
    return s ? [{ id, name, does, v: s.item_recall }] : [];
  });
  if (steps.length < 2) return null;
  return (
    <section className="rounded-2xl border bg-card p-4 shadow-sm sm:p-6">
      <h2 className="text-base font-semibold">What each part adds</h2>
      <p className="text-sm text-muted-foreground">Share of the requester&apos;s records found.</p>
      <Grow axis="y" className="mt-6 grid grid-cols-3 gap-4">
        {steps.map((st, i) => (
          <div key={st.id} className="text-center">
            <p data-fade className="font-display text-xl leading-none tabular sm:text-3xl">{pct(st.v)}</p>
            <p data-fade className="mt-1 h-4 text-xs font-semibold text-success">{i > 0 && `+${((st.v - steps[i - 1].v) * 100).toFixed(1)} pts`}</p>
            <div className="mt-2 flex h-44 items-end border-b">
              <div data-grow className={cn("w-full rounded-t-lg", st.id === "sherlock" ? "bg-chart-1" : st.id === "keyword_presidio" ? "bg-chart-2" : "bg-chart-mid")} style={{ height: `${st.v * 100}%` }} />
            </div>
          </div>
        ))}
      </Grow>
      <div className="mt-3 grid grid-cols-3 gap-4 text-center">
        {steps.map((st) => (
          <div key={st.id}>
            <p className="text-sm font-medium">{st.name}</p>
            <p className="text-xs text-muted-foreground">{st.does}</p>
          </div>
        ))}
      </div>
    </section>
  );
}

const VISION_FALLBACK = "nvidia/Nemotron-3.5-Super-VL";

function Roster() {
  const { data: h } = useHealth();
  if (!h) return <Skeleton className="h-64 w-full rounded-2xl" />;
  const agents = [
    { role: "Search agent", does: "Plans the searches and decides what belongs to the requester", model: h.models.agent, icon: Sparkles },
    { role: "Image reader", does: "Reads photos and scanned letters", model: h.models.vision ?? VISION_FALLBACK, icon: ScanEye },
    { role: "Semantic search", does: "Finds records by meaning, not only by keywords", model: h.models.embed, icon: Search },
    ...(h.models.judge ? [{ role: "Independent reviewer", does: "Checks every draft before a person sees it", model: h.models.judge, icon: ShieldCheck }] : []),
  ];
  return (
    <section className="rounded-2xl border bg-card p-4 shadow-sm sm:p-6">
      <h2 className="text-base font-semibold">Models in Sherlock</h2>
      <p className="text-sm text-muted-foreground">All open weights, served by {h.provider}.</p>
      <ul className="mt-4 grid gap-3 sm:grid-cols-2">
        {agents.map((a) => (
          <li key={a.role} className="rounded-xl border bg-surface p-4">
            <span className="flex size-8 items-center justify-center rounded-lg bg-info-soft text-primary"><a.icon className="size-4" /></span>
            <p className="mt-3 text-sm font-semibold">{modelShortName(a.model)}</p>
            <p className="text-xs font-medium text-muted-foreground">{a.role}</p>
            <p className="mt-1 text-xs leading-relaxed text-muted-foreground">{a.does}</p>
          </li>
        ))}
      </ul>
    </section>
  );
}

function Vision({ v }: { v: VisionBenchmark }) {
  const ours = v.models.find((m) => m.model === VISION_FALLBACK);
  const rows = [...v.models].sort((a, b) => (a.model === VISION_FALLBACK ? -1 : b.model === VISION_FALLBACK ? 1 : b.names_fully_hidden - a.names_fully_hidden));
  return (
    <section className="rounded-2xl border bg-card p-4 shadow-sm sm:p-6">
      <div className="flex flex-wrap items-end justify-between gap-3">
        <div>
          <h2 className="text-base font-semibold">Reading images</h2>
          <p className="text-sm text-muted-foreground">Photos and scans: read the text, then find every other person&apos;s name to black out. {v.images} test images, each read {v.repeats} times.</p>
        </div>
        <ScanEye className="size-5 text-primary" />
      </div>
      <Grow className="mt-5 grid gap-3 md:grid-cols-2 xl:grid-cols-4">
        {rows.map((m) => {
          const me = m.model === VISION_FALLBACK;
          const share = m.names_total ? m.names_fully_hidden / m.names_total : 0;
          return (
            <div key={m.model} className={cn("rounded-xl border p-4", me ? "border-primary/40 bg-info-soft/60" : "bg-surface")}>
              <div className="flex items-center justify-between gap-2">
                <p className="text-sm font-semibold">{m.label}</p>
                {me && <span className="rounded-full bg-primary px-2 py-px text-[10px] font-semibold text-primary-foreground">In use</span>}
              </div>
              <p className="mt-3 font-display text-3xl leading-none tabular">{m.names_fully_hidden}<span className="text-lg text-muted-foreground"> of {m.names_total}</span></p>
              <p className="mt-1 text-xs text-muted-foreground">names fully blacked out</p>
              <div className="mt-2 h-2 overflow-hidden rounded-full bg-muted">
                <div data-grow className={cn("h-full rounded-full", me ? "bg-chart-1" : m.model.startsWith("claude") || m.model.startsWith("gpt") ? "bg-chart-2" : "bg-chart-mid")} style={{ width: `${Math.max(2, share * 100)}%` }} />
              </div>
              <dl className="mt-3 grid grid-cols-2 gap-2 text-xs">
                <div><dt className="text-muted-foreground">Text read right</dt><dd className="font-medium tabular">{pct(m.transcription_accuracy)}</dd></div>
                <div><dt className="text-muted-foreground">Per image</dt><dd className="font-medium tabular">${m.cost_usd_per_image.toFixed(4)}</dd></div>
              </dl>
              {ours && !me && m.cost_usd_per_image > 0 && (
                <p className="mt-2 text-[11px] text-muted-foreground">{(m.cost_usd_per_image / ours.cost_usd_per_image).toFixed(1)}× the cost of {ours.label}</p>
              )}
            </div>
          );
        })}
      </Grow>
    </section>
  );
}
