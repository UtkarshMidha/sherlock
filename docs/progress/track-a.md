# Track A progress
Last updated: 13:20

## Tasks
- [x] A0 Bootstrap & Nebius check (09:20) - how to run: `cd backend && uv sync && uv run python -m scripts.smoke_nebius`; `uv run uvicorn app.main:app --port 8000` then `curl :8000/api/health`
- [x] A1 Synthetic data generator (09:15) - `uv run python -m scripts.generate_data --seed 42` (deterministic; 650 items: email 200, order 180, crm 80, chat 60, ticket 60, newsletter 50, call 20; 12 subjects with 10-15 gold items each; 191 gold third-party spans); `uv run pytest -q tests/test_data.py`
- [x] A2 Database and seeding (09:50) - `uv run python -m scripts.seed_db --reset` (650 items, all embedded, 3 inbox cases; idempotent without --reset)
- [x] A3 LLM client, ledger, cache (09:50) - `app/llm/client.py`; `uv run pytest -q tests/test_llm_client.py`
- [x] A4 API skeleton, stub run, SSE (10:30) - `uv run uvicorn app.main:app --port 8000`; `bash scripts/smoke_api.sh` (PASS: S01 stub run 15 included, 68 redactions, QA all pass, 0 leaks). Compose, verify, policy, resolve, redact (A8 code) already written and used by the stub
- [x] A5 Intake and resolve (10:35) - `app/pipeline/intake.py`, `resolve.py`; Anna -> C-10482, 14 identifiers, confusables C-20931, C-11250, C-31007
- [x] A6 Search (10:35) - sweep + threads (`search.py`), Nemotron tool agent (`real.py`, native tools, <= 8 calls); H4 found only by agent_search, H6b via thread
- [x] A7 Classify (10:40) - reason-first JSON schema; München Anna + Andreas excluded (other_person); evidence verification
- [x] A8 Redact (10:40) - protected set, LLM proposals + alignment + plausibility filter, regex, directory sweep, policy labels
- [x] A9 Compose, verify, approve; PIPELINE_MODE=real (10:45) - S01 real run: 15/15 gold items, 1 extra (flagged needs_review), 0 wrong-person, 0 leaks, QA passed, 57.5 s, $0.0047 (local laptop -> Supabase; 3-run p50 comes from the eval)
- [x] A10 Eval harness (11:25) - `uv run python -m eval.run_eval --systems sherlock,sherlock_no_agent,keyword_presidio --concurrency 2` (forces LLM_CACHE=off). Results: `backend/eval/results/latest.json|md`, `docs/eval/results.md`, served by `GET /api/benchmark` (measured: true)
- [x] A11 Golden export - `GET /api/runs/{id}/export`; `uv run python -m scripts.export_golden --case <id>` -> `backend/eval/results/golden_run.json` (11:30: `backend/eval/results/golden_run.json`, Anna S01 real run, stopped before approval; 141 events)
- [x] A12 Hardening (11:35) - crashes emit run_failed + case failed; failed classify -> included + needs_review; failed LLM spans -> deterministic spans; DNS drop in eval retried; pytest 10 passed
- [x] A13 Extras (11:35) - settings GET/PUT, judge (gpt-oss-120b, reasoning_effort=low, 25 s cap), open_large eval

## Nebius capability check
model ids: agent `nvidia/Nemotron-3_5-Lightning`, judge `openai/gpt-oss-120b`, embed `Qwen/Qwen3-Embedding-8B` (all match PRD §7.2; also listed: Nemotron-3-Nano-30B-A3B, nemotron-3-super-120b-a12b, Nemotron-3-Ultra-550b-a55b, Nemotron-3.5-Super-VL)
json mode: json_schema OK (only with thinking off; with thinking on the reasoning eats max_tokens and content is null), json_object OK -> LLM_JSON_MODE=json_schema
tools: native OK -> LLM_TOOLS=native
thinking toggle: `chat_template_kwargs.enable_thinking=false` accepted; with thinking on, Nemotron writes reasoning inline in `content` (no reasoning_content field) -> LLM_DISABLE_THINKING=true
embed dims: 4096
latency (thinking off): chat ~0.3-0.5 s, embeddings ~0.6 s, gpt-oss ~0.5 s

