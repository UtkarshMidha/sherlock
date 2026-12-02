# Track B progress
Last updated: 14:15 (Berlin) - UI revamp deployed to https://sherlock-gdpr.vercel.app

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
- [x] B9 Live integration (13:15) - production runs `NEXT_PUBLIC_API_MODE=live` against `https://sherlock-ynnh.onrender.com`. API-level e2e from the Vercel origin passed: simulate -> verify -> run (14 included, 76 redactions, $0.0054) -> package (QA passed, leak_check pass; review_resolved and judge warn) -> approve (override) -> audit -> export.json 200 -> benchmark (measured, `sherlock` ids). Inbox reset to the 3 seed cases afterwards.
- [x] B10 Vercel project `sherlock`: **https://sherlock-gdpr.vercel.app** (env on the project: `NEXT_PUBLIC_API_MODE=live`, `NEXT_PUBLIC_API_BASE_URL=https://sherlock-ynnh.onrender.com`). Replay fallback: Settings -> Data source -> Replay (real golden run run_357ddafc in `public/golden/`). Old project `auskunft` is superseded: the human can delete it in the dashboard.
- [x] B11 Audit tab (actor filter) + Settings (policy, threshold, data-source switch live/replay/mock)
- [x] B12 Polish (13:40) - Track A bug report fixed (package retry, benchmark bars, 3-decimal metrics). UI polish: original Sherlock mascot (`components/brand/SherlockMark.tsx`, favicon `app/icon.svg`, sidebar logo, inbox hero + empty state, scanning on the Run tab with reduced-motion support), deeper indigo-violet accent, warm background, 16 px card radius, soft card shadow token, avatars, deadline chips green >14 / amber 7-14 / red <7, pulsing active step, benchmark takeaway line. Pricing buttons always active: Stripe link if `NEXT_PUBLIC_STRIPE_LINK_<PLAN>` is set, else `/checkout/[plan]`; monthly/annual toggle (2 months free), FAQ. UI audit: all cards now on the `--card` surface; inbox "due" filter matches the red chip (< 7 days). Deployed: https://sherlock-gdpr.vercel.app
- [x] Image records UI (13:55): drawer image with Original / As sent toggle ("Read by Nemotron 3.5 Super VL"), image icon in findings, `read_image` / `read_letter` chips (ScanEye) under their own step, "Simulate letter by post" button, scanned letter on Overview, benchmark "Image records" column when present. Mock: `public/mock/*.svg` + fixture item `email_E0108`.
- [x] Expansion round (user asked for full, not minimal): pitch deck https://claude.ai/artifact/1Hka4LWRoZvENiZshc4yuK (12 slides, speaker notes, bracketed placeholders to fill); richer image records (`components/findings/ImageViewer.tsx`: As sent / Original / Side by side, zoom lightbox, blacked-out count; scan fields on Overview; Images filter); UX from research (workflow-first, evidence before approval, risk-prioritised traces): case progress stepper, evidence summary in the approve dialog with a named decision owner, review attention bar on Findings, review count in the run banner, audit summary strip, inbox actions wrap at 1280 px.
- [x] UI revamp from the human's review (14:15, commit b0aec7c, deployed): sidebar with Instrument Serif wordmark + tagline "Every trace, every case.", nav Requests / Benchmark / Analysis, demo panel (new email request, letter-by-post dialog with attachment, two-step reset), company card (logo, Starter plan usage, Upgrade -> /pricing, Settings); top bar removed; inbox greeting for the DPO + filter tabs with counts + search; case header (name/email left, details right, large Verify identity) + floating next-step dock; run tool calls as sentences + agents dropdown; friendly record names; package EN default, bold markdown, plain-language headings, letterhead logo, plain QA with judge notes, scrollable approve dialog; terminal audit view; new Analysis page (8 systems + vision); Settings with hover help. "No package yet" root cause fixed client-side (see Requests). Animations: framer-motion + GSAP (SplitText greeting, count-ups, bar growth), reduced motion respected.
- [x] docs/submission.md updated with Track A's 8-system table, vision numbers and the corrected closed-model statement (14:15).
- [~] Extra: slides placeholders and Stripe links pending (human).

