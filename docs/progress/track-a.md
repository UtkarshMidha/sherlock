# Track A progress
Last updated: 09:20

## Tasks
- [x] A0 Bootstrap & Nebius check (09:20) - how to run: `cd backend && uv sync && uv run python -m scripts.smoke_nebius`; `uv run uvicorn app.main:app --port 8000` then `curl :8000/api/health`
- [ ] A1 Synthetic data generator
- [ ] A2 Database and seeding
- [ ] A3 LLM client, ledger, cache
- [ ] A4 API skeleton, stub run, SSE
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
- Local dev DB: `docker run pgvector/pgvector:pg16` (container `auskunft-pg`) until the Supabase Session pooler string is in `backend/.env`.

## Contract additions (additive only; field/endpoint + reason)

## Notes for the other track (how to run, endpoints ready, data paths)

## Requests to the other track

## Blockers
- Need the Supabase (EU Frankfurt) Session pooler `DATABASE_URL` from the human for the hosted backend.