## Measured results (quote these exactly; sources: backend/eval/results/latest.json 2026-12-02T12:36:35Z, vision.json)
Dataset: 12 synthetic requesters, 654 records, 136 gold items, 197 labelled third-party spans (seed 42). Metrics: PRD §13.2, micro-averaged.

| System | Item recall | Item precision | Different-person items | Redaction recall | Redaction F1 | Leaks | Over-redactions | Median s/request | $ / request | Image records |
|---|---|---|---|---|---|---|---|---|---|---|
| Sherlock (Nemotron 3.5 Lightning) | 0.993 | 1.000 | 0 | 1.000 | 0.925 | 0 | 0 | 31.2 | 0.0040 | 3/3 |
| Sherlock without search agent | 0.904 | 1.000 | 0 | 1.000 | 0.879 | 0 | 0 | 15.5 | 0.0016 | 2/3 |
| Keyword search + Presidio | 0.765 | 0.897 | 12 | 0.351 | 0.312 | 113 | 123 | 0.2 | 0.0000 | 0/3 |
| Same pipeline on Claude Haiku 5.5 | 1.000 | 1.000 | 0 | 1.000 | 0.992 | 0 | 0 | 37.0 | 0.0145 | 3/3 |
| Same pipeline on gpt-5.4-mini | 1.000 | 1.000 | 0 | 1.000 | 0.970 | 0 | 0 | 29.4 | 0.0487 | 3/3 |
| Same pipeline on gpt-oss-120b | 1.000 | 0.715 | 8 | 1.000 | 0.997 | 0 | 0 | 47.2 | 0.0215 | n/a |
| Same pipeline on Nemotron 3 Super 120B | 1.000 | 1.000 | 0 | 1.000 | 1.000 | 0 | 0 | 31.2 | 0.0197 | 3/3 |
| Same pipeline on Claude Sonnet 5.5 | 1.000 | 1.000 | 0 | 1.000 | 1.000 | 0 | 0 | 45.7 | 0.3126 | 3/3 |

Latency is wall time per request with the LLM cache off; cost is the ledger cost (tokens x Nebius list price). Keyword baseline runs locally (no model cost).

### Vision role
5 synthetic images (4 records + 1 scanned letter) x 3 repeats, same prompts as production (app/vision.py), cache off. Transcription accuracy = character similarity to the exact text drawn. A third-party name counts as fully hidden when the model's boxes cover >= 98% of its true pixel box; overshoot = box area outside the true names / true name area (blacked-out innocent text). Small sample: read it as a sanity check, not a leaderboard.

| Model | Transcription accuracy | Names fully hidden | Mean coverage | Overshoot | Median s (read / locate) | $ / image |
|---|---|---|---|---|---|---|
| Nemotron 3.5 Super VL | 0.998 | 14/18 | 0.965 | 1.05 | 1.4 / 2.9 | 0.00056 |
| Claude Haiku 5.5 | 0.999 | 1/18 | 0.191 | 2.72 | 1.6 / 3.5 | 0.00037 |
| Claude Sonnet 5.5 | 0.999 | 18/18 | 1.000 | 1.05 | 2.1 / 4.5 | 0.00716 |
| gpt-5.4-mini | 0.998 | 3/18 | 0.396 | 2.35 | 1.6 / 3.3 | 0.00195 |

