# Track B progress
Last updated: after rename to Sherlock

## Tasks
- [x] B0 Scaffold & foundations (09:50) - how to run: `cd frontend && npm install && npm run dev` (http://localhost:3000). Mode via `NEXT_PUBLIC_API_MODE` in `frontend/.env.local` (copy `.env.example`).
- [x] B1 Inbox (09:55) - simulate button, deadline pills, row navigation, 5 s refetch in live mode
- [x] B2 Case page + Overview (tabs deep-linkable via ?tab=, identity dialog)
- [x] B3 Run tab: timeline, tool-call chips, confusables, classify ticker, live counters, model card, completion banner (leak status read from package QA)
- [x] B4 Findings filters + table + ItemDrawer (RedactedText, span toggle, confirm, include/exclude)
- [x] B5 Package preview (DE/EN), QA checklist, approve dialog (override for warnings), /print/[id]?auto=1, JSON download
- [x] B6 Benchmark: KPI tiles, grouped bar chart, table, methodology, Measured badge / ILLUSTRATIVE watermark
- [x] B7 Pricing (Stripe links from NEXT_PUBLIC_STRIPE_LINK_*; buttons disabled until set)
- [x] B8 n8n: integrations/n8n/dsar-intake.json, on-approval.json, README (curl test)
- [ ] B9 Live integration (CP1/CP2)
- [~] B10 Vercel project `sherlock`: https://sherlock-gdpr.vercel.app (env `NEXT_PUBLIC_API_MODE=replay` stored on the project; real golden run from Track A). Old project `auskunft` (auskunft.vercel.app) is superseded: the human can delete it in the dashboard. Switch to live: `npx vercel env rm NEXT_PUBLIC_API_MODE production`, add `NEXT_PUBLIC_API_MODE=live` + `NEXT_PUBLIC_API_BASE_URL=<backend>`, then `npx vercel deploy --prod --yes`.
- [x] B11 Audit tab (actor filter) + Settings (policy, threshold, data-source switch live/replay/mock)
- [ ] B12 Polish
- [~] Extra: docs/submission.md drafted (numbers TODO); slides after CP2; Vercel deploy BLOCKED on login

## Decisions (assumptions, deviations from the PRD)
- **Rename Auskunft -> Sherlock (approved contract change)**: brand renamed in all Track B paths (UI, metadata, n8n workflow names and webhook paths `sherlock-approved` / `sherlock-dsar-intake`, docs). Contract strings: BenchmarkSystemId `sherlock` / `sherlock_no_agent`; localStorage key `sherlock.apiMode`; JSON download `sherlock_<case>.json`. German legal text (Auskunftsersuchen, "Recht auf Auskunft", "Ihre Auskunft nach Art. 15") is kept verbatim, so span offsets are unchanged. The GitHub repo URL `NishankKS-Auskunft` is kept (renaming the repo is the owner's call). No `AUSKUNFT_*` env vars existed on the frontend.
- `create-next-app@latest` installed **Next.js 16.4** (PRD says 15). Kept it; disabled `cacheComponents`/`partialPrefetching` (the whole UI is client-rendered against an external API).
- shadcn style `radix-nova` (Tailwind v4). Theme tokens (zinc + indigo-600 accent, semantic success/warning/danger, redaction pill, requester highlight) all live in `app/globals.css`. Light only.
- Toasts use `sonner` directly (shadcn's wrapper depends on next-themes).
- Mock and replay share one in-memory engine (`lib/mock/engine.ts`). Replay loads `/golden/golden_run.json` and falls back to the fixture if it is missing.
- Runtime mode override: `localStorage["sherlock.apiMode"]` (set by the "Switch to replay" button in the backend-unreachable banner), so stage can fall back to replay without a redeploy.
- Repo root `.gitignore` ignores `.env.*`, so `frontend/.env.example` is force-added (`git add -f`). `frontend/.gitignore` has `!.env.example`.
- Model + region label shown in the sidebar footer, read from `GET /api/health` (never hard-coded).
- Fixture self-check: `npx tsx scripts/check-fixture.ts` (span offsets, BMP, reserved domains, H7 offsets = PRD §10.5).
- Engine self-check: `npx tsx scripts/check-engine.ts` runs J1-J5 (simulate, verify, run, from_seq resume, span toggle, approve) against the mock engine.
- Visual QA: headless Chrome is blocked by the local shell allowlist, so UI was verified by lint, typecheck, build and engine tests only; a human click-through is still needed.

## Contract additions (additive only; field/endpoint + reason)


## Notes for the other track
- Frontend expects SSE events via default `message` events and dedupes by `seq`; on reconnect it reopens `?from_seq=<last seen>`.
- In live mode the browser calls `NEXT_PUBLIC_API_BASE_URL` directly, so CORS must allow the Vercel origin too (add it to `CORS_ORIGINS` when we deploy).

## Requests to the other track
- Benchmark bar chart: bar animation disabled (headless screenshots caught frame 0). Please re-check in your e2e.
- Please add `https://sherlock-gdpr.vercel.app` to `CORS_ORIGINS` on the hosted backend.
- For the stage demo the backend must be publicly reachable (not localhost). Please post the public backend URL here.

## Blockers

- Live mode waits on Track A A4 (API + stub run), not yet pushed at 10:45.

