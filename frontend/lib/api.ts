import type { GoldenRun, RunEvent } from "@/lib/types";
import { ApiRequestError, type Api } from "@/lib/api-types";
import { config, getApiMode } from "@/lib/config";

export { ApiRequestError } from "@/lib/api-types";

const base = () => config.apiBaseUrl;

async function req<T>(path: string, init?: RequestInit): Promise<T> {
  let res: Response;
  try {
    res = await fetch(`${base()}${path}`, {
      ...init,
      headers: init?.body ? { "Content-Type": "application/json", ...init?.headers } : init?.headers,
    });
  } catch {
    throw new ApiRequestError(0, "network_error", "Backend unreachable");
  }
  if (!res.ok) {
    let code = "http_error";
    let message = `${res.status} ${res.statusText}`;
    try {
      const body = await res.json();
      code = body?.error?.code ?? code;
      message = body?.error?.message ?? message;
    } catch {}
    throw new ApiRequestError(res.status, code, message);
  }
  return res.json() as Promise<T>;
}

const json = (body: unknown, method = "POST"): RequestInit => ({ method, body: JSON.stringify(body) });
const enc = encodeURIComponent;

const live: Api = {
  health: () => req("/api/health"),
  listCases: () => req("/api/cases"),
  createCase: (b) => req("/api/cases", json(b)),
  getCase: (id) => req(`/api/cases/${enc(id)}`),
  verify: (id, b) => req(`/api/cases/${enc(id)}/verify`, json(b)),
  startRun: (id) => req(`/api/cases/${enc(id)}/runs`, { method: "POST" }),
  getRun: (id) => req(`/api/runs/${enc(id)}`),
  streamRun(runId, fromSeq, h) {
    let last = fromSeq;
    let closed = false;
    let es: EventSource | null = null;
    const open = () => {
      es = new EventSource(`${base()}/api/runs/${enc(runId)}/events?from_seq=${last}`);
      es.onmessage = (m) => {
        let ev: RunEvent;
        try { ev = JSON.parse(m.data); } catch { return; }
        if (ev.seq <= last) return; // dedupe across reconnects
        last = ev.seq;
        h.onEvent(ev);
        if (ev.type === "run_completed" || ev.type === "run_failed") { closed = true; es?.close(); }
      };
      es.onerror = () => {
        if (closed) return;
        es?.close();
        // reconnect from the last seen seq (FR-14)
        setTimeout(() => { if (!closed) open(); }, 1500);
        h.onError?.("Stream interrupted, reconnecting");
      };
    };
    open();
    return () => { closed = true; es?.close(); };
  },
  exportRun: (id) => req(`/api/runs/${enc(id)}/export`),
  listFindings: (id) => req(`/api/cases/${enc(id)}/findings`),
  getItem: (id, item) => req(`/api/cases/${enc(id)}/items/${enc(item)}`),
  patchFinding: (id, item, b) => req(`/api/cases/${enc(id)}/findings/${enc(item)}`, json(b, "PATCH")),
  patchSpan: (id, span, b) => req(`/api/cases/${enc(id)}/spans/${enc(span)}`, json(b, "PATCH")),
  getPackage: (id) => req(`/api/cases/${enc(id)}/package`),
  approve: (id, b) => req(`/api/cases/${enc(id)}/approve`, json(b)),
  async downloadPackageJson(id) {
    window.open(`${base()}/api/cases/${enc(id)}/export.json`, "_blank");
  },
  listAudit: (id) => req(`/api/cases/${enc(id)}/audit`),
  benchmark: () => req("/api/benchmark"),
  simulateEmail: (subject_id) => req("/api/demo/simulate-email", json(subject_id ? { subject_id } : {})),
  simulateLetter: () => req("/api/demo/simulate-letter", { method: "POST" }),
  reset: () => req("/api/demo/reset", { method: "POST" }),
  getSettings: () => req("/api/settings"),
  putSettings: (s) => req("/api/settings", json(s, "PUT")),
};

let enginePromise: Promise<Api> | null = null;

async function loadEngine(): Promise<Api> {
  const [{ MockEngine }, { fixture }] = await Promise.all([import("@/lib/mock/engine"), import("@/lib/mock/fixture")]);
  let golden: GoldenRun = fixture;
  if (getApiMode() === "replay") {
    try {
      const [run, bench] = await Promise.all(["golden_run", "benchmark"].map((f) => fetch(`/golden/${f}.json`, { cache: "no-store" })));
      if (run.ok) golden = await run.json();
      // the latest measured benchmark (all systems + vision), newer than the one inside the recorded run
      if (bench.ok) golden = { ...golden, benchmark: await bench.json() };
    } catch {}
  }
  return new MockEngine(golden, config.replaySpeed);
}

/** Resolve the API for the current mode (mock and replay share one in-memory engine per tab). */
export function getApi(): Promise<Api> {
  if (getApiMode() === "live") return Promise.resolve(live);
  enginePromise ??= loadEngine();
  return enginePromise;
}

/** Proxy so call sites can write `api.getCase(id)` without awaiting getApi() themselves. */
type Promisified = { [K in keyof Api]: Api[K] extends (...a: infer A) => infer R ? (...a: A) => R extends Promise<unknown> ? R : Promise<R> : never };

export const api = new Proxy({} as Promisified, {
  get: (_t, key: keyof Api) => (...args: unknown[]) =>
    getApi().then((a) => (a[key] as (...x: unknown[]) => unknown)(...args)),
});

/** Image URLs from the API are relative to the backend in live mode; mock/replay assets live on this site. */
export function assetUrl(u: string | null | undefined): string | undefined {
  if (!u) return undefined;
  if (/^https?:\/\//.test(u)) return u;
  return getApiMode() === "live" ? `${config.apiBaseUrl}${u}` : u;
}