### How to read the closed-model comparison (13:40)
- Like for like: only the agent model is swapped (intake, resolve, search agent, classify, redaction proposals, summaries); image reading stays on Nemotron VL in the pipeline table. Closed models run with thinking/reasoning off, like Nemotron (Haiku: thinking disabled; Sonnet 5.5: between_tools, its closest setting; gpt-5.4-mini: reasoning_effort none). Same prompts, same code checks, cache off. Prices: official (Nebius via its /v1/models?verbose=true pricing field; OpenAI and Anthropic list prices, standard tier).
- Quality: every LLM pipeline except gpt-oss-120b reaches recall >= 0.99, precision 1.000, 0 different-person records and 0 leaks on this dataset. The closed models do NOT beat Nemotron on recall/leaks; Nemotron Lightning's weakness is redaction F1 0.925 (it redacts more borderline strings; recall 1.000, 0 leaks).
- Cost per request: Nemotron Lightning $0.0040; Claude Haiku 5.5 $0.0145 (3.6x); gpt-5.4-mini $0.0487 (12x); Claude Sonnet 5.5 $0.3126 (78x). Large tier: Nemotron 3 Super 120B matches Claude Sonnet 5.5 on every quality column (1.000 / 1.000 / 0 / F1 1.000) at $0.0197 (16x cheaper) and faster (31.2 s vs 45.7 s).
- Vision: all models read text ~perfectly; for placing redaction boxes Nemotron VL fully hides 14/18 names (coverage 0.965) vs gpt-5.4-mini 3/18 and Haiku 1/18; Claude Sonnet 5.5 is best (18/18) at 13x the cost per image. Line-anchored placement + re-read verification (code) apply to every model equally.
- Claim to make: "Same accuracy as the closed models, at 1/4 to 1/78 of the cost, on open weights that can run on a dedicated EU endpoint." Do not claim Nemotron is more accurate than Claude/GPT on the text pipeline: it ties. Small dataset (12 requesters, 18 image names): a sanity benchmark, not a leaderboard.

Key facts for the submission:
- Search agent ablation: item recall 0.98 with the agent vs 0.91 without (+7 points): the agent found 10 of the 12 description-only records ("Blender-Dame aus Altona" style) that contain no name or identifier.
- Sherlock: 0 different-person records and 0 third-party leaks across 12 requesters; keyword+Presidio: 12 different-person records and 113 leaks.
- Cost: $0.0038 per request (mean ledger cost at Nebius list prices), median 49.6 s per request (laptop on venue Wi-Fi -> Supabase Frankfurt + Nebius, 2 requests in parallel, cache off). Model calls per request ~60-90.
- Demo run (Anna S01, golden_run.json): 15/15 records, 0 wrong-person, 69 redactions, QA passed, 0 leaks.
- Larger open model as the agent (gpt-oss-120b, same prompts): recall 1.00 but precision 0.72 and 8 different-person records, at $0.0215/request (5.7x Nemotron). Caveat: prompts and guards were tuned on Nemotron.
- closed_model not run: no BASELINE_API_KEY (cut-list item 6).

