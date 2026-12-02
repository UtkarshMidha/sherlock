import { config } from "@/lib/config";

export interface Plan {
  id: "starter" | "business" | "partner";
  name: string;
  monthly: number; // EUR
  unit: "month" | "request";
  link: string; // Stripe Payment Link from NEXT_PUBLIC_STRIPE_LINK_<PLAN>; empty -> in-app /checkout/[plan]
  popular?: boolean;
  blurb: string;
  features: string[];
}

export const PLANS: Plan[] = [
  { id: "starter", name: "Starter", monthly: 149, unit: "month", link: config.stripe.starter, blurb: "For a single privacy lead.", features: ["Up to 10 requests / month", "1 seat", "Leak check + human approval", "PDF and JSON export"] },
  { id: "business", name: "Business", monthly: 499, unit: "month", link: config.stripe.business, popular: true, blurb: "For in-house privacy teams.", features: ["Up to 50 requests / month", "5 seats", "Audit log export", "API + n8n integration"] },
  { id: "partner", name: "DPO Partner", monthly: 12, unit: "request", link: config.stripe.partner, blurb: "For external DPO firms.", features: ["Pay per request", "White-label responses", "Unlimited client workspaces", "Consolidated monthly invoice"] },
];

/** Annual billing = 2 months free (display only). */
export function priceLabel(p: Plan, annual: boolean) {
  if (p.unit === "request") return { price: `€${p.monthly}`, suffix: "/ request", note: "Billed monthly by usage" };
  if (!annual) return { price: `€${p.monthly}`, suffix: "/ month", note: "Billed monthly" };
  return { price: `€${Math.round((p.monthly * 10) / 12)}`, suffix: "/ month", note: `€${(p.monthly * 10).toLocaleString("en-US")} billed yearly · 2 months free` };
}
