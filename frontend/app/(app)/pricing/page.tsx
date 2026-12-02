"use client";

import { Check, ExternalLink } from "lucide-react";
import { config } from "@/lib/config";
import { Button } from "@/components/ui/button";
import { cn } from "@/lib/utils";

const PLANS = [
  { id: "starter", name: "Starter", price: "€149", unit: "/ month", link: config.stripe.starter, features: ["Up to 10 requests / month", "1 seat", "Leak check + human approval", "PDF and JSON export"] },
  { id: "business", name: "Business", price: "€499", unit: "/ month", link: config.stripe.business, featured: true, features: ["Up to 50 requests / month", "5 seats", "Audit export", "API + n8n integration"] },
  { id: "partner", name: "DPO Partner", price: "€12", unit: "/ request", link: config.stripe.partner, features: ["For external DPO firms", "White-label responses", "Unlimited client workspaces", "Pay per request"] },
];

export default function PricingPage() {
  return (
    <div className="space-y-6">
      <div>
        <h2 className="text-2xl font-semibold tracking-tight">Pricing</h2>
        <p className="text-sm text-muted-foreground">For privacy teams at EU companies with 50-2,000 employees, and the DPO firms that serve them.</p>
      </div>
      <div className="grid gap-4 md:grid-cols-3">
        {PLANS.map((p) => (
          <div key={p.id} className={cn("flex flex-col rounded-xl border p-6 shadow-sm", p.featured && "border-primary ring-1 ring-primary")}>
            <div className="flex items-center justify-between">
              <h3 className="font-semibold">{p.name}</h3>
              {p.featured && <span className="rounded-md bg-info-soft px-1.5 py-0.5 text-xs font-medium text-primary">Most popular</span>}
            </div>
            <p className="mt-3"><span className="text-3xl font-semibold tabular">{p.price}</span> <span className="text-sm text-muted-foreground">{p.unit}</span></p>
            <ul className="mt-5 flex-1 space-y-2 text-sm">
              {p.features.map((f) => <li key={f} className="flex gap-2"><Check className="mt-0.5 size-4 shrink-0 text-primary" />{f}</li>)}
            </ul>
            <Button asChild={!!p.link} className="mt-6 w-full" variant={p.featured ? "default" : "outline"} disabled={!p.link}>
              {p.link ? <a href={p.link} target="_blank" rel="noopener noreferrer">Start with {p.name} <ExternalLink /></a> : <span>Link not configured</span>}
            </Button>
          </div>
        ))}
      </div>
      <p className="text-xs text-muted-foreground">
        Stripe test mode: no real payment is taken. Prices are a hypothesis we are validating with DPOs, not a final offer.
      </p>
    </div>
  );
}