## Decisions (assumptions, deviations from the PRD)
- **Rename Auskunft -> Sherlock (approved contract change)**: brand renamed in all Track B paths (UI, metadata, n8n workflow names and webhook paths `sherlock-approved` / `sherlock-dsar-intake`, docs). Contract strings: BenchmarkSystemId `sherlock` / `sherlock_no_agent`; localStorage key `sherlock.apiMode`; JSON download `sherlock-<case_id>.json` (matches the backend). German legal text (Auskunftsersuchen, "Recht auf Auskunft", "Ihre Auskunft nach Art. 15") is kept verbatim, so span offsets are unchanged. The GitHub repo URL `NishankKS-Auskunft` is kept (renaming the repo is the owner's call). No `AUSKUNFT_*` env vars existed on the frontend.
- `create-next-app@latest` installed **Next.js 16.4** (PRD says 15). Kept it; disabled `cacheComponents`/`partialPrefetching` (the whole UI is client-rendered against an external API).
- shadcn style `radix-nova` (Tailwind v4). Theme tokens (zinc + indigo-600 accent, semantic success/warning/danger, redaction pill, requester highlight) all live in `app/globals.css`. Light only.
- Toasts use `sonner` directly (shadcn's wrapper depends on next-themes).
- Mock and replay share one in-memory engine (`lib/mock/engine.ts`). Replay loads `/golden/golden_run.json` and falls back to the fixture if it is missing.
- Runtime mode override: `localStorage["sherlock.apiMode"]` (set by the "Switch to replay" button in the backend-unreachable banner, or Settings), so stage can fall back to replay without a redeploy.
- Repo root `.gitignore` ignores `.env.*`, so `frontend/.env.example` is force-added (`git add -f`). `frontend/.gitignore` has `!.env.example`.
- Model + region label: the top bar was removed on the human's request (14:15). Provider, data region and retention now show in Settings -> Models (still read from `GET /api/health`, "Global (serverless)", never EU-only) and the model in the Run tab's agents card.
- Demo workspace (fictional): company "Kesselberg Home" on the Starter plan, signed-in DPO "Julia Brandt" (`WORKSPACE` in `lib/config.ts`). Plan usage = requests received this month from the inbox.
- GSAP added on the human's request (text reveal, count-ups, bar growth); framer-motion for layout, tabs, dock and lists. `MotionConfig reducedMotion="user"` and GSAP skips under reduced motion.
- Letter by post: the backend endpoint takes no upload, so the dialog lets you attach a scan (or the sample letter) and then calls `simulate-letter`; with a custom file it says the demo reads the sample letter and the file stays in the browser.
- Visual QA (14:10): REA launched Chromium against the local build and the pages loaded, but its screenshot option could not be found in the tool schema, so the layout has not been seen rendered. Needs a human click-through.
- Self-checks: `npx tsx scripts/check-fixture.ts` (span offsets, BMP, reserved domains), `scripts/check-engine.ts` (J1-J5 on the mock engine), `scripts/check-golden.ts` (replays public/golden/golden_run.json).
- Visual QA: headless Chrome is blocked by the local shell allowlist on this machine, so the live check was done at API level from the Vercel origin; the UI click-through is covered by Track A's `backend/scripts/e2e_ui.py` and a human pass.
- Dark mode: not added. The app is light-only by design (PRD §12.2); no dark theme exists to check.
- Deadline chip thresholds changed on request: green > 14 days, amber 7-14, red < 7, solid red overdue (PRD had amber <= 7, rose <= 2).

## Contract additions (additive only; field/endpoint + reason)
- (13:55) Image records (Track A feature, mirrored in `frontend/lib/types.ts` as optional fields): `ItemDetail.image_url?`, `ItemDetail.redacted_image_url?`, `CaseDetail.source_image_url?`, `BenchmarkSystem.image_items_found?` / `image_items_total?`; endpoint `POST /api/demo/simulate-letter`; tool events `read_image` / `read_letter`.
- (13:55) **Track B proposal:** `Finding.has_image?: boolean` so the findings table can show the image icon without fetching every item.
- (14:15) Mirrored Track A's additions: `BenchmarkSystemId` + `closed_haiku`, `closed_openai`, `closed_sonnet`, `nemotron_super`; `BenchmarkResult.vision?`.
- (14:15) **Track B proposal:** `Health.models.vision?: string` (the image model). Until it exists the UI falls back to `nvidia/Nemotron-3.5-Super-VL`.


## Notes for the other track
- Frontend expects SSE events via default `message` events and dedupes by `seq`; on reconnect it reopens `?from_seq=<last seen>`.

## Requests to the other track
- (14:15) **Case ids are reused after a demo reset** (`case_{n:04d}` in `app/cases.py`): a tab left open on e.g. case_0004 after its run silently points at a fresh case without a run, and Approve returns 404 "no package yet" (seen by the human). The frontend now detects it (polls the case every 10 s in live mode, toasts and reloads when the run disappears, handles 404 on approve). Please make ids non-reusable (e.g. a uuid suffix) so it cannot happen.
- (14:15) Please add `models.vision` to `/api/health` (optional, see Contract additions).
- (14:15) The human asked for the bigger model as the agent. If the team agrees: `MODEL_AGENT=nvidia/nemotron-3-super-120b-a12b` on Render (your eval: 1.000 on every metric, $0.0197 vs $0.0040 per request, same 31 s median). The UI shows whatever `/api/health` reports.
- (13:55) Please set `Finding.has_image = true` for items with an `image_url` (optional field, see Contract additions). Without it the findings table shows no image icon in live mode; the drawer still shows the image.
- (13:15) **Production frontend: https://sherlock-gdpr.vercel.app** (live mode, backend https://sherlock-ynnh.onrender.com). Please run `backend/scripts/e2e_ui.py https://sherlock-gdpr.vercel.app` and re-check the benchmark bars.
- (13:10) Heads-up: during my API e2e at ~13:09 a case I had just created was wiped seconds later (inbox back to 3 seed cases), so a reset ran concurrently on the shared hosted DB. Please avoid running reset/e2e while someone is mid-demo, and reset once at the end before submission.

## Blockers

