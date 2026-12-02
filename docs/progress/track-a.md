# Track A progress
Last updated: 10:30

## Tasks
- [x] A0 Bootstrap & Nebius check (09:20) - how to run: `cd backend && uv sync && uv run python -m scripts.smoke_nebius`; `uv run uvicorn app.main:app --port 8000` then `curl :8000/api/health`
- [x] A1 Synthetic data generator (09:15) - `uv run python -m scripts.generate_data --seed 42` (deterministic; 650 items: email 200, order 180, crm 80, chat 60, ticket 60, newsletter 50, call 20; 12 subjects with 10-15 gold items each; 191 gold third-party spans); `uv run pytest -q tests/test_data.py`
- [x] A2 Database and seeding (09:50) - `uv run python -m scripts.seed_db --reset` (650 items, all embedded, 3 inbox cases; idempotent without --reset)
- [x] A3 LLM client, ledger, cache (09:50) - `app/llm/client.py`; `uv run pytest -q tests/test_llm_client.py`
- [x] A4 API skeleton, stub run, SSE (10:30) - `uv run uvicorn app.main:app --port 8000`; `bash scripts/smoke_api.sh` (PASS: S01 stub run 15 included, 68 redactions, QA all pass, 0 leaks). Compose, verify, policy, resolve, redact (A8 code) already written and used by the stub
- [ ] A5 Intake and resolve
- [ ] A6 Search
- [ ] A7 Classify
- [ ] A8 Redact
- [ ] A9 Compose, verify, approve; switch to real
- [ ] A10 Eval harness
- [ ] A11 Golden export
- [ ] A12 Hardening
- [ ] A13 Extras (settings, judge, open_large)

## Nebius capability check
model ids: agent `nvidia/Nemotron-3_5-Lightning`, judge `openai/gpt-oss-120b`, embed `Qwen/Qwen3-Embedding-8B` (all match PRD §7.2; also listed: Nemotron-3-Nano-30B-A3B, nemotron-3-super-120b-a12b, Nemotron-3-Ultra-550b-a55b, Nemotron-3.5-Super-VL)
json mode: json_schema OK (only with thinking off; with thinking on the reasoning eats max_tokens and content is null), json_object OK -> LLM_JSON_MODE=json_schema
tools: native OK -> LLM_TOOLS=native
thinking toggle: `chat_template_kwargs.enable_thinking=false` accepted; with thinking on, Nemotron writes reasoning inline in `content` (no reasoning_content field) -> LLM_DISABLE_THINKING=true
embed dims: 4096
latency (thinking off): chat ~0.3-0.5 s, embeddings ~0.6 s, gpt-oss ~0.5 s

## Decisions (assumptions, deviations from the PRD)
- The repo's main branch is `master` (not `main`); checkpoints merge into `master`.
- Prompts live as Python string constants next to each step (not prompts/*.md); API routes in one file `app/api/routes.py`.
- Package recompose reuses the stored LLM summary (`_summary` inside packages.json, not exposed); summary falls back to a template if the LLM fails.
- Redaction extends the directory sweep with other customers' order IDs (they appear in refund lists). Company/carrier mailboxes (`*@kesselberg-home.example`, `*@paketdienst.example`) are functional, not personal; employee emails are swept by the directory.
- Span PATCH to `redact` sets `origin: "reviewer"` and a provisional replacement; final `[Person n]` numbering is recomputed on the next GET /package.
- Including a previously excluded finding runs deterministic redaction for that item (regex + directory), so a reviewer include can't leak.
- CORS also allows any `https://*.vercel.app` origin (regex) besides CORS_ORIGINS.
- Local dev DB: `docker run pgvector/pgvector:pg16` (container `auskunft-pg`) until the Supabase Session pooler string is in `backend/.env`.

## Contract additions (additive only; field/endpoint + reason)

## Notes for the other track (how to run, endpoints ready, data paths)
- **How to run the backend (10:30)**: `cd backend && uv sync && uv run uvicorn app.main:app --port 8000`. Needs `backend/.env` (DATABASE_URL = Supabase Frankfurt, already seeded). All §10.3 endpoints are implemented; `PIPELINE_MODE=stub` for now (Health says `stub`), a run takes ~60-75 s.
- Reset the demo: `curl -X POST :8000/api/demo/reset` (3 seeded cases S02-S04). Simulate Anna: `curl -X POST :8000/api/demo/simulate-email -H 'content-type: application/json' -d '{"subject_id":"S01"}'`.
- SSE: default `message` events with `id: <seq>`; `?from_seq=` and `Last-Event-ID` both resume; `: keep-alive` every 15 s.
- `GET /api/runs/{id}/export` returns a GoldenRun already (A11 endpoint done; the script comes later).
- Public backend URL: coming (hosting being set up).

## Requests to the other track

## Blockers
- None. Supabase Frankfurt (eu-central-1) is connected and seeded.
