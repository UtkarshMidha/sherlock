export type ApiMode = "mock" | "live" | "replay";

const mode = process.env.NEXT_PUBLIC_API_MODE;

export const config = {
  apiMode: (mode === "live" || mode === "replay" ? mode : "mock") as ApiMode,
  apiBaseUrl: (process.env.NEXT_PUBLIC_API_BASE_URL || "http://localhost:8000").replace(/\/$/, ""),
  replaySpeed: Number(process.env.NEXT_PUBLIC_REPLAY_SPEED || "1") || 1,
  stripe: {
    starter: process.env.NEXT_PUBLIC_STRIPE_LINK_STARTER || "",
    business: process.env.NEXT_PUBLIC_STRIPE_LINK_BUSINESS || "",
    partner: process.env.NEXT_PUBLIC_STRIPE_LINK_PARTNER || "",
  },
};

/** Runtime override (?mode=replay) so stage can fall back to replay in one click without a redeploy. */
export function getApiMode(): ApiMode {
  if (typeof window !== "undefined") {
    try {
      const m = window.localStorage.getItem("auskunft.apiMode");
      if (m === "mock" || m === "live" || m === "replay") return m;
    } catch {}
  }
  return config.apiMode;
}

export function setApiModeOverride(m: ApiMode | null) {
  try {
    if (m) window.localStorage.setItem("auskunft.apiMode", m);
    else window.localStorage.removeItem("auskunft.apiMode");
  } catch {}
  window.location.reload();
}
