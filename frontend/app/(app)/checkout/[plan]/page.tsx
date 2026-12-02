"use client";

import { Suspense } from "react";
import Link from "next/link";
import { useParams, useSearchParams } from "next/navigation";
import { ArrowLeft, Check, Lock } from "lucide-react";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { PLANS, priceLabel } from "@/components/pricing/plans";

export default function CheckoutPage() {
  return (
    <Suspense fallback={null}>
      <Checkout />
    </Suspense>
  );
}

function Checkout() {
  const { plan } = useParams<{ plan: string }>();
  const annual = useSearchParams().get("billing") === "annual";
  const p = PLANS.find((x) => x.id === plan);
  if (!p) return <p className="text-sm text-muted-foreground">Unknown plan. <Link href="/pricing" className="text-primary underline">Back to pricing</Link></p>;
  const pl = priceLabel(p, annual);

  const pay = () => {
    if (p.link) window.open(p.link, "_blank", "noopener,noreferrer");
    else toast.info("Stripe test mode: the payment link for this plan is coming soon.");
  };

  return (
    <div className="mx-auto max-w-lg space-y-6">
      <Link href="/pricing" className="inline-flex items-center gap-1 text-sm text-muted-foreground hover:text-foreground"><ArrowLeft className="size-4" /> Pricing</Link>
      <div className="rounded-xl border bg-card p-8 shadow-sm">
        <p className="text-sm text-muted-foreground">Checkout</p>
        <h2 className="mt-1 text-2xl font-semibold tracking-tight">Sherlock {p.name}</h2>
        <p className="mt-4"><span className="text-3xl font-semibold tabular">{pl.price}</span> <span className="text-sm text-muted-foreground">{pl.suffix}</span></p>
        <p className="text-xs text-muted-foreground">{pl.note}</p>
        <ul className="mt-6 space-y-2 text-sm">
          {p.features.map((f) => <li key={f} className="flex gap-2"><Check className="mt-0.5 size-4 shrink-0 text-primary" />{f}</li>)}
        </ul>
        <Button size="lg" className="mt-8 w-full" onClick={pay}><Lock /> Continue to secure payment (Stripe)</Button>
        {!p.link && <p className="mt-3 text-center text-xs text-muted-foreground">Stripe test mode: payment link coming soon</p>}
      </div>
    </div>
  );
}