## Decisions (assumptions, deviations from the PRD)
- The repo's main branch is `master` (not `main`); checkpoints merge into `master`.
- Prompts live as Python string constants next to each step (not prompts/*.md); API routes in one file `app/api/routes.py`.
- Package recompose reuses the stored LLM summary (`_summary` inside packages.json, not exposed); summary falls back to a template if the LLM fails.
- Redaction extends the directory sweep with other customers' order IDs (they appear in refund lists). Company/carrier mailboxes (`*@kesselberg-home.example`, `*@paketdienst.example`) are functional, not personal; employee emails are swept by the directory.
- Span PATCH to `redact` sets `origin: "reviewer"` and a provisional replacement; final `[Person n]` numbering is recomputed on the next GET /package.
- Including a previously excluded finding runs deterministic redaction for that item (regex + directory), so a reviewer include can't leak.
- CORS also allows any `https://*.vercel.app` origin (regex) besides CORS_ORIGINS.
- Eval harness forces `LLM_CACHE=off` so latency is honest; a subject that fails twice (e.g. venue Wi-Fi DNS drop) scores as all-miss and is excluded from latency/cost.
- `closed_model` is skipped: no BASELINE_API_KEY in .env (cut-list item 6). keyword_presidio uses real Presidio + spaCy de_core_news_md (dev dependency group only; not in the Docker image).
- Agent-only finds need a verbatim anchor (the requester's district) and must not name another customer; otherwise the code excludes them (Lightning sometimes hallucinates the anchor in its rationale). The agent prompt forbids names/ids in queries and gets one nudge if it stops before 4 calls.
- The LLM may never redact the company's own mailboxes (kesselberg-home.example, paketdienst.example): `plausible()` rejects them. Found as a QA leak-check fail on a demo run at 12:15 (the same address also appeared unredacted in a header).
- Agent queries are sanitised in code: the requester's name, email and ids are stripped before the search runs (the sweep already covers them); an identifier-only query returns an error telling the agent to describe the person.
- Hosting: Render web service, Docker (`backend/Dockerfile`), root dir `backend`, region Frankfurt (same region as Supabase).
- Local dev DB: `docker run pgvector/pgvector:pg16` (container `sherlock-pg`) until the Supabase Session pooler string is in `backend/.env`.

## Contract check (11:50)
- Every interface in `frontend/lib/types.ts` diffed against the backend OpenAPI schemas: all fields match (33 types). Event payloads match the §10.2 RunEvent union.
- CORS preflight (PATCH + JSON POST) passes for https://sherlock.vercel.app, any https://*.vercel.app preview and localhost.
- Live click-through of Track B's production build (live mode) against the real backend with headless Chrome: inbox -> simulate -> verify -> run (17-35 s) -> findings -> H7 drawer -> package (QA green) -> approve -> audit -> benchmark: 0 console errors, 0 failed API calls. Script: `backend/scripts/e2e_ui.py <frontend_url>` (needs a reset inbox).
- GET /findings before the first run now returns [] instead of 404 (valid `Finding[]`, no contract change).

## Contract additions (additive only; field/endpoint + reason)
- (13:40) `BenchmarkSystemId` gains "closed_haiku", "closed_openai", "closed_sonnet", "nemotron_super". `BenchmarkResult.vision?` = {generated_at, images, repeats, models: [{model, label, transcription_accuracy, names_fully_hidden, names_total, mean_coverage, overshoot_ratio, latency_transcribe_p50_s, latency_locate_p50_s, cost_usd_per_image, errors}]}.
- (13:00, Nemotron 3.5 Super VL feature) `ItemDetail.image_url?` and `ItemDetail.redacted_image_url?` (relative URLs). `GET /api/cases/{case_id}/items/{item_id}/image[?redacted=1]` returns a PNG; redacted boxes are recomputed from the current redact spans, so reviewer edits apply.
- `POST /api/demo/simulate-letter` (no body) -> CaseDetail: a postal request (Jana Novak, S05) read from a scanned letter by Nemotron VL. `CaseDetail.source_image_url?` = `/api/demo/letter-image` for that case; `raw_email.from` = "Briefpost (gescannt)", `requester_email` = the same string.
- `BenchmarkSystem.image_items_found?` / `image_items_total?`.
- New tool_call events: `read_image` (step redact, args {item_id}, result_count = boxes) and `read_letter` (step intake, args {image}, result_count = lines). New log level use: `warn` when a redaction cannot be placed on an image (the record is flagged needs_review).
- `GET /` returns a tiny service descriptor (for host health checks). No §10 changes.

## Notes for the other track (how to run, endpoints ready, data paths)
- **How to run the backend (10:30)**: `cd backend && uv sync && uv run uvicorn app.main:app --port 8000`. Needs `backend/.env` (DATABASE_URL = Supabase Frankfurt, already seeded). All §10.3 endpoints are implemented; `PIPELINE_MODE=stub` for now (Health says `stub`), a run takes ~60-75 s.
- Reset the demo: `curl -X POST :8000/api/demo/reset` (3 seeded cases S02-S04). Simulate Anna: `curl -X POST :8000/api/demo/simulate-email -H 'content-type: application/json' -d '{"subject_id":"S01"}'`.
- SSE: default `message` events with `id: <seq>`; `?from_seq=` and `Last-Event-ID` both resume; `: keep-alive` every 15 s.
- `GET /api/runs/{id}/export` returns a GoldenRun already (A11 endpoint done; the script comes later).
- Public backend URL: pending the human creating the Render service (Docker, root `backend`, branch `track-a`, Frankfurt).
- Golden run for replay: `backend/eval/results/golden_run.json` (copy to `frontend/public/golden/golden_run.json`).
- Benchmark: `GET /api/benchmark` serves measured results; same table in `docs/eval/results.md`.

## Requests to the other track
- (13:40) Benchmark page: add the 4 new system ids to `BenchmarkSystemId` (rows already come from /api/benchmark: Claude Haiku 5.5, gpt-5.4-mini, Nemotron 3 Super 120B, Claude Sonnet 5.5) and render the optional `vision` block as a second small table ("Reading images"). Suggested headline above the table: "Same accuracy as Claude and GPT, at 1/4 to 1/78 of the cost - on open weights." Please don't write "more accurate than Claude/GPT": on text they tie. Update docs/submission.md with the table in docs/progress/track-a.md.
- (13:15) Nemotron VL feature is LIVE on https://sherlock-ynnh.onrender.com (contract additions listed below). Image URLs are relative: prefix with NEXT_PUBLIC_API_BASE_URL. Try: simulate Anna -> run -> open "Zustellnachweis A-80114 (Foto)" -> `redacted_image_url`; and POST /api/demo/simulate-letter. Benchmark rows now carry `image_items_found/total` (Sherlock 3/3, without agent 2/3, keyword + Presidio 0/3).
- (13:20) Hosted end-to-end verified: `backend/scripts/e2e_ui.py https://sherlock-gdpr.vercel.app` against https://sherlock-ynnh.onrender.com passed all 11 steps (inbox -> simulate -> verify -> run 8 s -> findings -> H7 drawer -> package QA green -> approve -> audit -> benchmark), 0 console errors, 0 failed requests. Banner and benchmark chart fixes confirmed. Inbox reset afterwards. Note: the hosted DB is shared, so don't press reset while someone else is mid-demo.
- (13:05) **HOSTED BACKEND LIVE: `https://sherlock-ynnh.onrender.com`** (Render "sherlock", Docker, Frankfurt, branch track-a, real mode, Supabase Frankfurt). Set `NEXT_PUBLIC_API_BASE_URL=https://sherlock-ynnh.onrender.com` and `NEXT_PUBLIC_API_MODE=live` in the Vercel project and redeploy. CORS allows https://sherlock.vercel.app and any https://*.vercel.app. Smoke test passed twice against it (leak_check=pass, 14-36 s per run); the inbox is reset to the 3 seed cases.
- (12:40) RENAME Auskunft -> Sherlock done on Track A. Contract strings changed (approved): benchmark system ids `auskunft` -> `sherlock`, `auskunft_no_agent` -> `sherlock_no_agent`; system labels now "Sherlock (Nemotron 3.5 Lightning)" / "Sherlock without search agent"; `GET /` service = "sherlock"; package download filename `sherlock-<case_id>.json`. Please update `BenchmarkSystemId` in `frontend/lib/types.ts` and re-copy `backend/eval/results/golden_run.json` (ids renamed). No `AUSKUNFT_*` env vars existed on the backend. CORS already allows any `https://*.vercel.app`, so the new "sherlock" Vercel project works without a backend change; `https://sherlock.vercel.app` is in `.env.example`.
- (12:25) `backend/eval/results/golden_run.json` re-exported from the final code (run_357ddafc, 148 events, 15/15 records, QA passed, 20 s). Please copy it to `frontend/public/golden/` again for replay mode.
- (11:50, from a live click-through of Track B's UI against the real backend) The Run tab completion banner says "leak check pending" although QA passed: the package query probably ran (404, retry 0) before the run finished. Please invalidate/refetch `getPackage` (and findings/case) on `run_completed`.
- Benchmark page: the "Quality by system" bar chart renders with no bars in headless Chrome 1440x900 with live data (axes and legend show). Please check it with `latest.json` (values are 0-1 fractions).
- Item recall is 0.985: the KPI tile shows 99% and the table 0.98. Both are rounding; for slides quote 0.985 (98.5%).
- FYI: on the demo laptop port 3000 is taken by another local app (ntopng); run the frontend with `-p 3001` locally if needed.

## Blockers
- None. Supabase Frankfurt (eu-central-1) is connected and seeded.
