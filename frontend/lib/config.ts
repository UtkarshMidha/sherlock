export type ApiMode = "mock" | "live" | "replay";

const mode = process.env.NEXT_PUBLIC_API_MODE;

/** Cost kill switch: the hosted backend is off, so "live" means replay unless NEXT_PUBLIC_LIVE_ENABLED=1. */
const liveEnabled = process.env.NEXT_PUBLIC_LIVE_ENABLED === "1";
const allowed = (m: ApiMode): ApiMode => (m === "live" && !liveEnabled ? "replay" : m);

export const config = {
  liveEnabled,
  apiMode: allowed(mode === "live" || mode === "replay" ? mode : "mock"),
  apiBaseUrl: (process.env.NEXT_PUBLIC_API_BASE_URL || "http://localhost:8000").replace(/\/$/, ""),
  replaySpeed: Number(process.env.NEXT_PUBLIC_REPLAY_SPEED || "1") || 1,
  stripe: {
    starter: process.env.NEXT_PUBLIC_STRIPE_LINK_STARTER || "",
    business: process.env.NEXT_PUBLIC_STRIPE_LINK_BUSINESS || "",
    partner: process.env.NEXT_PUBLIC_STRIPE_LINK_PARTNER || "",
  },
};

/** The demo workspace: a fictional customer company and its signed-in DPO. */
export const WORKSPACE = {
  company: "Kesselberg Home",
  legalName: "Kesselberg Home GmbH",
  address: "Beispielallee 1, 22765 Hamburg",
  privacyEmail: "datenschutz@kesselberg-home.example",
  plan: "Starter",
  planLimit: 10, // requests per month on Starter (components/pricing/plans.ts)
  user: { name: "Julia Brandt", first: "Julia", role: "Data Protection Officer" },
};

/** Runtime override (?mode=replay) so stage can fall back to replay in one click without a redeploy. */
export function getApiMode(): ApiMode {
  if (typeof window !== "undefined") {
    try {
      const m = window.localStorage.getItem("sherlock.apiMode");
      if (m === "mock" || m === "live" || m === "replay") return allowed(m);
    } catch {}
  }
  return config.apiMode;
}

export function setApiModeOverride(m: ApiMode | null) {
  try {
    if (m) window.localStorage.setItem("sherlock.apiMode", m);
    else window.localStorage.removeItem("sherlock.apiMode");
  } catch {}
  window.location.reload();
}
