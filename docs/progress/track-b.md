# Track B progress
Last updated: 09:55

## Tasks
- [x] B0 Scaffold & foundations (09:50) - how to run: `cd frontend && npm install && npm run dev` (http://localhost:3000). Mode via `NEXT_PUBLIC_API_MODE` in `frontend/.env.local` (copy `.env.example`).
- [x] B1 Inbox (09:55) - simulate button, deadline pills, row navigation, 5 s refetch in live mode
- [ ] B2 Case page + Overview
- [ ] B3 Run tab (live trace)
- [ ] B4 Findings + ItemDrawer
- [ ] B5 Package, QA, approve, print, JSON
- [ ] B6 Benchmark page
- [ ] B7 Pricing + Stripe
- [ ] B8 n8n workflows
- [ ] B9 Live integration (CP1/CP2)
- [ ] B10 Replay mode + Vercel
- [ ] B11 Audit tab / Settings
- [ ] B12 Polish
- [ ] Extra: docs/submission.md, pitch slides, Vercel live deploy

## Decisions (assumptions, deviations from the PRD)
- `create-next-app@latest` installed **Next.js 16.4** (PRD says 15). Kept it; disabled `cacheComponents`/`partialPrefetching` (the whole UI is client-rendered against an external API).
- shadcn style `radix-nova` (Tailwind v4). Theme tokens (zinc + indigo-600 accent, semantic success/warning/danger, redaction pill, requester highlight) all live in `app/globals.css`. Light only.
- Toasts use `sonner` directly (shadcn's wrapper depends on next-themes).
- Mock and replay share one in-memory engine (`lib/mock/engine.ts`). Replay loads `/golden/golden_run.json` and falls back to the fixture if it is missing.
- Runtime mode override: `localStorage["auskunft.apiMode"]` (set by the "Switch to replay" button in the backend-unreachable banner), so stage can fall back to replay without a redeploy.
- Repo root `.gitignore` ignores `.env.*`, so `frontend/.env.example` is force-added (`git add -f`). `frontend/.gitignore` has `!.env.example`.
- Model + region label shown in the sidebar footer, read from `GET /api/health` (never hard-coded).
- Fixture self-check: `npx tsx scripts/check-fixture.ts` (span offsets, BMP, reserved domains, H7 offsets = PRD §10.5).

## Contract additions (additive only; field/endpoint + reason)
- none

## Notes for the other track
- Frontend expects SSE events via default `message` events and dedupes by `seq`; on reconnect it reopens `?from_seq=<last seen>`.
- In live mode the browser calls `NEXT_PUBLIC_API_BASE_URL` directly, so CORS must allow the Vercel origin too (add it to `CORS_ORIGINS` when we deploy).

## Requests to the other track
- Please add the Vercel URL to `CORS_ORIGINS` once deployed (will post it here).
- For the stage demo the backend must be publicly reachable (not localhost). Please post the public backend URL here.

## Blockers
- none
