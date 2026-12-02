"use client";

import { useState } from "react";
import Link from "next/link";
import { ArrowRight, Check } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Accordion, AccordionContent, AccordionItem, AccordionTrigger } from "@/components/ui/accordion";
import { PLANS, priceLabel } from "@/components/pricing/plans";
import { cn } from "@/lib/utils";

const FAQ = [
  { q: "Where is our data processed?", a: "Models run on Nebius Token Factory with zero data retention. The app shows the residency label reported by the backend; today that is \"Global (serverless)\". For production we offer a dedicated EU endpoint or self-hosting of the open-weight models." },
  { q: "Does anything go out without a human?", a: "No. A person verifies the requester's identity before Sherlock runs, and a person approves the package before it is sent. Approval is blocked while any quality check fails." },
  { q: "Can we cancel anytime?", a: "Yes. Monthly plans cancel at the end of the billing month. Annual plans run to the end of the paid year." },
  { q: "How does DPO Partner billing work?", a: "You pay per completed request across all client workspaces, on one monthly invoice. Responses can carry your firm's letterhead." },
];

export default function PricingPage() {
  const [annual, setAnnual] = useState(false);
  return (
    <div className="space-y-8">
      <div className="flex flex-wrap items-end justify-between gap-4">
        <div>
          <h2 className="text-2xl font-semibold tracking-tight">Pricing</h2>
          <p className="text-sm text-muted-foreground">For privacy teams at EU companies with 50-2,000 employees, and the DPO firms that serve them.</p>
        </div>
        <div role="group" aria-label="Billing period" className="inline-flex rounded-lg border bg-card p-0.5 text-sm">
          {[false, true].map((a) => (
            <button key={String(a)} onClick={() => setAnnual(a)} aria-pressed={annual === a}
              className={cn("rounded-md px-3 py-1.5 font-medium focus-visible:ring-2 focus-visible:ring-ring focus-visible:outline-none", annual === a ? "bg-primary text-primary-foreground" : "text-muted-foreground hover:text-foreground")}>
              {a ? "Annual · 2 months free" : "Monthly"}
            </button>
          ))}
        </div>
      </div>

      <div className="grid gap-4 md:grid-cols-3">
        {PLANS.map((p) => {
          const pl = priceLabel(p, annual);
          const cta = <>Get {p.name} <ArrowRight /></>;
          return (
            <div key={p.id} className={cn("flex flex-col rounded-xl border bg-card p-6 shadow-sm", p.popular && "border-primary ring-1 ring-primary")}>
              <div className="flex items-center justify-between">
                <h3 className="font-semibold">{p.name}</h3>
                {p.popular && <span className="rounded-md bg-primary px-2 py-0.5 text-xs font-medium text-primary-foreground">Most popular</span>}
              </div>
              <p className="mt-1 text-sm text-muted-foreground">{p.blurb}</p>
              <p className="mt-4"><span className="text-3xl font-semibold tabular">{pl.price}</span> <span className="text-sm text-muted-foreground">{pl.suffix}</span></p>
              <p className="text-xs text-muted-foreground">{pl.note}</p>
              <ul className="mt-5 flex-1 space-y-2 text-sm">
                {p.features.map((f) => <li key={f} className="flex gap-2"><Check className="mt-0.5 size-4 shrink-0 text-primary" />{f}</li>)}
              </ul>
              <Button asChild size="lg" className="mt-6 w-full" variant={p.popular ? "default" : "outline"}>
                {p.link
                  ? <a href={p.link} target="_blank" rel="noopener noreferrer">{cta}</a>
                  : <Link href={`/checkout/${p.id}${annual && p.unit === "month" ? "?billing=annual" : ""}`}>{cta}</Link>}
              </Button>
            </div>
          );
        })}
      </div>
      <p className="text-xs text-muted-foreground">Stripe test mode: no real payment is taken. Prices are a hypothesis we are validating with DPOs.</p>

      <section className="max-w-3xl">
        <h3 className="mb-2 text-base font-semibold">Frequently asked questions</h3>
        <Accordion type="single" collapsible className="rounded-xl border bg-card px-5 shadow-sm">
          {FAQ.map((f, i) => (
            <AccordionItem key={f.q} value={`q${i}`} className={i === FAQ.length - 1 ? "border-none" : undefined}>
              <AccordionTrigger>{f.q}</AccordionTrigger>
              <AccordionContent className="text-sm text-muted-foreground">{f.a}</AccordionContent>
            </AccordionItem>
          ))}
        </Accordion>
      </section>
    </div>
  );
}
