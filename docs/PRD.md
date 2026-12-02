# Auskunft: PRD and Build Plan

**GDPR access-request (DSAR) autopilot on open-weight models**
Accel AI Innovate Berlin · Wed 2 Dec 2026 · Team of 2 (Track A and Track B) · PRD v1.0

> This file is the single source of truth for the product, the architecture, the API contract and the build plan.
> Claude Code: read §0 first, then follow the reading order.

---

## 0. How to use this document

- **There is no separate plan.md.** The plan is in §14–§18 of this file, so requirements and tasks can't drift apart. This file stays read-only during the build.
- **Live status goes in two per-track progress logs**: `docs/progress/track-a.md` and `docs/progress/track-b.md`. Each log is written by exactly one Claude Code session, so the logs never merge-conflict.
- **`CLAUDE.md`** (repo root) is loaded automatically by Claude Code. It holds the hard rules: ownership, git and commands.
- **Priorities**: **MUST** = needed for the demo · **SHOULD** = do it if on schedule · **COULD** = stretch.
- **"Contract" means §10.** Anything not in §10 does not exist for the other track.
- **Reading order for a session**: `CLAUDE.md` → §1–§13 → your track (§15 or §16) → §14, §17, §18 → your progress log.

### 0.1 Pre-flight (humans, before 09:00)

| # | Who | Step |
|---|---|---|
| 1 | A | Create the private GitHub repo `auskunft` and add your teammate. Commit `CLAUDE.md` at the root and `docs/PRD.md`, push `main`, then create the branches `track-a` and `track-b` from it. |
| 2 | A | In Nebius Token Factory: create an API key, **enable Zero Data Retention** (an organisation setting) and take a screenshot of it. In the catalogue, note the exact model IDs and listed regions for Nemotron 3.5 Lightning, gpt-oss-120b and Qwen3-Embedding-8B. Ask whether a dedicated endpoint in eu-north1 is possible today. |
| 3 | A+B | Each person gets their **own** database: create a Supabase project in **EU (Frankfurt)**, copy the **Session pooler** connection string (it works over IPv4) and run `create extension if not exists vector;`. Alternative: `docker run -d -p 5432:5432 -e POSTGRES_PASSWORD=postgres pgvector/pgvector:pg16`. Never point two people's backends at one database. |
| 4 | B | In Stripe test mode, create the product "Auskunft" and 3 Payment Links: Starter, Business and DPO Partner. |
| 5 | B | Set up n8n: an n8n Cloud account (sponsor credits) or a local `npx n8n`. If you use n8n Cloud, install `cloudflared`. |
| 6 | A+B | Install git, uv (Python), Node 20+ and Claude Code. Optional: an OpenAI key, used only for the eval baseline. |
| 7 | A+B | Share secrets only through a private channel. Never put them in git. |

---

## 1. Product summary

**One-liner:** a GDPR access request arrives. Auskunft finds every record about the requester across the company's systems, blacks out everyone else's personal data, and drafts the complete Art. 15 response for a human to approve. Targets (to be measured): about a minute, and about one cent of model cost.

| | |
|---|---|
| Buyer | DPOs and privacy leads at EU companies with 50–2,000 employees. Channel: external DPO firms (externe Datenschutzbeauftragte), each serving dozens of SMEs |
| User / beneficiary | The privacy reviewer (DPO) / the data subject |
| Core loop | Intake → Identify → Search → Classify → Redact → Compose → Verify → Human approval → Send |
| Agent brain | NVIDIA **Nemotron 3.5 Lightning**: open-weight, 30B MoE with 3B active parameters, 1M context, served by **Nebius Token Factory** |
| Checker | **gpt-oss-120b** (open-weight, Nebius), used as an independent QA judge |
| Retrieval | **Qwen3-Embedding-8B** (Nebius) plus Postgres/pgvector |
| Privacy by design | Zero data retention is on. Only candidate items go to the model. A human must approve. Production runs on a dedicated EU endpoint (eu-north1) or on-prem, which the open weights make possible |

**Measurable advantage to prove on stage (§13):**
1. **Quality vs today's practice** (keyword search plus Microsoft Presidio redaction): item recall and precision, wrong-person items, third-party leaks.
2. **What the agent adds**: an ablation without the search agent, showing recall on indirect references.
3. **Cost and latency vs a closed US model** running the same pipeline at comparable quality.
4. **Control**: open weights allow a dedicated EU endpoint or self-hosting, zero data retention, and a fine-tunable successor. State this; it is not measured today.

---

## 2. Problem, customers and why now

### 2.1 The legal job (from the GDPR text; safe to state)

- **Art. 15(1)**: confirm whether personal data is processed. Give access to the data plus:
  - (a) purposes;
  - (b) categories;
  - (c) recipients, especially in third countries;
  - (d) storage period, or the criteria for it;
  - (e) the rights to rectification, erasure, restriction and objection;
  - (f) the right to complain to a supervisory authority;
  - (g) the source, if the data was not collected from the person;
  - (h) automated decision-making including profiling (Art. 22), with meaningful information about the logic.
- **Art. 15(2)–(4)**:
  - (2) safeguards for transfers to third countries;
  - (3) a copy of the data;
  - (4) the copy must not adversely affect the rights of others. **Third-party data must therefore be redacted.**
- **Art. 12(3)**: answer without undue delay, and within **one month** of receipt. This can be extended by two further months for complex or numerous requests, but the person must be told within the first month.
- **Art. 12(6)**: if there are reasonable doubts about identity, additional information may be requested.
- **Art. 83(5)(b)**: infringing data-subject rights can mean fines of up to €20M or 4% of worldwide annual turnover.
- **CJEU rulings**:
  - **C-487/21** (4 May 2023): a "copy" must be a faithful, intelligible reproduction, including extracts of documents where needed for context.
  - **C-154/21** (12 Jan 2023): the person has a right to know the *specific* recipients.
  - **C-307/22** (26 Oct 2023): the first copy is free, even when the motive has nothing to do with data protection.

### 2.2 Why it hurts today

A DPO has to search mailboxes, the CRM, shop orders, tickets, chat and call notes, and decide what belongs to *this* person, even though names collide. They then redact everyone else, map the findings to the Record of Processing Activities (RoPA, Art. 30), draft the letter and document everything, all within a month. There are two failure modes:
- **Under-disclosure** leads to complaints, fines and damages claims (Art. 82).
- **Over-disclosure**: sending another customer's data is itself a personal data breach (Art. 4(12)), notifiable under Art. 33.

The tempting shortcut, pasting mailboxes into a consumer chatbot, creates a new transfer and processing risk.

### 2.3 Pitch numbers (from research round 1; re-verify before any slide)

- **DLA Piper GDPR survey (Jan 2026)**:
  - about €1.2bn in fines in the year from 28 Jan 2025;
  - €7.1bn cumulative since May 2018;
  - breach notifications up 22% to 443 per day.
- **Cyberhaven Labs 2026 AI Adoption & Risk Report**: 39.7% of AI interactions involve sensitive data.
- **The team adds**: one DPO quote, hours per request and requests per month, from your own conversations. Label everything else as an assumption.

### 2.4 Competition and differentiation (not re-verified; check before naming on stage)

US-centric privacy-ops suites (for example OneTrust, Transcend and DataGrail) focus on workflow, ticketing and connectors. The Auskunft wedge is the hard part in the middle: **item-level triage and third-party redaction in German business data**. It runs on an open-weight model that can sit on a dedicated EU endpoint, is priced for SMEs and is sold through DPO firms.

### 2.5 Personas

- **Julia** (fictional), internal DPO at *Kesselberg Home GmbH*, a fictional D2C kitchenware retailer in Hamburg with about 380 staff and 250k customers. She handles access requests on top of her other work.
- **An external DPO consultant** serving 30–60 SME clients. This is the channel buyer.
- **Anna Schmidt** (fictional): a customer and the requester.

---

## 3. Goals, scope and success metrics

### 3.1 Hackathon goals

| ID | Goal | Priority |
|---|---|---|
| G1 | Live end-to-end demo: an email comes in and a reviewed, approved Art. 15 package comes out | MUST |
| G2 | Benchmark against baselines on a labelled synthetic dataset of 12 requesters | MUST |
| G3 | Zero third-party leaks in the demo package, proven by an automated leak check | MUST |
| G4 | Nemotron is the agent brain and does real tool work (the NVIDIA side challenge) | MUST |
| G5 | Responsible design is visible in the product: identity check, human approval, audit log and an honest residency label | MUST |
| G6 | A willingness-to-pay signal: a pricing page with Stripe Payment Links | SHOULD |
| G7 | An offline-safe demo: replay mode from a recorded golden run, plus a public Vercel link | SHOULD |

### 3.2 In scope today

- Access requests (Art. 15) over 7 synthetic sources.
- Identity resolution, including telling apart people with the same name.
- Agentic search, item classification, and span-level redaction under a policy.
- The Art. 15 package: a German letter with an English preview, the data copy and a redaction log.
- QA checks, human review and approval, and the audit log.
- The eval harness and the benchmark page.
- n8n intake and Stripe Payment Links.

### 3.3 Out of scope (say so if asked)

- Real OAuth connectors to M365, Gmail or a CRM (we ingest exports).
- Real identity verification (manual confirmation only).
- Executing erasure or rectification (these requests are detected only).
- Multi-tenant login, legal advice, a mobile layout and fine-tuning.

### 3.4 Success metrics (targets are hypotheses; show only measured values)

| Metric | Target | Measured by |
|---|---|---|
| Item recall (share of gold items found) | ≥ 0.95 | eval harness |
| Wrong-person items included | 0 | eval harness |
| Third-party redaction recall | ≥ 0.95 | eval harness |
| Leaks in the final package (demo case) | 0 | QA leak check and eval |
| End-to-end time, demo case | ≤ 90 s (p50) | run metrics |
| Model cost per request | ≤ $0.05 | ledger |

---

## 4. User journeys and demo storyline

### 4.1 Journeys

| ID | Journey | Steps |
|---|---|---|
| J1 Intake | An access request arrives | n8n webhook (or "Simulate incoming request") → `POST /api/intake/email` → the case appears in the Inbox with a deadline countdown and an identity hint |
| J2 Verify | The DPO confirms identity | Overview tab → "Verify identity". The hint reads: "Sender address matches customer account C-10482" |
| J3 Run | The agent works live | Run tab → "Run Auskunft" → 7-step live trace with tool calls, counters and cost |
| J4 Review | The DPO checks findings | Findings tab → filters → item drawer with the requester's data highlighted and third-party data blacked out. The DPO can include or exclude items, toggle spans and confirm items marked for review |
| J5 Package | Approve and export | Package tab → letter, Art. 15 sections and data copy; QA checklist all green → Approve → PDF or JSON; the n8n "send" webhook fires |
| J6 Prove | Benchmark | Benchmark page: Auskunft against the baselines |
| J7 Buy | Pricing | Pricing page → Stripe Payment Link (test mode) |

### 4.2 Demo storyline: "The two Anna Schmidts"

The demo company has **two customers named Anna Schmidt**, one in Hamburg-Altona and one in München. It also has an *Anna Schmitt* (Köln) and an *Andreas Schmidt* (Hamburg). The Hamburg Anna sends an access request.

- **The other Anna.** A keyword search for "Anna Schmidt" also returns the München Anna's emails and orders, and sending them would be a data breach. Auskunft excludes her and shows why.
- **The note with no name.** An internal chat says the "Blender-Dame aus Altona" (blender lady from Altona) has written for the third time. It contains no name and no email, so keyword search can't find it. Auskunft's search agent finds it, and the law requires disclosing it, because opinions about a person are personal data.
- **Third parties.** The neighbour who accepted a parcel, the husband named in a call note and 19 other customers in a refund list are all blacked out (Art. 15(4)).
- **The finish.** QA shows 0 leaks, all Art. 15 sections present and the deadline met. A human approves and exports the PDF.

---

## 5. Functional requirements

Owner A = Track A (backend). Owner B = Track B (frontend and integrations).

| ID | Requirement | Pri | Owner | Acceptance criteria |
|---|---|---|---|---|
| FR-01 | Create a case from an email (`POST /api/cases`, `POST /api/intake/email`) | MUST | A | The case is stored with its raw email. `received_at` = the email date, or now. `due_at` = received + 1 calendar month. Status is `new` |
| FR-02 | Intake extraction into a `RequestProfile` (LLM, JSON schema) | MUST | A | For H1, these are exact: name, email, customer ID `C-10482`, `request_types` includes `access`, `language` = `de` |
| FR-03 | Identity hint and manual verification (`POST /verify`) | MUST | A+B | The hint shows when the sender email matches a CRM email. A run is blocked (409 `identity_not_verified`) until the case is verified |
| FR-04 | Identity resolution into a `SubjectProfile` with expanded identifiers and confusables | MUST | A | Anna resolves to `crm_ids = ["C-10482"]`. Her identifiers include her 4 order IDs, her ticket IDs, her subscriber ID and her opt-in IP. Confusables include C-20931, C-11250 and C-31007 |
| FR-05 | Deterministic identifier sweep over all sources, plus thread expansion | MUST | A | Every gold item containing an identifier becomes a candidate. H6b is found via `thread` |
| FR-06 | Agentic search (Nemotron with tools, at most 8 tool calls) | MUST | A | H4 is found with `found_by` containing `agent_search` and not `identifier`. Every tool call is streamed as an event |
| FR-07 | Classify every candidate: relation, confidence, categories, RoPA activity, rationale, verbatim evidence | MUST | A | H11 and the C-20931 items are `other_person` and not included. H13 is `other_person`. All other hero items are included |
| FR-08 | Span-level redaction of third-party data with policy labels. The requester's data is never redacted | MUST | A | Redacted: the neighbour's name and address in H7, the 19 other customers in H8, "Markus" in H10 and the other emails in H12. Employee names become role labels |
| FR-09 | Reviewer overrides: include or exclude an item, confirm an item marked for review, toggle a span | MUST | A+B | Changes persist and appear in the audit log, and the package is recomposed |
| FR-10 | Compose the Art. 15 package from templates, the RoPA and the findings. The LLM writes only the summary paragraph | MUST | A | All `art15` fields are non-empty and recipients are listed by name. There is a German letter and an English preview |
| FR-11 | QA checks: leak check, completeness, deadline, review resolved, judge | MUST | A | The leak check passes for Anna. Approve returns 409 when any check is `fail` |
| FR-12 | Approve: status becomes `approved`, an audit event is written, and the optional n8n outbound webhook fires | MUST | A+B | `POST /approve` succeeds. The webhook is called if a URL is configured |
| FR-13 | Export: JSON download and a printable PDF view | MUST | A+B | `GET /export.json` downloads. `/print/{id}` prints cleanly to A4 |
| FR-14 | Live run streaming over SSE. Events are persisted, sequenced and replayable | MUST | A+B | Reconnecting with `from_seq` resumes without duplicates |
| FR-15 | Observability: every LLM call is logged with model, tokens, latency and cost; run metrics | MUST | A | `RunMetrics` is populated, and cost = tokens × the price table |
| FR-16 | Trust strip: provider, model, honest residency label, ZDR flag | MUST | B | It reads `GET /api/health` and never hard-codes "EU" |
| FR-17 | Inbox with deadline countdowns and statuses, refreshed automatically | MUST | B | A new case (from n8n or the simulate button) appears within 5 s |
| FR-18 | Eval harness, baselines and a results JSON | MUST | A | `latest.json` is written and `GET /api/benchmark` serves it |
| FR-19 | Benchmark page | MUST | B | Shows measured results, with an "Illustrative" watermark when `measured = false` |
| FR-20 | Audit log view | SHOULD | B | A timeline of all `AuditEvent`s |
| FR-21 | Golden run export and replay mode | SHOULD | A+B | The frontend runs the full demo with the backend switched off |
| FR-22 | n8n workflows: intake and on-approval | SHOULD | B | Exported JSON in `integrations/n8n/` |
| FR-23 | Pricing page with Stripe Payment Links | SHOULD | B | The buttons open the test-mode links |
| FR-24 | Demo helpers: simulate an email, reset | MUST | A+B | `POST /api/demo/simulate-email` and `POST /api/demo/reset` work |
| FR-25 | Settings: redaction policy and review threshold | COULD | A+B | `GET` and `PUT /api/settings` |
| FR-26 | LLM judge check (gpt-oss-120b) in QA | COULD | A | The `judge` check returns pass or warn, with issues |

---

## 6. Non-functional requirements

- **NFR-1 Privacy and honesty.**
  - Only Nebius Token Factory models in the product path, with ZDR enabled in the console.
  - Synthetic data only.
  - The UI shows the residency label from config. Say "EU" only if a dedicated eu-north1 endpoint is actually in use; research found that serverless endpoints list their region as "Global".
  - No secrets in git, and no personal data in application logs (IDs only).
- **NFR-2 Performance.** The demo case runs end to end in 90 s or less (target). UI interactions take under 100 ms. SSE events arrive within 300 ms of being emitted.
- **NFR-3 Reliability.**
  - Temperature 0, and JSON validation with one repair retry.
  - On 429, 5xx or a timeout: retry with backoff, at most 3 times; the timeout per call is 60 s.
  - A failed item never fails the run; it gets marked `needs_review` instead.
  - Replay mode is the fallback on stage.
- **NFR-4 Determinism.** The data generator is seeded (42). An optional LLM response cache (`LLM_CACHE=readwrite`) is available for development and eval.
- **NFR-5 Auditability.** Every pipeline step, tool call, model call and reviewer action creates an `AuditEvent`.
- **NFR-6 Accessibility.** WCAG AA contrast, keyboard-reachable controls and visible focus rings.
- **NFR-7 Code quality.** Python is typed, linted with ruff and tested with pytest for core logic. TypeScript is strict with ESLint, and `npm run build` passes.

---

## 7. Architecture and tech stack

### 7.1 Overview

```
 +------------- Frontend (Track B) -------------+          +--------------- Backend (Track A) ----------------+
 | Next.js 15 · Tailwind · shadcn/ui            |   REST   | FastAPI (async) · Pydantic v2 · SQLModel          |
 | Inbox · Case (Overview/Run/Findings/Package/ | <------> | api/ -> pipeline/orchestrator -> EventBus -> SSE  |
 | Audit) · Benchmark · Pricing · Print         |   SSE    |   intake > resolve > search > classify >          |
 | API modes: mock | live | replay             |          |   redact > compose > verify                       |
 +----------------------------------------------+          | llm/client (OpenAI SDK -> Nebius) + ledger        |
        ^ Payment Links                                    +-------+------------------+--------------+--------+
        |                                                          |                  |              |
   Stripe (test)    n8n --webhook--> POST /api/intake/email        v                  v              v
                    n8n <--approved-- backend          Nebius Token Factory   Postgres+pgvector   data/demo
                                                       Nemotron 3.5 Lightning (Supabase EU)    (synthetic
                                                       gpt-oss-120b · Qwen3-Emb               company)
```

### 7.2 Models

Verify the IDs in A0 with `GET /v1/models`. Configure them through env vars and never hard-code them.

| Role | Default model ID (verify) | $ per 1M tokens in / out (verify) | Used in |
|---|---|---|---|
| Agent brain | `nvidia/Nemotron-3_5-Lightning` | 0.06 / 0.24 | intake, identity adjudication, search agent, classify, span proposals, letter summary |
| Judge | `openai/gpt-oss-120b` | 0.15 / 0.60 | QA judge (COULD), eval system `open_large` |
| Embeddings | `Qwen/Qwen3-Embedding-8B` (4096 dims) | 0.01 | semantic search |
| Closed baseline (eval only) | `BASELINE_MODEL`, e.g. a current small OpenAI model | fill in from the provider | eval system `closed_model` |

**Research notes (late Nov 2026; verify):**
- The base URL is `https://api.tokenfactory.nebius.com/v1/` and the API is OpenAI-compatible.
- ZDR is opt-in.
- Serverless endpoints show the region "Global". Contractual EU residency needs a dedicated endpoint in eu-north1.
- Qwen3-235B and MiniCPM-V were removed on 9 Nov 2026.
- No "-fast" flavour is currently listed.
- Nemotron cannot be fine-tuned on Token Factory; the LoRA targets include Qwen3-30B-A3B and gpt-oss.

### 7.3 Stack

| Layer | Choice |
|---|---|
| Backend | Python 3.11+, uv, FastAPI, uvicorn, Pydantic v2, pydantic-settings, SQLModel + psycopg 3, pgvector, openai 1.x, tenacity, sse-starlette, rapidfuzz, python-dateutil, PyYAML, Faker (de_DE), numpy, pytest, ruff |
| Eval extras | presidio-analyzer with spaCy `de_core_news_md` and `en_core_web_md`, for the baseline only, with a regex fallback |
| Database | Postgres 15+ with pgvector. Supabase EU (Frankfurt) by default; any Postgres works, including Aiven for PostgreSQL (EU) and local Docker |
| Frontend | Next.js 15 App Router, TypeScript strict, Tailwind CSS, shadcn/ui (zinc), lucide-react, framer-motion, @tanstack/react-query, date-fns, Recharts (via shadcn chart), sonner |
| Integrations | n8n (Cloud or local), Stripe Payment Links (test mode), Vercel (replay-mode deploy) |
| Ports | Backend `:8000`, frontend `:3000` |

### 7.4 Known gotchas (read before coding)

1. **Reasoning text.** Nemotron may return reasoning, either in a `reasoning_content` field or as `<think>…</think>`. Strip it before parsing JSON. A0 tests whether `extra_body={"chat_template_kwargs": {"enable_thinking": False}}` is accepted; record the result.
2. **JSON support varies.** A0 tests `response_format={"type": "json_schema", ...}` first, then `{"type": "json_object"}`. Set `LLM_JSON_MODE=json_schema|json_object|prompt` to match. Always validate with Pydantic.
3. **Tool calling.** A0 tests native `tools=`. If it isn't supported, set `LLM_TOOLS=json` and run the search agent with a JSON "action" protocol: same tools, same events.
4. **Supabase.** Use the *Session pooler* string (IPv4). Direct connections may be IPv6-only and fail on venue Wi-Fi.
5. **pgvector.** 4096-dimension vectors can't use HNSW or IVFFlat indexes (the limit is 2,000 dims). Use exact search (`ORDER BY embedding <=> :q`), which is fine for about 650 items.
6. **SSE.** The browser connects directly to FastAPI (CORS), not through Next.js route handlers, which buffer. EventSource can't send custom headers, which is fine because there is no auth today.
7. **Offsets.** Span offsets are Python string indices. The data contains only BMP characters (no emoji), so these equal JavaScript string indices.
8. **Pydantic `from`.** `RawEmail.from` is a Python keyword. Use `Field(alias="from")` with `populate_by_name=True`, and serialise by alias.
9. **n8n Cloud can't reach localhost.** Use `cloudflared tunnel --url http://localhost:8000` (a free quick tunnel) or run n8n locally.
10. **Time.** Store UTC. Compute `days_left` in Europe/Berlin. `due_at = received_at + relativedelta(months=1)`.

---

## 8. Synthetic data and ground truth

Track A builds this; Track B mirrors the hero items in its mocks.

### 8.1 Rules

- **100% synthetic.**
  - Emails use only reserved domains: `example.org`, `example.net` and `example.com` for customers, `kesselberg-home.example` for the company, `paketdienst.example` for the carrier.
  - IP addresses come only from the documentation ranges 192.0.2.0/24, 198.51.100.0/24 and 203.0.113.0/24.
  - Phone numbers are deliberately invalid (`+49 40 0000 xxxx`).
  - IBANs have a valid checksum but a fake bank code.
- **BMP characters only** (no emoji). German umlauts are fine.
- **Deterministic**: `--seed 42`.

### 8.2 World

- **Company**: Kesselberg Home GmbH (fictional), Hamburg. DPO mailbox: `datenschutz@kesselberg-home.example`.
- **Employees (15)**: customer service (including Jonas Weber and Lea Hoffmann), logistics, finance and marketing. File: `employees.json` with `{employee_id, name, email, role, department}`.
- **Customers (about 80)**: generated with Faker de_DE, plus these designed confusables:

| crm_id | Name | City (district) | Email | Role in the story |
|---|---|---|---|---|
| C-10482 | Anna Schmidt | Hamburg (Altona) | anna.schmidt@example.org | Requester S01 |
| C-20931 | Anna Schmidt | München | a.schmidt.muc@example.net | Confusable: same name |
| C-31007 | Anna Schmitt | Köln | anna.schmitt@example.com | Confusable: spelling |
| C-11250 | Andreas Schmidt | Hamburg | andreas.schmidt@example.com | Confusable: "A. Schmidt" |

- **12 eval subjects**, S01–S12 (S01 is Anna). At least 5 of the others get a confusable: the same name in another city, or a diacritics variant such as Yılmaz / Yilmaz.
- **Approximate volumes**: CRM 80, orders 180, emails 200, tickets 60, chat 60, call notes 20, newsletter subscribers 50. That makes about 650 items.

### 8.3 Files in `backend/data/`

| File | Content |
|---|---|
| `demo/company.yaml` | Controller name, a fictional address, the DPO contact and the supervisory authority (HmbBfDI) |
| `demo/ropa.yaml` | Processing activities (§8.6) |
| `demo/employees.json`, `demo/crm_customers.json`, `demo/orders.json`, `demo/emails.json`, `demo/tickets.json`, `demo/chat.json`, `demo/calls.json`, `demo/newsletter.json` | Raw source records |
| `demo/items.jsonl` | Canonical items (§8.4): what the app searches |
| `demo/dsar_requests.json` | One request email per eval subject (S01 is H1) |
| `eval/labels.json` | Ground truth (§8.7) |

### 8.4 Canonical item text

There is one renderer per source in `app/sources/render.py`. The generator and the app call the same function.

`Item = {item_id, source, external_id, timestamp, title, text, metadata}`, where `item_id = f"{source}_{external_id}"`. Examples: `email_E0107`, `crm_C-10482`, `order_A-77812`, `ticket_T-5531`, `chat_M0042`, `call_K0007`, `newsletter_N0003`.

```
email:      From: {from}\nTo: {to}\n[Cc: {cc}\n]Date: {YYYY-MM-DD HH:MM}\nSubject: {subject}\n\n{body}
crm:        Customer record {id}\nName: {first} {last}\nEmail: {email}\nPhone: {phone}\nAddress: {street}, {zip} {city} ({district})\nCustomer since: {date}\nNewsletter: {yes|no}[\nInternal note: {note}]
order:      Order {id} · {date}\nCustomer: {customer_id} ({first} {last})\nItems: {qty}x {product} ({price} EUR); ...\nTotal: {total} EUR · Payment: {method}[ · IBAN ending {last4}]\nShipping address: {street}, {zip} {city}\nStatus: {status}
ticket:     Ticket {id} · {channel} · opened {date}\nCustomer: {customer_id|unknown}\nSubject: {subject}\n\n[{YYYY-MM-DD HH:MM}] {author} ({role}): {text}\n...
chat:       #{channel} · {YYYY-MM-DD HH:MM} · {author}\n{text}
call:       Call note {id} · {YYYY-MM-DD HH:MM} · Agent: {agent}\nCaller: {phone}\n{text}
newsletter: Newsletter subscriber {id}\nEmail: {email}\nOpt-in: {ts} from IP {ip}\nDouble opt-in confirmed: {ts}\nEvents: {ts} opened "{campaign}"; ...
```

- **`title`**:
  - email: its subject
  - crm: "Customer record C-…"
  - order: "Order A-…"
  - ticket: its subject
  - chat: "#channel message"
  - call: "Call note K…"
  - newsletter: "Newsletter subscription"
- **`metadata`** holds string values only, for example `thread_id` (email), `customer_id` (order, ticket), `channel` and `author`.

### 8.5 Hero items for S01 (Anna Schmidt)

These must exist, with their core sentences verbatim. They drive the demo.

| ID | item_id | Gold relation | Purpose | Core text |
|---|---|---|---|---|
| H1 | `email_E0001` | subject | The request | From `Anna Schmidt <anna.schmidt@example.org>` to `datenschutz@kesselberg-home.example`, subject "Auskunftsersuchen nach Art. 15 DSGVO". Body: "Sehr geehrte Damen und Herren, hiermit mache ich von meinem Recht auf Auskunft gemäß Art. 15 DSGVO Gebrauch. Bitte teilen Sie mir mit, welche personenbezogenen Daten Sie über mich verarbeiten, und stellen Sie mir eine Kopie dieser Daten zur Verfügung. Meine Kundennummer lautet C-10482. Mit freundlichen Grüßen, Anna Schmidt, Beispielweg 12, 22767 Hamburg" |
| H2 | `crm_C-10482` | subject | Master record including an internal opinion | Internal note: "Schwierige Kundin, Kulanz nur nach Rücksprache mit der Teamleitung." |
| H3 | `order_A-77812`, `order_A-71207`, `order_A-65530`, `order_A-80114` | subject | Order and payment history | A-77812: BlendPro 900 Standmixer, 129,00 EUR, status "Reklamation". A-71207: Wasserkocher Lumo, 39,90. A-65530: Messerset Kiri, 89,00, paid by SEPA with IBAN ending 3000. A-80114: Ersatzdichtung BlendPro, 9,90 |
| H4 | `chat_M0042` | mentions_subject | **No identifiers**, so only the search agent finds it | #kundenservice, author Jonas Weber: "Kann bitte jemand nochmal nach der Blender-Dame aus Altona schauen? Die schreibt jetzt zum dritten Mal wegen dem kaputten Mixer." |
| H5 | `ticket_T-5531` | subject | Support history; employee names become role labels | Subject "Standmixer BlendPro 900 defekt", customer C-10482. Customer: "Der Mixer macht seit gestern ein lautes Geräusch und riecht verbrannt. Bestellung A-77812." Jonas Weber (Kundenservice): "Guten Tag Frau Schmidt, das tut uns leid. Bitte senden Sie uns ein Foto des Geräts." Lea Hoffmann (Kundenservice): "Ein Ersatzgerät ist unterwegs." |
| H6a | `email_E0101` | subject | Start of a thread (her own email) | Thread `TH-0088`, from anna.schmidt@example.org: "Wo bleibt mein Ersatzgerät? Bestellung A-77812." |
| H6b | `email_E0102` | mentions_subject | **A thread reply with no identifiers**, found by thread expansion | Thread `TH-0088`, from logistik@ to kundenservice@: "Ersatzgerät ist heute raus. Die erste Sendung kam zurück, weil die Hausnummer fehlte - Adresse im Shop korrigiert." |
| H7 | `email_E0107` | subject | The neighbour's name and address get redacted | "Sendung zu Auftrag A-80114 wurde beim Nachbarn Klaus Becker (Beispielweg 14, 22767 Hamburg) abgegeben." Full text in §10.5 |
| H8 | `email_E0115` | mentions_subject | Refund batch: the 19 other customers get redacted (Art. 15(4)) | From finance, subject "Erstattungen KW 43": 20 lines of the form "C-xxxxx · First Last · A-xxxxx · amount EUR", one of them "C-10482 · Anna Schmidt · A-77812 · 129,00 EUR" |
| H9 | `newsletter_N0003` | subject | Proof of consent, including an IP address | anna.schmidt@example.org, opt-in from IP 192.0.2.44, double opt-in confirmed, 3 campaign events |
| H10 | `call_K0007` | subject | The husband's first name gets redacted | Caller +49 40 0000 1234: "Kundin C-10482 fragt nach der Ersatzdichtung. Falls sie nicht da ist, nimmt ihr Mann Markus das Paket an." |
| H11 | `email_E0131`, plus `crm_C-20931` and `order_A-77990` | other_person | **The other Anna Schmidt.** The keyword baseline wrongly includes these | From a.schmidt.muc@example.net: "Hallo, meine Bestellung A-77990 (Wasserkocher Lumo) ist immer noch nicht angekommen. Viele Grüße, Anna Schmidt, München" |
| H12 | `chat_M0057` | mentions_subject | A marketing export with other customers' emails, which get redacted | #marketing: "Segment 'Top-Kundinnen Hamburg' für die Winter-Kampagne exportiert: anna.schmidt@example.org, j.krause@example.com, m.okafor@example.net, l.nguyen@example.org" |
| H13 | `email_E0140` | other_person | A precision trap for the agent | From andreas.schmidt@example.com, signed "A. Schmidt, Hamburg", complaining about a Messerset Kiri |

**Generator constraints:**
- Anna is the only customer in Altona with a BlendPro complaint.
- No other item mentions "Blender-Dame".
- The München Anna has at least 3 items containing "Anna Schmidt".
- Every subject from S02 to S12 has at least one description-only mention: no name and no identifier, only findable by the agent.

### 8.6 RoPA (`ropa.yaml`)

This is the only source of the facts for Art. 15(1)(a)–(d), (g) and (h).

```yaml
controller:
  name: Kesselberg Home GmbH
  address: Beispielallee 1, 22765 Hamburg          # fictional
  dpo_email: datenschutz@kesselberg-home.example
  supervisory_authority: "Der Hamburgische Beauftragte für Datenschutz und Informationsfreiheit (HmbBfDI)"
activities:
  - id: PA-01
    name: Kundenkonto & Stammdaten
    purpose: Verwaltung des Kundenkontos und Durchführung des Kaufvertrags
    legal_basis: Art. 6 Abs. 1 lit. b DSGVO
    categories: [identity, contact, address]
    recipients:
      - {name: "Hosting-Dienstleister (EU)", role: Auftragsverarbeiter, country: DE, safeguard: null}
    retention: 3 Jahre nach der letzten Bestellung (regelmäßige Verjährung, § 195 BGB)
    source: Angaben der betroffenen Person
    automated_decision: null
  # PA-02 Bestellabwicklung & Versand [order_history, payment, address]: recipients DHL Group (Versand, DE),
  #       Stripe Payments Europe Ltd. (Zahlungsabwicklung, IE); retention: see PA-06
  # PA-03 Kundenservice [support_case, communication, voice_call]: recipient "Ticket-System-Anbieter" (US),
  #       safeguard "EU-Standardvertragsklauseln (Art. 46 Abs. 2 lit. c DSGVO)"; retention 3 Jahre
  # PA-04 Newsletter [marketing_consent, technical_identifiers]: Art. 6 Abs. 1 lit. a DSGVO (Einwilligung);
  #       recipient "Newsletter-Dienstleister (EU)"; retention bis zum Widerruf + 3 Jahre Nachweis
  # PA-05 Betrugsprävention [payment]: Art. 6 Abs. 1 lit. f DSGVO; automated_decision: "Automatisierte
  #       Risikobewertung durch den Zahlungsdienstleister; keine ausschließlich automatisierte Entscheidung
  #       mit rechtlicher Wirkung (Art. 22 DSGVO); manuelle Prüfung bei Auffälligkeiten."
  # PA-06 Buchhaltung & steuerliche Aufbewahrung [payment, order_history]: Art. 6 Abs. 1 lit. c DSGVO
  #       i.V.m. § 147 AO, § 257 HGB; retention 8 bis 10 Jahre je nach Unterlage
  # PA-07 Interne Kommunikation & Qualitätssicherung [internal_note, communication]: Art. 6 Abs. 1 lit. f DSGVO;
  #       retention 2 Jahre
```

Write all 7 activities out in full YAML. The comments above are the spec for PA-02 to PA-07.

### 8.7 Ground-truth labels (`eval/labels.json`)

```json
{
  "subjects": [
    {
      "subject_id": "S01",
      "person_ids": ["P-C-10482"],
      "crm_ids": ["C-10482"],
      "request_item_id": "email_E0001",
      "gold_items": [
        {"item_id": "crm_C-10482", "relation": "subject"},
        {"item_id": "chat_M0042", "relation": "mentions_subject"}
      ],
      "confusable_items": ["email_E0131", "crm_C-20931", "order_A-77990", "email_E0140"]
    }
  ],
  "spans": {
    "email_E0107": [
      {"start": 115, "end": 122, "text": "A-80114", "kind": "other_identifier", "owner": "P-C-10482"},
      {"start": 143, "end": 150, "text": "A-80114", "kind": "other_identifier", "owner": "P-C-10482"},
      {"start": 171, "end": 183, "text": "Klaus Becker", "kind": "third_party_person", "owner": "P-X-0007"},
      {"start": 185, "end": 214, "text": "Beispielweg 14, 22767 Hamburg", "kind": "address", "owner": "P-X-0007"}
    ]
  }
}
```

- Every personal-data value the generator inserts gets a span with an `owner` (a person ID: `P-…` for people, `E-…` for employees) and a `kind` (from §10, excluding `subject_data`).
- For subject S, a span is **third-party** exactly when its `owner` is not in S's `person_ids`.
- Labels are produced by locating each inserted value in the rendered canonical text, including every occurrence. Tests assert `text[start:end] == span.text`.

---

## 9. Agent pipeline (Track A)

### 9.0 Orchestration

- `run_pipeline(case_id, run_id, bus)` in `app/pipeline/orchestrator.py` is a plain async state machine. The only open-ended agent loop is the search agent, and it is bounded (ADR-04).
- **Case status**: `new → verified → running → review → approved → sent`, or `failed` on a crash. After `verify`, the case moves to `review`.
- **Every step**:
  - emits `step_started`, its domain events, `metrics` and `step_completed`;
  - writes `AuditEvent`s;
  - has its LLM usage recorded by the ledger.
- Emit a `metrics` event at least once per second during `classify` and `redact`.
- Step labels, sent in `step_started.label`:

| Step | Label |
|---|---|
| intake | "Reading the request" |
| resolve | "Identifying the requester" |
| search | "Searching all systems" |
| classify | "Checking every record" |
| redact | "Protecting third parties" |
| compose | "Drafting the Art. 15 response" |
| verify | "Quality and leak checks" |

### 9.1 Intake (`intake.py`), at case creation

- The agent model produces a `RequestProfile` (JSON schema). Fields are copied verbatim and never invented.
- `identity_hint`: if the sender email exactly matches a CRM email, set it to "Sender address matches customer account C-10482". Otherwise it is null.
- If the LLM call fails, create the case anyway with `request_profile = null`, and retry intake when the run starts.

### 9.2 Resolve (`resolve.py`)

1. **Score the CRM candidates**:
   - email exact match: 1.0
   - customer ID exact: 0.95
   - phone digits exact: 0.8
   - fuzzy name (rapidfuzz `token_sort_ratio` ≥ 90) plus the same city: 0.5
   - name only: 0.3
2. **Decide**: if exactly one candidate scores ≥ 0.8, it is resolved. Otherwise the LLM adjudicates (prompt in §9.10) and returns `crm_ids` with a rationale.
3. **Expand identifiers from linked records**:
   - names (the full name, plus "Frau/Herr {Last}" as a weak identifier: used in the sweep, never decisive on its own)
   - emails, phones, address and customer IDs
   - order IDs (orders with the same customer_id) and ticket IDs (tickets with the same customer_id)
   - the newsletter subscriber ID and opt-in IPs (matched by email)
4. **Confusables** are other CRM customers with a name similarity of 85 or more, or the same last name and first initial. Give each a `reason`, e.g. "Same name, different city (München) and email".

Emit a `confusable_excluded` event for each confusable. This is a wow moment in the demo.

### 9.3 Search (`search.py`, `tools.py`)

1. **Identifier sweep** (deterministic):
   - For every identifier, run a case-insensitive substring search over `items.text`. Phones are digit-normalised.
   - Add `identifier` to `found_by`.
   - Weak name hits are let in; classification decides on them.
   - Emit the sweep as a `tool_call` with `tool: "identifier_sweep"`.
2. **Thread expansion**: every email in the candidate set pulls in all emails with the same `thread_id`. Add `thread` to `found_by`, and emit `tool: "thread_expansion"`.
3. **Search agent**: the agent model with tools. At most `SEARCH_MAX_TOOL_CALLS=8` calls, over at most 5 turns.
   - **Tools** (OpenAI tool schemas):
     - `search_items(query: string, mode: "keyword"|"semantic", sources?: SourceType[], limit?: int ≤ 10)` returns `[{item_id, source, title, snippet, score}]`
     - `get_item(item_id: string)` returns `{item_id, source, title, text}` (text capped at 2,000 chars)
     - `finish(reason: string)`
   - **The agent receives**:
     - a subject summary: name, district/city, products ordered, ticket subjects, order IDs;
     - the confusables, with an instruction not to chase them;
     - the count and titles of items already found (up to 40);
     - an instruction to look for indirect references: descriptions, first names, nicknames, product plus place, replies.
   - **Events**: every tool call emits a `tool_call` event with `tool`, `args`, `result_count` and `duration_ms`.
   - **What gets added** (with `agent_search` added to `found_by`; classification then decides relevance):
     - items returned by `search_items` that pass the threshold: semantic cosine ≥ 0.45; any keyword hit;
     - every item fetched with `get_item`.
4. **Candidates** = the deduplicated union of all of the above, capped at `MAX_CANDIDATES=200`.

### 9.4 Classify (`classify.py`)

- One LLM call per candidate, with concurrency `LLM_CONCURRENCY=16`. Output: `{relation, confidence, categories[], processing_activity_id, rationale (≤ 25 words), evidence_quote (≤ 20 words, verbatim)}`.
- `evidence_verified` is true when the quote, normalised for whitespace and case, is a substring of the item text.
- `included` = relation is `subject` or `mentions_subject`, and confidence ≥ `INCLUDE_THRESHOLD` (0.5).
- `needs_review` = included, and either confidence < `REVIEW_THRESHOLD` (0.8) or the evidence is not verified.
- Emit `item_classified` for each item.

### 9.5 Redact (`redact.py`, `policy.py`): the LLM proposes, the code disposes

For each included item:
1. **Protected set.** None of the requester's identifiers, including name variants, are ever redacted. Their occurrences become `subject_data` spans (`action: keep`, `origin: subject`) so the UI can highlight them.
2. **LLM proposals.** The agent model returns `{spans: [{text, kind}]}` for personal data belonging to anyone else. Each `text` is aligned to offsets: first by exact match, then case-insensitive, then a rapidfuzz `partial_ratio ≥ 92` window. Proposals that can't be aligned are dropped and logged.
3. **Deterministic additions**:
   - regexes for emails, phone numbers, IBANs (with the mod-97 check), and German street + number + 5-digit postcode;
   - a **directory sweep** that finds the names, emails, phones and customer IDs of every other CRM customer and every employee in the text.
4. **Clean-up.** Remove anything that overlaps the protected set. Merge overlaps, preferring the longer span. A name that matches the employee directory gets kind `employee`.
5. **Policy and labels** (in the package language: German / English):

   | Kind | Label |
   |---|---|
   | person name | `[Person 1]`, `[Person 2]`, … (stable numbering per package, by first appearance, ordered by item timestamp then offset) |
   | `email` | `[E-Mail]` / `[Email]` |
   | `phone` | `[Telefon]` / `[Phone]` |
   | `iban` | `[IBAN]` |
   | `address` | `[Adresse]` / `[Address]` |
   | `customer_id` | `[Kundennr.]` / `[Customer no.]` |
   | `other_identifier` | `[geschwärzt]` / `[redacted]` |

   `employee` follows `Settings.employee_names`:
   - `role` (the default): `[Mitarbeiter:in Kundenservice]` / `[Staff · Customer service]`;
   - `keep`: no span;
   - `redact`: `[Mitarbeiter:in]`.
6. **Output.** `redacted_text` is the text with every `redact` span replaced. Emit `redaction` events.

### 9.6 Compose (`compose.py`)

- **`data_copy`**: included findings grouped by their **primary** (first) category, in this order: identity, contact, address, order_history, payment, support_case, communication, internal_note, voice_call, marketing_consent, technical_identifiers, other. Each entry's `excerpt_redacted` is the full `redacted_text`, capped at 4,000 chars.
- **`art15`**, built from the RoPA activities that the included findings reference:
  - purposes and legal bases;
  - categories with counts (all categories, not only the primary ones);
  - recipients **by name** (C-154/21);
  - retention per activity;
  - sources;
  - automated decisions: the PA-05 text if PA-05 is referenced, otherwise "Keine automatisierte Entscheidungsfindung im Sinne von Art. 22 DSGVO.";
  - transfers: for activities with recipients outside the EU, the safeguard text.
- **`rights`** (e) and **`complaint`** (f) come from static templates (`app/legal/templates_{de,en}.md`). They cover Art. 16, 17, 18, 20, 21 and 77, and name the supervisory authority from `company.yaml`.
- **The letter** is a template plus one LLM summary paragraph of at most 120 words, built only from counts and category labels, with no names of other people.
  - The salutation is neutral: "Guten Tag {Vorname Nachname}," / "Dear {First Last},".
  - It includes the Art. 15(4) redaction notice.
  - Produce `letter` (in the request language) and `letter_en` (an English preview).

### 9.7 Verify / QA (`verify.py`)

| Check | Rule | Status |
|---|---|---|
| `leak_check` | Scan the letter and every `excerpt_redacted` for: (a) every other CRM customer's email, phone (digits), customer ID and full name. **Skip names identical to the requester's name**; same-name people are checked through their other identifiers. (b) Employee names and emails, unless the policy is `keep`. (c) The text of every `redact` span. Any hit means `fail`, with the list of hits | pass / fail |
| `completeness` | All `art15` fields are non-empty, and `data_copy` is non-empty | pass / fail |
| `deadline` | now < `due_at`; warn if 7 days or fewer are left | pass / warn / fail |
| `review_resolved` | The number of included findings still marked `needs_review` | pass (0) / warn (> 0) |
| `judge` (COULD) | gpt-oss-120b reviews the redacted package and returns `{score 1-5, issues[]}`. A score of 4 or more passes; lower is a warning | pass / warn / skipped |

`qa.passed` is true when no check is `fail`. Approving requires `qa.passed`; warnings also need `override_warnings: true`.

### 9.8 Review, approve and audit

- Overrides (`PATCH` on a finding or span) set `reviewer_override = true`, write audit events and mark the package dirty. It is recomposed on the next `GET /package`.
- `POST /approve`:
  - sets the status to `approved` and writes the audit event `approved`;
  - if `N8N_OUTBOUND_WEBHOOK_URL` is set, POSTs `{event: "package_approved", case_id, requester_name, requester_email, due_at, export_url}`;
  - the POST is non-blocking: a failure is logged, not fatal.

### 9.9 LLM client rules (`app/llm/client.py`)

- **Client**: `AsyncOpenAI(base_url=NEBIUS_BASE_URL, api_key=NEBIUS_API_KEY)`, temperature 0.
- **`max_tokens` per step**: intake 600, classify 300, spans 600, summary 400, agent 800.
- **`chat_json(step, model, messages, schema)`**: uses the mode set in `LLM_JSON_MODE`, strips reasoning, then parses and validates. On failure it makes one repair retry, sending the error and asking for corrected JSON.
- **`chat_tools(step, model, messages, tools)`**: native tool calls, or the JSON-action fallback, depending on `LLM_TOOLS`.
- **`embed(texts)`**: batches of 32.
- **Retries**: tenacity with exponential backoff from 1 to 8 s, at most 3 attempts, on 429, 5xx and timeouts. The timeout is 60 s.
- **Ledger**: every call writes an `llm_calls` row `{run_id, step, model, tokens_in, tokens_out, latency_ms, cost_usd, cached}`. Cost comes from `PRICING_JSON`.
- **Cache**: `LLM_CACHE=off|read|readwrite`. The key is the sha256 of the model, messages and params. Files live in `backend/.cache/llm/` (gitignored).

### 9.10 Prompt skeletons

These live in `app/pipeline/prompts/*.md`. Keep them short: rules as bullets, output as JSON only.

- **intake**: "Extract fields from a data-subject request email received by {company}. Copy values exactly; never invent. request_types: access = Auskunft/Art. 15/copy of my data; erasure = Löschung/Art. 17; rectification = Berichtigung/Art. 16; portability = Datenübertragbarkeit/Art. 20; objection = Widerspruch/Art. 21. language = language of the body. summary = one English sentence."
- **resolve_adjudicate**: "Which customer record(s) belong to the requester? Exact email and customer number beat names. Two people can share a name: a different city, email or customer number means a different person. Return {crm_ids, rationale}."
- **search_agent**: "You are the search agent of a GDPR access-request system. Find records about {name} that the identifier sweep missed: descriptions ('the blender lady from Altona'), first names, nicknames, product + place, thread replies, internal notes. Known facts: {district/city, products, order ids, ticket subjects}. Do NOT pursue these other people: {confusables}. Already found: {n} items ({titles}). Use search_items / get_item, at most {max} calls, then call finish. Write queries in German and English."
- **classify**: "Decide how one company record relates to the requester of a GDPR Art. 15 request. Requester: {name}, identifiers {...}. Other people who must not be confused with the requester: {confusables with distinguishing identifiers}. Processing activities: {id - name - categories}. subject = about the requester; mentions_subject = mainly about something else but contains the requester's personal data; other_person = about someone else (including same name with contradicting email, city or customer no.); unrelated. Opinions and internal notes about the requester ARE personal data. A matching name alone is not enough. evidence_quote: copy at most 20 words verbatim. Return JSON."
- **spans**: "List all personal data in the record that belongs to anyone OTHER than the requester. Requester identifiers (never list): {...}. Company staff directory: {name -> role}. Kinds: third_party_person, employee, email, phone, iban, address, customer_id, other_identifier. Copy each value exactly as written. Return {spans: [{text, kind}]}."
- **letter_summary**: "Write one friendly paragraph (max 120 words) in {language} for a GDPR access response summarising which kinds of data the company holds and from which areas, using only these facts: {category counts}. No names, no legal advice."
- **judge**: "Review this redacted draft response to a GDPR access request. Check: elements (a)-(h) present and consistent, no visible third-party personal data, clear language, no legal advice. Return {score: 1-5, issues: [...]}."

---

## 10. API contract (frozen at 09:30)

### 10.1 Conventions

- **Base URL**: `http://localhost:8000` (`NEXT_PUBLIC_API_BASE_URL` on the frontend).
- **Format**: JSON with `snake_case` keys. Times are ISO-8601 UTC strings. IDs are strings.
- **Errors**: HTTP 4xx/5xx with `{"error": {"code": "...", "message": "..."}}`. The codes are `not_found`, `identity_not_verified`, `run_in_progress`, `qa_failed`, `validation_error` and `llm_error`.
- **CORS**: allow `CORS_ORIGINS` (default `http://localhost:3000`). There is no auth today.
- **Mirroring**: backend `app/schemas.py` and frontend `lib/types.ts` both mirror this section exactly. Changes follow the protocol in §14.5.

### 10.2 Types

TypeScript. The Pydantic models mirror these 1:1.

```ts
// lib/types.ts (frontend) == app/schemas.py (backend). Source: PRD §10.2. Do not rename fields.

export type CaseStatus = "new" | "verified" | "running" | "review" | "approved" | "sent" | "failed";
export type RequestType = "access" | "erasure" | "rectification" | "portability" | "objection" | "other";
export type Language = "de" | "en";
export type SourceType = "email" | "crm" | "order" | "ticket" | "chat" | "call" | "newsletter";
export type Relation = "subject" | "mentions_subject" | "other_person" | "unrelated";
export type Category =
  | "identity" | "contact" | "address" | "order_history" | "payment" | "communication"
  | "support_case" | "marketing_consent" | "technical_identifiers" | "internal_note"
  | "voice_call" | "other";
export type SpanKind =
  | "subject_data" | "third_party_person" | "employee" | "email" | "phone"
  | "iban" | "address" | "customer_id" | "other_identifier";
export type SpanAction = "redact" | "keep";
export type SpanOrigin = "subject" | "llm" | "regex" | "directory" | "reviewer";
export type StepId = "intake" | "resolve" | "search" | "classify" | "redact" | "compose" | "verify";
export type FoundBy = "identifier" | "thread" | "agent_search";
export type QACheckId = "leak_check" | "completeness" | "deadline" | "review_resolved" | "judge";
export type QAStatus = "pass" | "warn" | "fail" | "skipped";
export type BenchmarkSystemId = "auskunft" | "auskunft_no_agent" | "keyword_presidio" | "closed_model" | "open_large";

export interface Health {
  status: "ok";
  pipeline_mode: "real" | "stub";   // "stub" = scripted dev run, UI shows a STUB badge
  provider: string;                 // "Nebius Token Factory"
  models: { agent: string; embed: string; judge: string | null };
  endpoint_label: string;           // e.g. "serverless" or "dedicated · eu-north1"
  data_residency: string;           // honest label from config, e.g. "Global (serverless)"
  zdr_enabled: boolean;             // mirrors the console setting
}

export interface RawEmail { from: string; to: string; subject: string; body: string; date: string }

export interface RequestProfile {
  requester_name: string;
  emails: string[];
  phones: string[];
  postal_address: string | null;
  customer_ids: string[];
  order_ids: string[];
  request_types: RequestType[];
  language: Language;
  summary: string;                  // one English sentence
}

export interface Identifier {
  kind: "name" | "email" | "phone" | "customer_id" | "order_id" | "ticket_id" | "subscriber_id" | "ip" | "address";
  value: string;
  source: string;                   // item_id it came from, e.g. "crm_C-10482"
}

export interface Confusable { crm_id: string; name: string; city: string; reason: string }

export interface SubjectProfile {
  crm_ids: string[];
  display_name: string;
  city: string | null;
  identifiers: Identifier[];
  confusables: Confusable[];
  resolution_rationale: string;
}

export interface CaseStats { items_included: number; needs_review: number; redactions: number }

export interface CaseSummary {
  id: string;
  status: CaseStatus;
  requester_name: string;
  requester_email: string;
  request_types: RequestType[];
  language: Language;
  received_at: string;
  due_at: string;
  days_left: number;
  identity_verified: boolean;
  latest_run_id: string | null;
  stats: CaseStats | null;
}

export interface CaseDetail extends CaseSummary {
  raw_email: RawEmail;
  identity_hint: string | null;
  request_profile: RequestProfile | null;
  subject_profile: SubjectProfile | null;
}

export interface RunMetrics {
  duration_s: number;
  items_scanned: number;            // all items in the company corpus
  candidates: number;
  items_included: number;
  needs_review: number;
  excluded_other_person: number;
  redactions: number;
  llm_calls: number;
  tool_calls: number;
  tokens_in: number;
  tokens_out: number;
  cost_usd: number;
  models: string[];
}

export interface Run {
  id: string;
  case_id: string;
  status: "running" | "completed" | "failed";
  started_at: string;
  finished_at: string | null;
  metrics: RunMetrics | null;
  error: string | null;
}

export interface Finding {
  item_id: string;
  source: SourceType;
  title: string;
  timestamp: string;
  relation: Relation;
  confidence: number;
  included: boolean;
  needs_review: boolean;
  reviewer_override: boolean;
  categories: Category[];
  processing_activity_id: string | null;
  rationale: string;
  evidence_quote: string;
  evidence_verified: boolean;
  found_by: FoundBy[];
  redaction_count: number;
}

export interface Span {
  id: string;                       // "{item_id}.s{n}", unique within a run
  item_id: string;
  start: number;                    // inclusive index into ItemDetail.text
  end: number;                      // exclusive
  text: string;
  kind: SpanKind;
  action: SpanAction;               // subject_data is always "keep"
  replacement: string | null;
  origin: SpanOrigin;
}

export interface ItemDetail {
  item_id: string;
  source: SourceType;
  title: string;
  timestamp: string;
  text: string;
  metadata: Record<string, string>;
  spans: Span[];                    // sorted by start, non-overlapping
  redacted_text: string;
  finding: Finding | null;          // null if the item was not a candidate
}

export interface LetterContent { subject: string; salutation: string; body_markdown: string; closing: string }

export interface Art15Info {
  confirmation: string;
  purposes: { activity_id: string; name: string; purpose: string; legal_basis: string }[];
  categories: { category: Category; label: string; item_count: number }[];
  recipients: { name: string; role: string; country: string; safeguard: string | null }[];
  retention: { activity_id: string; name: string; period: string }[];
  rights: string;
  complaint: string;
  sources: string[];
  automated_decisions: string;
  transfers: string | null;
}

export interface DataCopyEntry { item_id: string; source: SourceType; title: string; timestamp: string; excerpt_redacted: string }
export interface DataCopySection { category: Category; label: string; entries: DataCopyEntry[] }

export interface QACheck { id: QACheckId; label: string; status: QAStatus; detail: string }
export interface QAReport { passed: boolean; checks: QACheck[] }

export interface Package {
  case_id: string;
  run_id: string;
  language: Language;
  generated_at: string;
  letter: LetterContent;
  letter_en: LetterContent | null;  // English preview for judges
  art15: Art15Info;
  data_copy: DataCopySection[];
  redaction_log: { item_id: string; span_id: string; kind: SpanKind; replacement: string }[];
  qa: QAReport;
}

export interface AuditEvent {
  id: string;
  ts: string;
  case_id: string;
  run_id: string | null;
  actor: "system" | "agent" | "reviewer";
  action: string;                   // case_created, identity_verified, run_started, step_completed, tool_call,
                                    // finding_override, span_override, package_generated, approved, webhook_sent
  detail: string;
  model: string | null;
  tokens: number | null;
  cost_usd: number | null;
}

export interface BenchmarkSystem {
  id: BenchmarkSystemId;
  label: string;
  model: string | null;
  provider: string | null;
  item_recall: number;
  item_precision: number;
  item_f1: number;
  wrong_person_items: number;
  redaction_recall: number;
  redaction_precision: number;
  redaction_f1: number;
  leaks: number;
  over_redactions: number;
  latency_p50_s: number;
  cost_per_request_usd: number;
  notes: string | null;
}

export interface BenchmarkResult {
  generated_at: string;
  measured: boolean;                // false = illustrative fixture. Never show on stage.
  dataset: { subjects: number; items: number; gold_items: number; gold_third_party_spans: number };
  systems: BenchmarkSystem[];
}

export interface EventBase { seq: number; ts: string; run_id: string }
export type RunEvent = EventBase & (
  | { type: "run_started"; case_id: string }
  | { type: "step_started"; step: StepId; label: string }
  | { type: "step_completed"; step: StepId; summary: string; duration_ms: number }
  | { type: "tool_call"; step: StepId; tool: string; args: Record<string, unknown>; result_count: number; duration_ms: number }
  | { type: "confusable_excluded"; crm_id: string; name: string; city: string; reason: string }
  | { type: "item_classified"; item_id: string; source: SourceType; title: string; relation: Relation; included: boolean; confidence: number }
  | { type: "redaction"; item_id: string; kind: SpanKind; replacement: string }
  | { type: "metrics"; metrics: Partial<RunMetrics> }
  | { type: "log"; level: "info" | "warn"; message: string }
  | { type: "run_completed"; metrics: RunMetrics }
  | { type: "run_failed"; error: string }
);

export interface GoldenRun {
  version: 1;
  exported_at: string;
  health: Health;
  cases: CaseSummary[];             // inbox at export time
  case: CaseDetail;
  run: Run;
  events: (RunEvent & { offset_ms: number })[];
  findings: Finding[];
  items: ItemDetail[];              // every candidate item
  package: Package;
  audit: AuditEvent[];
  benchmark: BenchmarkResult | null;
}

export interface Settings { employee_names: "role" | "keep" | "redact"; review_threshold: number }

export interface CreateCaseRequest { from: string; to?: string; subject: string; body: string; date?: string }
export interface VerifyRequest { verified: boolean; method: string }   // e.g. "sender_email_matches_account"
export interface FindingPatch { included?: boolean; needs_review?: false }
export interface SpanPatch { action: SpanAction }
export interface ApproveRequest { reviewer: string; note?: string; override_warnings?: boolean }
export interface ApiError { error: { code: string; message: string } }
```

### 10.3 Endpoints

| Method and path | Request | Response | Notes |
|---|---|---|---|
| GET `/api/health` | none | `Health` | |
| GET `/api/cases` | none | `CaseSummary[]` | Sorted by `received_at`, newest first. Excludes eval cases |
| POST `/api/cases` | `CreateCaseRequest` | `CaseDetail` | Runs intake |
| POST `/api/intake/email` | `CreateCaseRequest` | `CaseDetail` | The n8n entry point; same behaviour as above |
| GET `/api/cases/{case_id}` | none | `CaseDetail` | |
| POST `/api/cases/{case_id}/verify` | `VerifyRequest` | `CaseDetail` | Status becomes `verified` |
| POST `/api/cases/{case_id}/runs` | none | `{ "run_id": string }` (202) | 409 `identity_not_verified` or `run_in_progress` |
| GET `/api/runs/{run_id}` | none | `Run` | |
| GET `/api/runs/{run_id}/events?from_seq=0` | none | SSE stream of `RunEvent` | Replays persisted events with `seq > from_seq`, then streams live. Closes after `run_completed` or `run_failed` |
| GET `/api/runs/{run_id}/export` | none | `GoldenRun` | For replay mode |
| GET `/api/cases/{case_id}/findings` | optional `?run_id=` | `Finding[]` | Latest run by default |
| GET `/api/cases/{case_id}/items/{item_id}` | none | `ItemDetail` | Spans and finding from the latest run |
| PATCH `/api/cases/{case_id}/findings/{item_id}` | `FindingPatch` | `Finding` | Reviewer override |
| PATCH `/api/cases/{case_id}/spans/{span_id}` | `SpanPatch` | `Span` | Reviewer override |
| GET `/api/cases/{case_id}/package` | none | `Package` | Recomposed if dirty |
| POST `/api/cases/{case_id}/approve` | `ApproveRequest` | `CaseDetail` | 409 `qa_failed` |
| GET `/api/cases/{case_id}/export.json` | none | `Package` as an attachment | `Content-Disposition: attachment` |
| GET `/api/cases/{case_id}/audit` | none | `AuditEvent[]` | Ascending `ts` |
| GET `/api/benchmark` | none | `BenchmarkResult` | 404 `not_found` before the first eval run |
| POST `/api/demo/simulate-email` | `{ "subject_id"?: string }` (default "S01") | `CaseDetail` | Creates the case from `dsar_requests.json` with `received_at` = now |
| POST `/api/demo/reset` | none | `{ "ok": true }` | Deletes cases, runs, findings, spans and audit; keeps items; re-seeds §10.6 |
| GET `/api/settings` (COULD) | none | `Settings` | |
| PUT `/api/settings` (COULD) | `Settings` | `Settings` | |

### 10.4 SSE format

```
id: 17
data: {"seq":17,"ts":"2026-12-02T13:05:11.120Z","run_id":"run_8f2a1c3e","type":"tool_call","step":"search","tool":"search_items","args":{"query":"Blender Altona Mixer","mode":"semantic"},"result_count":3,"duration_ms":412}

```

- Events use the default `message` event. The frontend uses `onmessage` and switches on `type`.
- Send the comment line `: keep-alive` every 15 s.
- `tool` values: the deterministic `identifier_sweep` and `thread_expansion`, plus the agent tools `search_items`, `get_item` and `finish`.

### 10.5 Examples

**CaseDetail** (Anna, after intake, before the run):

```json
{
  "id": "case_0004",
  "status": "new",
  "requester_name": "Anna Schmidt",
  "requester_email": "anna.schmidt@example.org",
  "request_types": ["access"],
  "language": "de",
  "received_at": "2026-12-02T12:58:03Z",
  "due_at": "2027-01-02T12:58:03Z",
  "days_left": 31,
  "identity_verified": false,
  "latest_run_id": null,
  "stats": null,
  "raw_email": {
    "from": "Anna Schmidt <anna.schmidt@example.org>",
    "to": "datenschutz@kesselberg-home.example",
    "subject": "Auskunftsersuchen nach Art. 15 DSGVO",
    "body": "Sehr geehrte Damen und Herren, hiermit mache ich von meinem Recht auf Auskunft gemäß Art. 15 DSGVO Gebrauch. ...",
    "date": "2026-12-02T12:58:03Z"
  },
  "identity_hint": "Sender address matches customer account C-10482",
  "request_profile": {
    "requester_name": "Anna Schmidt",
    "emails": ["anna.schmidt@example.org"],
    "phones": [],
    "postal_address": "Beispielweg 12, 22767 Hamburg",
    "customer_ids": ["C-10482"],
    "order_ids": [],
    "request_types": ["access"],
    "language": "de",
    "summary": "Customer requests access to and a copy of her personal data under Art. 15 GDPR."
  },
  "subject_profile": null
}
```

**ItemDetail for H7.** The offsets are exact: check with `text[start:end]`.

```json
{
  "item_id": "email_E0107",
  "source": "email",
  "title": "Zustellung A-80114",
  "timestamp": "2026-10-08T14:12:00Z",
  "text": "From: tracking@paketdienst.example\nTo: logistik@kesselberg-home.example\nDate: 2026-10-08 14:12\nSubject: Zustellung A-80114\n\nSendung zu Auftrag A-80114 wurde beim Nachbarn Klaus Becker (Beispielweg 14, 22767 Hamburg) abgegeben.",
  "metadata": {"thread_id": "TH-0091", "mailbox": "logistik"},
  "spans": [
    {"id": "email_E0107.s1", "item_id": "email_E0107", "start": 115, "end": 122, "text": "A-80114", "kind": "subject_data", "action": "keep", "replacement": null, "origin": "subject"},
    {"id": "email_E0107.s2", "item_id": "email_E0107", "start": 143, "end": 150, "text": "A-80114", "kind": "subject_data", "action": "keep", "replacement": null, "origin": "subject"},
    {"id": "email_E0107.s3", "item_id": "email_E0107", "start": 171, "end": 183, "text": "Klaus Becker", "kind": "third_party_person", "action": "redact", "replacement": "[Person 1]", "origin": "llm"},
    {"id": "email_E0107.s4", "item_id": "email_E0107", "start": 185, "end": 214, "text": "Beispielweg 14, 22767 Hamburg", "kind": "address", "action": "redact", "replacement": "[Adresse]", "origin": "regex"}
  ],
  "redacted_text": "From: tracking@paketdienst.example\nTo: logistik@kesselberg-home.example\nDate: 2026-10-08 14:12\nSubject: Zustellung A-80114\n\nSendung zu Auftrag A-80114 wurde beim Nachbarn [Person 1] ([Adresse]) abgegeben.",
  "finding": {
    "item_id": "email_E0107",
    "source": "email",
    "title": "Zustellung A-80114",
    "timestamp": "2026-10-08T14:12:00Z",
    "relation": "subject",
    "confidence": 0.95,
    "included": true,
    "needs_review": false,
    "reviewer_override": false,
    "categories": ["order_history", "address"],
    "processing_activity_id": "PA-02",
    "rationale": "Delivery notice for the requester's order A-80114.",
    "evidence_quote": "Sendung zu Auftrag A-80114",
    "evidence_verified": true,
    "found_by": ["identifier"],
    "redaction_count": 2
  }
}
```

**Finding for H4** (found only by the agent):

```json
{
  "item_id": "chat_M0042",
  "source": "chat",
  "title": "#kundenservice message",
  "timestamp": "2026-10-07T09:41:00Z",
  "relation": "mentions_subject",
  "confidence": 0.86,
  "included": true,
  "needs_review": false,
  "reviewer_override": false,
  "categories": ["internal_note", "support_case"],
  "processing_activity_id": "PA-07",
  "rationale": "Internal remark about the Altona customer with the defective BlendPro blender (order A-77812).",
  "evidence_quote": "nach der Blender-Dame aus Altona schauen",
  "evidence_verified": true,
  "found_by": ["agent_search"],
  "redaction_count": 1
}
```

**Event stream** (shape only; the numbers are illustrative):

```json
[
  {"seq": 1, "ts": "2026-12-02T13:05:00.000Z", "run_id": "run_8f2a1c3e", "type": "run_started", "case_id": "case_0004"},
  {"seq": 2, "ts": "2026-12-02T13:05:00.050Z", "run_id": "run_8f2a1c3e", "type": "step_started", "step": "intake", "label": "Reading the request"},
  {"seq": 3, "ts": "2026-12-02T13:05:01.200Z", "run_id": "run_8f2a1c3e", "type": "step_completed", "step": "intake", "summary": "Access request (Art. 15), German, customer no. C-10482", "duration_ms": 1150},
  {"seq": 4, "ts": "2026-12-02T13:05:01.250Z", "run_id": "run_8f2a1c3e", "type": "step_started", "step": "resolve", "label": "Identifying the requester"},
  {"seq": 5, "ts": "2026-12-02T13:05:02.900Z", "run_id": "run_8f2a1c3e", "type": "confusable_excluded", "crm_id": "C-20931", "name": "Anna Schmidt", "city": "München", "reason": "Same name, different email and city"},
  {"seq": 6, "ts": "2026-12-02T13:05:03.000Z", "run_id": "run_8f2a1c3e", "type": "step_completed", "step": "resolve", "summary": "Matched C-10482 · 14 identifiers · 3 look-alikes excluded", "duration_ms": 1750},
  {"seq": 7, "ts": "2026-12-02T13:05:03.050Z", "run_id": "run_8f2a1c3e", "type": "step_started", "step": "search", "label": "Searching all systems"},
  {"seq": 8, "ts": "2026-12-02T13:05:03.300Z", "run_id": "run_8f2a1c3e", "type": "tool_call", "step": "search", "tool": "identifier_sweep", "args": {"identifiers": 14}, "result_count": 31, "duration_ms": 240},
  {"seq": 9, "ts": "2026-12-02T13:05:05.100Z", "run_id": "run_8f2a1c3e", "type": "tool_call", "step": "search", "tool": "search_items", "args": {"query": "Blender Altona Mixer kaputt", "mode": "semantic"}, "result_count": 3, "duration_ms": 410},
  {"seq": 10, "ts": "2026-12-02T13:05:12.000Z", "run_id": "run_8f2a1c3e", "type": "step_completed", "step": "search", "summary": "46 candidates from 7 systems (3 found only by the agent)", "duration_ms": 8950},
  {"seq": 11, "ts": "2026-12-02T13:05:12.050Z", "run_id": "run_8f2a1c3e", "type": "step_started", "step": "classify", "label": "Checking every record"},
  {"seq": 12, "ts": "2026-12-02T13:05:14.400Z", "run_id": "run_8f2a1c3e", "type": "item_classified", "item_id": "email_E0131", "source": "email", "title": "Bestellung A-77990", "relation": "other_person", "included": false, "confidence": 0.93},
  {"seq": 13, "ts": "2026-12-02T13:05:14.500Z", "run_id": "run_8f2a1c3e", "type": "metrics", "metrics": {"candidates": 46, "items_included": 12, "tokens_in": 21400, "cost_usd": 0.0021}},
  {"seq": 14, "ts": "2026-12-02T13:05:31.000Z", "run_id": "run_8f2a1c3e", "type": "redaction", "item_id": "email_E0107", "kind": "third_party_person", "replacement": "[Person 1]"}
]
```

**BenchmarkResult.** This is illustrative only and was not measured (`"measured": false`). Never put these values on a slide.

```json
{
  "generated_at": "2026-12-02T13:40:00Z",
  "measured": false,
  "dataset": {"subjects": 12, "items": 650, "gold_items": 210, "gold_third_party_spans": 380},
  "systems": [
    {"id": "auskunft", "label": "Auskunft (Nemotron 3.5 Lightning)", "model": "nvidia/Nemotron-3_5-Lightning", "provider": "Nebius Token Factory", "item_recall": 0.97, "item_precision": 0.96, "item_f1": 0.965, "wrong_person_items": 0, "redaction_recall": 0.96, "redaction_precision": 0.93, "redaction_f1": 0.945, "leaks": 0, "over_redactions": 2, "latency_p50_s": 58.0, "cost_per_request_usd": 0.008, "notes": null},
    {"id": "auskunft_no_agent", "label": "Without search agent", "model": "nvidia/Nemotron-3_5-Lightning", "provider": "Nebius Token Factory", "item_recall": 0.88, "item_precision": 0.97, "item_f1": 0.923, "wrong_person_items": 0, "redaction_recall": 0.96, "redaction_precision": 0.93, "redaction_f1": 0.945, "leaks": 0, "over_redactions": 2, "latency_p50_s": 41.0, "cost_per_request_usd": 0.006, "notes": "Ablation"},
    {"id": "keyword_presidio", "label": "Keyword search + Presidio", "model": null, "provider": null, "item_recall": 0.71, "item_precision": 0.78, "item_f1": 0.744, "wrong_person_items": 23, "redaction_recall": 0.62, "redaction_precision": 0.55, "redaction_f1": 0.583, "leaks": 141, "over_redactions": 37, "latency_p50_s": 1.2, "cost_per_request_usd": 0.0, "notes": "What a DPO does by hand"}
  ]
}
```

### 10.6 Seeded inbox

After `seed_db` and after `demo/reset`, the inbox holds 3 cases built from S02–S04:
- `received_at` = now − 12 days, status `verified`;
- `received_at` = now − 26 days, status `new` (the deadline pill shows amber or red);
- `received_at` = now − 3 days, status `new`.

Anna's case (S01) is created live, through the simulate button or n8n.

---

## 11. Database schema

Track A owns this. It uses SQLModel and is created at startup.

| Table | Columns |
|---|---|
| `items` | `item_id` PK, `source`, `external_id`, `timestamp`, `title`, `text`, `metadata` JSONB, `embedding` vector(4096) NULL |
| `cases` | `id` PK, `status`, `raw_email` JSONB, `request_profile` JSONB NULL, `subject_profile` JSONB NULL, `identity_hint` NULL, `identity_verified` bool, `verification_method` NULL, `received_at`, `due_at`, `latest_run_id` NULL, `is_eval` bool default false, `created_at`, `updated_at` |
| `runs` | `id` PK, `case_id` FK, `status`, `started_at`, `finished_at`, `metrics` JSONB NULL, `error` NULL, `pipeline_mode` |
| `run_events` | `id` serial PK, `run_id` FK, `seq` int, `type`, `payload` JSONB, `ts`; unique(`run_id`, `seq`) |
| `findings` | PK(`run_id`, `item_id`), `case_id`, `relation`, `confidence`, `included`, `needs_review`, `reviewer_override`, `categories` JSONB, `processing_activity_id`, `rationale`, `evidence_quote`, `evidence_verified`, `found_by` JSONB, `redaction_count` |
| `spans` | PK(`run_id`, `id`), `case_id`, `item_id`, `start`, `end`, `text`, `kind`, `action`, `replacement`, `origin` |
| `packages` | `case_id` PK, `run_id`, `json` JSONB, `dirty` bool, `generated_at` |
| `audit_events` | `id` PK, `case_id`, `run_id` NULL, `ts`, `actor`, `action`, `detail`, `model` NULL, `tokens` NULL, `cost_usd` NULL |
| `llm_calls` | `id` PK, `run_id` NULL, `step`, `model`, `tokens_in`, `tokens_out`, `latency_ms`, `cost_usd`, `cached` bool, `ts` |
| `settings` | `id` = 1 PK, `json` JSONB |

Reference data (CRM customers, employees, orders, tickets, newsletter, RoPA, company) is loaded from `data/demo/*.json|yaml` into memory at startup, by `app/sources/directory.py`.

---

## 12. UI/UX specification (Track B)

Minimal, modern and calm. External UI elements will be dropped in later, so **keep every colour and radius in theme tokens** (`app/globals.css`, shadcn CSS variables) and keep components small and isolated.

### 12.1 Principles

- Legal-grade calm, with one primary action per screen.
- Show the agent's work as a trace, not a chat.
- Every AI claim has evidence one click away.
- The human decision is always visible.

### 12.2 Design tokens

- **Theme**: light only; shadcn base colour **zinc**; white background; surfaces zinc-50.
- **Accent (primary)**: indigo-600 `#4F46E5`. Used for buttons, requester highlights and the focus ring.
- **Semantic colours**: emerald-600 = pass · amber-500 = review / warn · rose-600 = fail / danger.
- **Redaction pill**: `bg-zinc-900 text-white rounded-md px-1.5 py-0.5 text-[11px] font-medium`.
- **Requester data highlight**: `bg-indigo-50 text-indigo-900 underline decoration-indigo-300 underline-offset-2`.
- **Shape**: cards 12px (`rounded-xl`), inputs 8px, borders zinc-200, `shadow-sm` only.
- **Type**:
  - Geist Sans for the UI; Geist Mono for IDs, numbers and tool calls.
  - Title 24/32 semibold, section 16 semibold, body 14, meta 12 in zinc-500.
  - Tabular figures for counters.
- **Layout**: sidebar 240px, content `max-w-[1280px]`, 24–32px padding, 8px grid. Design for 1440×900 (projector); usable down to 1280px.
- **Motion**: framer-motion, 150–250 ms ease-out fades and slides; counters tween over 400 ms; no bounce.
- **Icons**: lucide-react, 16px, stroke 1.75. No emoji.

### 12.3 App shell

- **Route groups**: `app/(app)/layout.tsx` wraps every page in the shell. `app/print/[id]/page.tsx` sits **outside** the group, with no shell.
- **Sidebar**:
  - a text wordmark, "Auskunft";
  - navigation: Requests (`Inbox` icon), Benchmark (`Gauge`), Pricing (`CreditCard`), Settings (`Settings`);
  - footer: "Kesselberg Home GmbH · demo data".
- **Topbar**: page title on the left and the **TrustStrip** on the right. The TrustStrip shows:
  - a status dot: emerald when health is ok, rose when the backend is unreachable;
  - `provider` · "Nemotron 3.5 Lightning" · `data_residency` · "ZDR on" (or "ZDR off");
  - an amber **STUB** badge when `pipeline_mode` is `stub`;
  - a **MOCK** or **REPLAY** badge when the mode is not `live`.

### 12.4 Screens

**S1 Inbox (`/`)**
- **Header**: "Requests", subtitle "Data-subject requests · Kesselberg Home GmbH". On the right: pills for "Open" and "Due in ≤ 7 days", and the button "Simulate incoming request" (`POST /api/demo/simulate-email`).
- **Table columns**:
  - Requester: name, with the email in muted text.
  - Type: badges.
  - Received: relative time.
  - Deadline: a **DeadlinePill**. Neutral above 7 days, amber at 7 days or fewer, rose at 2 days or fewer, solid rose when overdue, with the text "{n} days left".
  - Status: a **StatusBadge**.
  - Items: `stats.items_included`, or "–".
- Clicking a row opens `/cases/{id}`. New rows animate in and get a 2 s highlight.
- In live mode the list refetches every 5 s, so n8n-created cases appear.
- **Empty state**: a short sentence plus the simulate button.

**S2 Case (`/cases/[id]?tab=overview|run|findings|package|audit`)**
- **CaseHeader**: name, email, type badges and an **IdentityBadge** (Verified, or a "Verify identity" button that opens a dialog showing `identity_hint`, then `POST /verify` with method `sender_email_matches_account`). Also the DeadlinePill, the StatusBadge and a context-dependent primary button: "Run Auskunft", "Re-run", "Review findings" or "Approve".
- **Tabs**: Overview · Run · Findings (count) · Package · Audit.
- **Overview**:
  - Left: **RequestEmailCard** showing from, to, date, subject and body.
  - Right: **RequestProfileCard** with the extracted fields and a small "AI-extracted" tag.
  - After a run, the right column also shows **SubjectProfileCard** (identifier chips grouped by kind) and **ConfusablesAlert**, an amber card: "3 people with similar names were excluded", with their reasons.
- **Run** (the hero screen):
  - **Left, RunTimeline**: 7 steps, each with an icon, label, state (pending, running or done), duration and summary.
    - Under *search*, the stream of **ToolCallChips** (mono): `search_items("Blender Altona Mixer kaputt") → 3`.
    - Under *resolve*, the confusables as they are excluded.
    - Under *classify*, a progress bar ("34 / 46") and a ticker of the latest classified items: title plus a relation badge.
  - **Right**: a **LiveCounters** card with big tabular numbers (Records scanned, Candidates, Included, Excluded (different person), Redactions, Tool calls, Tokens, Cost $, Elapsed s), plus a **ModelCard** showing the model, provider, residency and ZDR.
  - **On completion**: a success banner, "Draft ready in {s}s for ${cost}: {n} records · {r} redactions · {leaks} leaks", with the button "Review findings".
- **Findings**:
  - Filter chips: All · Included · Needs review · Excluded · Different person. Plus a search box.
  - Table: source icon, title, date, relation badge, confidence bar, category chips, found_by chips ("Agent" chips in accent colour), redaction count, and an include switch.
  - Clicking a row opens the **ItemDrawer**, a 640px Sheet on the right, containing:
    - title and metadata;
    - **RedactedText**: requester data highlighted, redact spans shown as pills with their replacement label, and a click on a span toggling redact/keep via PATCH;
    - a legend;
    - a "Why" box with the rationale and the evidence quote (with a check mark if verified);
    - category chips and the processing activity;
    - the buttons "Confirm" (clears needs_review) and Include/Exclude.
- **Package**:
  - **Left (2/3), PackagePreview**: an A4-style card with the letterhead (company), date, subject, salutation, body, the sections (a)–(h) as a definition list, the data copy grouped by category (collapsible) and the redaction notice. A **DE | EN** toggle appears when `letter_en` is present.
  - **Right (1/3)**:
    - **QAChecklist**: icon, label and detail for each check.
    - **Approve** (dialog: reviewer name, note, an override checkbox for warnings; the button is disabled while a check is `fail`).
    - **Download PDF**: opens `/print/{id}?auto=1` in a new tab.
    - **Download JSON**: `export.json`.
  - Footer: "Draft for review by your privacy team. Not legal advice."
- **Audit**: a vertical timeline showing actor icon, action, detail, and model, tokens and cost in small mono text, with a filter by actor.

**S3 Benchmark (`/benchmark`)**
- KPI tiles for Auskunft: Item recall · Different-person records · Third-party leaks · Redaction F1 · Cost per request · Median time.
- A grouped bar chart of systems × (recall, precision, redaction F1), and a full metrics table.
- A methodology accordion: dataset size and the definitions from §13.2.
- A "Measured" badge, or an "Illustrative data" watermark when `measured = false`.

**S4 Pricing (`/pricing`)**: three cards. The prices are a **hypothesis to validate**; label it as such in small print.
- **Starter**: €149/mo, up to 10 requests/mo, 1 seat.
- **Business**: €499/mo, up to 50 requests/mo, 5 seats, audit export, API/n8n.
- **DPO Partner**: €12 per request, white-label, unlimited client workspaces.
- The buttons open the Stripe Payment Links. Add a "Test mode" note.

**S5 Settings (`/settings`, COULD)**: the employee-names policy (role / keep / redact), a review-threshold slider, and read-only model and residency info.

**S6 Print (`/print/[id]`)**: a standalone A4 layout (`@page { margin: 20mm }`) with the letter, the Art. 15 sections, the data copy and the redaction log. With `?auto=1`, call `window.print()` once loaded.

### 12.5 Component inventory

`AppShell`, `Sidebar`, `TrustStrip`, `DeadlinePill`, `StatusBadge`, `SourceIcon`, `RelationBadge`, `CaseHeader`, `IdentityBadge`, `RequestEmailCard`, `RequestProfileCard`, `SubjectProfileCard`, `ConfusablesAlert`, `RunTimeline`, `ToolCallChip`, `LiveCounters`, `ModelCard`, `FindingsTable`, `ItemDrawer`, `RedactedText`, `PackagePreview`, `QAChecklist`, `ApproveDialog`, `AuditTimeline`, `BenchmarkKpis`, `BenchmarkChart`, `BenchmarkTable`, `PricingCards`.

### 12.6 States

- Skeleton loaders everywhere.
- Empty states are a single sentence plus an action.
- Errors show a sonner toast plus an inline retry.
- In live mode, when the backend is unreachable, show a banner: "Backend unreachable: set NEXT_PUBLIC_API_MODE=replay".

### 12.7 API modes (`NEXT_PUBLIC_API_MODE`)

- **`mock`** (the default while building): every call resolves from `lib/mock/fixture.ts`, a hand-authored `GoldenRun`. Mutations update in-memory state, and SSE is simulated by replaying the events with their `offset_ms`.
- **`replay`**: the same engine, but it loads `/golden/golden_run.json`, the real export from Track A.
- **`live`**: real `fetch` and `EventSource` calls to `NEXT_PUBLIC_API_BASE_URL`. If a run is already completed, fetch all its events and render the final state without animation.

### 12.8 Copy

The UI is in English. The response letter is in the request's language, with an English preview.

---

## 13. Evaluation and benchmark

Track A computes the results; Track B displays them.

### 13.1 Systems

| id | What it is | Why it's there |
|---|---|---|
| `auskunft` | The full pipeline on Nemotron 3.5 Lightning | Our product |
| `auskunft_no_agent` | The same pipeline without the search agent (sweep and threads only) | Shows what the agent adds |
| `keyword_presidio` | Includes items containing the requester's full name or email; redacts with Presidio (de/en), excluding the requester's own strings | What a DPO does by hand today |
| `closed_model` | The same pipeline with the agent role on `BASELINE_MODEL` (closed, US); synthetic data only | Cost, latency and quality comparison |
| `open_large` (COULD) | The same pipeline with the agent role on gpt-oss-120b | Small vs large open model |

Presidio setup: use spaCy `de_core_news_md` for `de`, plus pattern recognizers (email, phone, IBAN) for `de`. If setup takes more than 20 minutes, switch to a regex-only baseline labelled "Keyword + regex".

### 13.2 Metrics

Compute these per subject, then aggregate.

- **`item_recall` / `item_precision` / `item_f1`**: micro-averaged. Gold = `gold_items`. Predicted = the included findings.
- **`wrong_person_items`**: included items that are in `confusable_items` (summed).
- **`redaction_recall` / `precision` / `f1`**: measured on gold items that were included.
  - Gold = spans whose `owner` is not the subject. Employee spans count when the policy is not `keep`.
  - Predicted = spans with `action: redact`.
  - A prediction matches a gold span when they overlap by at least 50% of the gold span's length.
- **`leaks`**: gold third-party spans in included gold items that stay unredacted (summed).
- **`over_redactions`**: predicted redact spans that overlap a gold span owned by the subject (summed).
- **`latency_p50_s`**: median wall time per request.
- **`cost_per_request_usd`**: mean ledger cost (0 for the keyword baseline).

### 13.3 CLI and outputs

```
uv run python -m eval.run_eval --systems auskunft,auskunft_no_agent,keyword_presidio[,closed_model,open_large] --subjects all --concurrency 3
```

- Writes `eval/results/latest.json` (a `BenchmarkResult` with `measured: true`), `eval/results/latest.md` (a table for slides) and `eval/results/runs/<system>/<subject>.json` (raw predictions).
- Eval cases are created with `is_eval = true` and are hidden from the Inbox.

### 13.4 Presenting results

Put only measured numbers on stage: recall, different-person records, leaks, redaction F1, $ per request and median seconds. Describe the dataset honestly: "12 synthetic requesters, ~650 records, N labelled third-party spans".

---

## 14. Repository, ownership and collaboration

### 14.1 Layout

```
auskunft/
├── CLAUDE.md                         # shared rules (humans edit)
├── README.md                         # written in the integration step
├── .gitignore                        # .env*, .venv, node_modules, .next, .cache, __pycache__
├── docs/
│   ├── PRD.md                        # this file (read-only during the build)
│   └── progress/
│       ├── track-a.md                # written only by Track A
│       └── track-b.md                # written only by Track B
├── backend/                          # TRACK A
│   ├── pyproject.toml  .env.example
│   ├── app/
│   │   ├── main.py  config.py  schemas.py  models.py  db.py  events.py
│   │   ├── api/      health.py cases.py runs.py benchmark.py demo.py settings.py
│   │   ├── llm/      client.py ledger.py pricing.py cache.py
│   │   ├── sources/  render.py loaders.py directory.py
│   │   ├── pipeline/ orchestrator.py stub.py intake.py resolve.py search.py tools.py
│   │   │             classify.py redact.py policy.py compose.py verify.py prompts/*.md
│   │   └── legal/    templates_de.md templates_en.md labels.py
│   ├── scripts/      smoke_nebius.py generate_data.py seed_db.py export_golden.py smoke_api.sh
│   ├── data/         demo/  eval/
│   ├── eval/         run_eval.py metrics.py baselines/keyword_presidio.py results/
│   └── tests/
├── frontend/                         # TRACK B
│   ├── app/          (app)/layout.tsx (app)/page.tsx (app)/cases/[id]/page.tsx
│   │                 (app)/benchmark/page.tsx (app)/pricing/page.tsx (app)/settings/page.tsx
│   │                 print/[id]/page.tsx  layout.tsx  providers.tsx  globals.css
│   ├── components/   shell/ inbox/ case/ run/ findings/ package/ audit/ benchmark/ pricing/ ui/
│   ├── lib/          types.ts config.ts api.ts sse.ts format.ts mock/fixture.ts mock/engine.ts
│   ├── public/golden/                # golden_run.json (copied in B10)
│   └── .env.example
└── integrations/                     # TRACK B
    └── n8n/          dsar-intake.json on-approval.json README.md
```

### 14.2 Ownership

| Path | Owner | Others |
|---|---|---|
| `backend/**`, `docs/progress/track-a.md` | Track A | read-only |
| `frontend/**`, `integrations/**`, `docs/progress/track-b.md` | Track B | read-only |
| `CLAUDE.md`, `docs/PRD.md`, `README.md`, `.gitignore` | Humans and the integration session | read-only for the track sessions |

### 14.3 Git and checkpoints

- Each track works on its own branch (`track-a` / `track-b`). Commit small and often, prefixed `A:` or `B:`, and push at least every 30–45 minutes.
- **Checkpoints** (merges into `main`): **CP1 11:00**, **CP2 13:15**, **CP3 14:00**. At each checkpoint, each track runs this:
  ```
  # 1. run your checks (A: uv run pytest -q && bash scripts/smoke_api.sh ; B: npm run lint && npm run build)
  git add -A && git commit -m "A: CP1 checkpoint"        # or "B: ..."
  git fetch origin
  git checkout main && git pull origin main
  git merge --no-ff track-a -m "CP1: merge track-a"     # or track-b
  git push origin main
  git checkout track-a && git merge main && git push     # bring the other track's work into your branch
  ```
- The directories are disjoint, so merges should be conflict-free. If you hit a conflict in a shared file, keep `main`'s version and tell the human.
- Never use `--force`, never rewrite history and never delete branches.

### 14.4 Progress log template

Each session creates its own log at its start.

```
# Track A progress            (or Track B)
Last updated: HH:MM

## Tasks
- [x] A0 Bootstrap & Nebius check (09:22) - how to run: ...
- [ ] A1 ...

## Nebius capability check     (Track A only)
model ids: ... | json mode: ... | tools: ... | thinking toggle: ... | embed dims: ...

## Decisions (assumptions, deviations from the PRD)
## Contract additions (additive only; field/endpoint + reason)
## Notes for the other track (how to run, endpoints ready, data paths)
## Requests to the other track
## Blockers
```

### 14.5 Contract change protocol

1. §10 is frozen from 09:30.
2. **Additive changes are allowed**: new optional fields and new endpoints. The implementer adds them and logs them under "Contract additions". The other side may ignore them.
3. **Breaking changes are not allowed**: no renames, removals or type changes. If one is truly unavoidable, both humans agree, a human edits §10 on `main` in a commit titled `contract: ...`, and both sessions pull.
4. At integration, **§10 wins**. Whichever side deviates from it fixes the deviation.

### 14.6 Definition of done (per task)

- The task's acceptance criteria pass.
- The code is committed and pushed to the track branch.
- The progress log is updated.

---

## 15. Track A plan: Engine (backend, agent, data, eval)

Suggested owner: Nishank. The time boxes are guides. **The critical path is A0 → A4 (the stub API by about 10:45) → A5 to A9 (the real pipeline by 13:15) → A10.**

**A0 Bootstrap and Nebius capability check (MUST, ~20 min)**
1. Set up `backend/` with uv and Python 3.11+, and add the dependencies from §7.3. Write `app/config.py` (pydantic-settings, every variable in Appendix B), `.env.example` and the `.gitignore` entries.
2. Write `scripts/smoke_nebius.py`, which runs these checks:
   - a. list the models and print the IDs containing Nemotron, gpt-oss or Embedding;
   - b. a plain chat call to `MODEL_AGENT`;
   - c. `response_format` json_schema;
   - d. json_object;
   - e. a native tool call with a dummy tool;
   - f. `extra_body={"chat_template_kwargs": {"enable_thinking": false}}`;
   - g. embeddings, printing the dimensions.

   Print the latency and usage for each check. Exit 0 if (b) and (g) work.
3. Write the results to the progress log under "Nebius capability check", and set `LLM_JSON_MODE`, `LLM_TOOLS` and `LLM_DISABLE_THINKING` in `.env`. If the model IDs differ from §7.2, update `.env` and note it.
4. `app/main.py` with `GET /api/health`.

AC: the smoke script prints a capability table, and `curl :8000/api/health` returns a valid `Health`.

**A1 Synthetic data generator (MUST, ~45 min; spec in §8)**
- Files: `app/sources/render.py`, `scripts/generate_data.py`, `data/demo/company.yaml`, `data/demo/ropa.yaml` (all 7 activities), `tests/test_data.py`.
- Build a world model with dataclasses: company, employees, customers including the confusables, orders, emails with threads, tickets, chat, calls and newsletter.
- Include the hero items H1–H13 verbatim.
- Bulk templates: at least 25 German and 8 English email templates, plus ticket, chat and call templates. Every subject from S02 to S12 needs at least one description-only mention.
- Render the items, compute the labels (§8.7), write all files and print a summary: counts per source, gold items per subject, third-party spans.

AC:
- `uv run python -m scripts.generate_data --seed 42` is deterministic (two runs give identical file hashes).
- `pytest tests/test_data.py` passes. It checks that:
  - offsets align;
  - the hero items exist;
  - the text is BMP-only;
  - only reserved domains and IP ranges are used;
  - every subject has at least 8 gold items;
  - S01's confusable items exist.

**A2 Database and seeding (MUST, ~30 min; spec in §11)**
- Files: `app/db.py`, `app/models.py`, `app/sources/loaders.py`, `app/sources/directory.py`, `scripts/seed_db.py`.
- Create the `vector` extension and the tables. `--reset` drops and recreates them.
- Load `items.jsonl`, then embed every item in batches of 32 (`--no-embed` skips this). Seed the 3 inbox cases from §10.6.

AC: the seed prints counts, there are about 650 items, the embeddings are non-null, and re-running is idempotent.

**A3 LLM client, ledger and cache (MUST, ~25 min; spec in §9.9)**

AC: `tests/test_llm_client.py` passes, using a fake client. It covers reasoning being stripped, a JSON repair retry, the cost computation and cache hits. The smoke script still passes.

**A4 API skeleton, stub run and SSE (MUST, done by ~10:45; spec in §10)**
- Files: `app/schemas.py` (every type from §10.2), `app/api/*.py`, `app/events.py`, `app/pipeline/stub.py`, `scripts/smoke_api.sh`.
- Implement every §10.3 endpoint against the database.
- With `PIPELINE_MODE=stub`, a run emits a scripted event sequence lasting 40–60 s and writes findings, spans and a package built from the **gold labels**. It emits `log` "STUB RUN - dev only", and Health reports `pipeline_mode: "stub"`.
- The SSE endpoint persists events, supports `from_seq` and sends keep-alives. Also implement simulate-email, reset and CORS.
- Write "How to run the backend" in the progress log, under Notes for Track B.

AC: `bash scripts/smoke_api.sh` passes. It:
- creates a case;
- verifies it and runs it;
- streams events to completion;
- fetches the findings, an item and the package;
- approves it and exports it.

All responses validate against `schemas.py`.

**A5 Intake and resolve (MUST, ~40 min; spec in §9.1–9.2)**

AC: FR-02, FR-03 and FR-04 on H1 / Anna. `confusable_excluded` events are emitted.

**A6 Search (MUST, ~45 min; spec in §9.3)**

AC: FR-05 and FR-06. H4 is found only by `agent_search`, H6b via `thread`, and there are at most 8 agent tool calls.

**A7 Classify (MUST, ~30 min; spec in §9.4)**

AC: FR-07. The München Anna's items are `other_person` and excluded, H13 is excluded, and evidence verification is implemented.

**A8 Redact (MUST, ~40 min; spec in §9.5)**

AC: FR-08, plus unit tests for alignment, merging, policy labels and the protected set (the requester is never redacted).

**A9 Compose, verify and approve; switch to real (MUST, ~40 min; spec in §9.6–9.8)**

AC:
- FR-10 to FR-13.
- `PIPELINE_MODE=real` is the default.
- 3 measured runs of the Anna case, with the p50 time and cost written to the progress log.
- QA passes with 0 leaks.

**A10 Eval harness (MUST, ~45 min; spec in §13)**

AC:
- FR-18: `latest.json` and `latest.md` are written.
- `/api/benchmark` serves them.
- The results table is pasted into the progress log.

**A11 Golden export (SHOULD, ~15 min)**

`GET /api/runs/{id}/export` returns a `GoldenRun`, and `scripts/export_golden.py --case <id>` writes `backend/eval/results/golden_run.json`.

AC: the file validates against the schema. Post its path in Notes for Track B.

**A12 Hardening (SHOULD)**
- Error paths emit `run_failed`.
- A failed item gets `needs_review` instead of failing the run.
- Tune `LLM_CONCURRENCY`.
- `pytest -q` passes.

**A13 Extras (COULD)**

`GET/PUT /api/settings`, the `judge` QA check, and the `open_large` eval system.

---

## 16. Track B plan: Experience (frontend, integrations, demo)

Suggested owner: the teammate. **Never wait for the backend. Build in `mock` mode against §10 and the GoldenRun fixture**, then switch to `live` at CP1 and CP2.

**B0 Scaffold and foundations (MUST, ~25 min)**
1. Create the app: `npx create-next-app@latest frontend --ts --tailwind --eslint --app --no-src-dir --import-alias "@/*" --use-npm`
2. Inside `frontend/`, set up shadcn:
   - run `npx shadcn@latest init` and choose base colour zinc;
   - then `npx shadcn@latest add button badge card table tabs sheet tooltip progress separator skeleton sonner dialog switch dropdown-menu scroll-area alert chart input label select toggle-group accordion`
3. Install the other packages: `npm i lucide-react framer-motion @tanstack/react-query date-fns`
4. Write the core libraries:
   - `lib/types.ts`: §10.2, verbatim;
   - `lib/config.ts`: env;
   - `lib/api.ts`: a typed client with one function per endpoint, switched by mode;
   - `lib/sse.ts`: the `useRunStream(runId)` reducer hook (steps, toolCalls, classified, confusables, metrics, status), working the same way in all three modes;
   - `lib/mock/engine.ts`: an in-memory API over a `GoldenRun`, including mutations and timed event replay at speed `NEXT_PUBLIC_REPLAY_SPEED`;
   - `lib/mock/fixture.ts`: see §16.1.
5. Build the shell (§12.3): the route group layout, Sidebar, Topbar and TrustStrip, plus the react-query provider and the sonner `Toaster`.

AC: `npm run dev` shows the shell, with the TrustStrip fed by mock health and a MOCK badge. `npm run lint && npm run build` pass.

**B1 Inbox (MUST, ~30 min).** S1 in §12.4.

AC: simulate adds Anna's case with an animation, deadline pills are colour-coded, and clicking a row navigates.

**B2 Case page and Overview (MUST, ~40 min).** CaseHeader, tabs via the query param, the identity dialog, RequestEmailCard, RequestProfileCard, SubjectProfileCard and ConfusablesAlert.

AC: the verify flow works in mock mode, and the tabs are deep-linkable.

**B3 Run tab with the live trace (MUST, ~60 min).** The hero animation (§12.4).

AC: the mock run replays smoothly over about 55 s. Tool chips, confusables and counters animate. The completion banner shows. Reopening a completed run renders its final state instantly.

**B4 Findings and ItemDrawer (MUST, ~60 min).** Filters, the table, the drawer, `RedactedText` with span toggling, and include/confirm.

AC: H7, H8 and H10 render with pills. Toggling a span calls PATCH (mock) and updates the UI. The filters work.

**B5 Package, QA, approve, print and JSON (MUST, ~45 min).**

AC: the A4 preview with the DE/EN toggle, the QA checklist and the approve dialog all work. `/print/{id}?auto=1` prints cleanly, and the JSON downloads.

**B6 Benchmark page (MUST, ~30 min).** S3.

AC: the page renders the fixture with the "Illustrative" watermark (`measured: false`), and the real results without it.

**B7 Pricing and Stripe (SHOULD, ~15 min).** S4, using the env links.

**B8 n8n workflows (SHOULD, ~25 min).**
- **"DSAR intake"**: a Webhook trigger (or IMAP Email trigger) → a Set/Code node mapping to `CreateCaseRequest` → HTTP POST `{API}/api/intake/email` → optionally a notification.
- **"On approval"**: a Webhook node receives `package_approved` → sends an email to a team mailbox (mock "send to requester").
- Export both to `integrations/n8n/*.json`. Write `integrations/n8n/README.md` covering setup, the cloudflared tunnel and the curl test.

AC: a curl to the n8n webhook creates a case that appears in the Inbox (live mode).

**B9 Live integration (MUST, at CP1 and CP2, ~30 min in total).**
- **CP1**: switch to `live` against A's stub run; fix any contract mismatches on your side; log the ones on A's side in "Requests to Track A".
- **CP2**: the same against the real pipeline.

AC: the full journey J1–J5 works live.

**B10 Replay mode and Vercel (SHOULD, ~20 min).**
- Copy A's `golden_run.json` into `frontend/public/golden/`.
- Check `replay` mode with the backend switched off.
- Deploy to Vercel with `NEXT_PUBLIC_API_MODE=replay`.

AC: the public URL plays the full demo.

**B11 Audit tab (SHOULD) and Settings page (COULD).**

**B12 Polish (SHOULD).** Motion, empty states, focus rings, a 1280px check, and copy review.

### 16.1 Mock fixture spec (`lib/mock/fixture.ts`)

The fixture is a `GoldenRun` built in TypeScript. Use a helper `span(text, needle, occurrence = 0)` that computes `start`/`end` with `indexOf`, so the offsets are always correct. It contains:

- **`health`**: `pipeline_mode` "real", provider "Nebius Token Factory", residency "Global (serverless)", ZDR true.
- **`cases`**: the 3 seeded summaries (§10.6), plus Anna's case once it has been simulated.
- **`case`**: Anna's CaseDetail (§10.5) with a SubjectProfile listing 14 identifiers and 3 confusables (C-20931, C-11250, C-31007).
- **`findings`**: about 18 findings covering H2–H13: included, needs_review (1–2), other_person (H11, C-20931 items, H13).
- **`items`**: ItemDetails for H4, H5, H7, H8, H10, H11 and H12, using the texts from §8.5.
- **`events`**: about 45 events in the §10.5 shape. `offset_ms` runs from 0 to about 55,000.
- **`package`**: a German letter, an English letter, all `art15` fields from §8.6, data copy sections, and QA all pass except `review_resolved`, which is a warning.
- **`audit`**: about 12 events.
- **`benchmark`**: `measured: false`, with the illustrative values from §10.5.

Mark the fixture file clearly: `// ILLUSTRATIVE MOCK DATA - not measured`.

---

## 17. Integration and final assembly

This is the integration session: one Claude Code session on the demo laptop (A's). It may edit any file.

1. **Merge.** `git checkout main && git pull`, then `git merge origin/track-a` and `git merge origin/track-b`. Resolve shared-file conflicts by keeping `main`.
2. **Backend.**
   - `cd backend && uv sync`; check `.env`;
   - `uv run python -m scripts.seed_db --reset`;
   - start uvicorn with `PIPELINE_MODE=real`;
   - run `bash scripts/smoke_api.sh`.
3. **Frontend.** `cd frontend && npm install`, set `NEXT_PUBLIC_API_MODE=live`, then `npm run build && npm start`.
4. **Contract check.**
   - Generate types from the running backend: `npx openapi-typescript http://localhost:8000/openapi.json -o /tmp/api.d.ts`.
   - Compare the field names against `frontend/lib/types.ts` and `docs/PRD.md §10.2`.
   - Fix deviations toward §10.
5. **End-to-end click-through.**
   - simulate email → verify → run (watch the trace) → findings (toggle a span, confirm a review item);
   - package (QA green) → approve → print PDF → JSON → audit → benchmark → pricing.
   - Fix blockers only.
6. **Benchmark freshness.** Make sure `GET /api/benchmark` returns `measured: true` from the latest eval.
7. **Golden run.** Do a fresh live run of Anna's case, export it with `scripts/export_golden.py`, and copy it to `frontend/public/golden/golden_run.json`. Verify `replay` mode works with the network off. Redeploy to Vercel.
8. **README.md**: what it is, the architecture diagram, how to run both parts, env vars, eval, demo modes, and a disclaimer ("synthetic data, not legal advice").
9. Tag the release with `git tag v1.0-demo && git push --tags`. Print the final checklist (§19.4) with a status for each item.

---

## 18. Timeline, checkpoints and cut list

| Time | Track A | Track B | Both |
|---|---|---|---|
| 08:30–09:00 | Pre-flight §0.1 | Pre-flight §0.1 | Commit the docs; create the branches |
| 09:00–09:30 | A0 | B0 | **09:30: contract freeze** |
| 09:30–11:00 | A1, A2, A3, A4 | B1, B2, B3 (mock) | |
| **11:00 CP1** | Merge (stub API live) | Merge; try `live` against the stub | 10-minute sync on contract issues |
| 11:00–12:00 | A5, A6 | B4 | |
| 12:00–12:30 | Lunch: let Claude continue A7 | Lunch: let Claude continue B5 | |
| 12:30–13:15 | A7, A8, A9 | B5, B6 | |
| **13:15 CP2** | Merge (real pipeline) | Merge; `live` against the real pipeline | 10-minute sync |
| 13:15–14:00 | A10 eval, A11 golden | B7, B8, B9, B10 | |
| **14:00 CP3** | Feature freeze | Feature freeze | |
| 14:00–14:35 | Integration session (§17) | Slides and backup video | Rehearse twice |
| 14:35–14:50 | Submit (§19.4) | | **Submit by 14:50, not 15:00** |

**Cut list.** If you're behind, cut in this order:
1. Settings page and endpoint
2. LLM judge
3. `open_large`
4. Audit tab (keep the API)
5. n8n (use the Simulate button)
6. `closed_model` baseline (keep keyword + ablation)
7. Vercel deploy
8. Replace the agent's tool loop with one Nemotron call that proposes 6 search queries (keep `found_by: agent_search` honestly)

**Never cut:** the leak check, human approval, the live trace, and the benchmark against the keyword baseline.

---

## 19. Demo, pitch and submission

### 19.1 Facts you may state

The GDPR articles and CJEU rulings in §2.1, and your **measured** benchmark numbers.

### 19.2 Verify before stating (or label as an assumption)

- Every number in §2.3.
- Competitor names (§2.4).
- Model prices and regions.
- Pricing.
- "EU-only": only if a dedicated eu-north1 endpoint is actually used. Otherwise say "ZDR on; production on a dedicated EU endpoint".

### 19.3 Five-minute script (demo on A's laptop, B drives the slides)

| Time | Beat |
|---|---|
| 0:00–0:30 | **Hook.** Show the email: "Auskunftsersuchen nach Art. 15 DSGVO. This email starts a legal clock at every company in Europe: one month to find every byte about this person in every system, and black out everyone else." |
| 0:30–1:00 | **Problem.** Two ways to fail: miss data (fines, damages) or send someone else's data (a breach). Today it's manual, and the shortcut is pasting mailboxes into a chatbot. |
| 1:00–3:15 | **Live demo.** n8n delivers the email → the Inbox shows "31 days left" → verify identity → **Run Auskunft**. Narrate: "Two customers are named Anna Schmidt. The other one is excluded, and here is why." The agent's tool calls stream in. "This internal note has no name in it, only 'the blender lady from Altona'. Keyword search can't find it; the law says she gets to see it." Open the refund list: 19 other customers blacked out. Package: all QA checks green, **0 leaks** → Approve → PDF. |
| 3:15–3:45 | **Benchmark.** Measured table vs keyword + Presidio, without the agent, and against a closed model: recall, different-person records, leaks, $ per request, seconds. |
| 3:45–4:20 | **Business.** Buyer: SME DPOs and external DPO firms (the channel). Pricing hypothesis. Wedge → privacy-ops platform on the same engine: erasure, RoPA, DPIA, breach triage. |
| 4:20–4:45 | **Why an open model.** Cents per request; Nemotron does every tool call; open weights mean a dedicated EU endpoint or on-prem; a distillable, fine-tunable successor. |
| 4:45–5:00 | **Team and ask.** |

### 19.4 Submission checklist

- [ ] A working product: live, the Vercel replay link, and a backup video
- [ ] The named customer and problem
- [ ] The model and Token Factory architecture (diagram from §7.1)
- [ ] Benchmark evidence (`eval/results/latest.md`)
- [ ] A short business case
- [ ] Responsible design: identity check, human approval, leak check, audit log, ZDR screenshot, honest residency
- [ ] The Nemotron side-challenge write-up (§19.5)
- [ ] The repo link (make it public, or give the judges access)

### 19.5 Nemotron write-up (fill in the measured values)

> **What Nemotron does.** NVIDIA Nemotron 3.5 Lightning is the agent brain of Auskunft. It:
> 1. extracts the request;
> 2. adjudicates identity between same-name customers;
> 3. runs a bounded, tool-using search (`search_items`, `get_item`) for indirect references the identifier sweep misses;
> 4. classifies every candidate record with a verbatim evidence quote;
> 5. proposes third-party spans for redaction;
> 6. writes the letter summary.
>
> **Why it matters.** An access request is dozens to hundreds of short, structured decisions. A 3B-active MoE makes per-record triage affordable ({$ per request}) and fast ({p50 s}), so a DPO can verify every decision instead of skimming.
>
> **How we maximise it:**
> - strict JSON schemas;
> - a bounded tool loop, with state kept in code;
> - parallel per-record calls;
> - verbatim-evidence checks;
> - deterministic validators and an automated leak check around the model ("the LLM proposes, the code disposes");
> - gpt-oss-120b as an independent judge;
> - an ablation showing that the search agent adds {+x} recall on indirect references.

---

## 20. Architecture decision records

| ADR | Decision | Why | Consequences |
|---|---|---|---|
| 01 | Two tracks split by layer (Engine vs Experience) in one monorepo with directory ownership | Parallel Claude Code sessions without merge conflicts | The integration risk moves to the API contract, so §10 is frozen |
| 02 | One PRD that contains the plan, plus `CLAUDE.md` and per-track progress logs; no shared plan.md | A single source of truth; shared checklists would conflict | The PRD is read-only during the build, and deviations are logged |
| 03 | Contract-first with GoldenRun-shaped fixtures; the frontend has mock, live and replay modes | B never waits for A, and the same shape powers the stage fallback | Both sides must mirror §10 exactly |
| 04 | A code-orchestrated pipeline where only the search step is an open agent loop (at most 8 tool calls) | Determinism, auditability and latency; Lightning is weaker on long-horizon tool use | Less autonomy for show, more reliability |
| 05 | The agent is Nemotron 3.5 Lightning via Nebius, gpt-oss-120b is the judge, Qwen3-Embedding-8B handles embeddings, and no closed models are in the product path | The challenge rules, cost and latency, and open weights making a dedicated EU endpoint or on-prem possible | The IDs and JSON/tool features must be verified in A0 |
| 06 | Hybrid retrieval (identifier sweep, thread expansion, agentic semantic search), then every candidate is classified | Recall comes first; classification supplies precision | More LLM calls, which are cheap on a 3B-active model |
| 07 | Redaction: the LLM proposes, the code disposes (alignment, regex, directory sweep, policy, leak check) | Never trust one model with a breach-critical step | Some deterministic false positives, which the reviewer toggles |
| 08 | Legal content comes from templates and the RoPA; the LLM writes only a summary paragraph | No hallucinated legal facts | Templates must be maintained per language |
| 09 | Postgres with pgvector (Supabase EU); the backend is the only database client; vector search is exact | One integration surface, and a small corpus | Swapping to Aiven or self-hosted Postgres needs no code change |
| 10 | SSE with persisted, sequenced events | The live trace, resume, replay and audit all come from one stream | The event schema is part of the contract |
| 11 | PDF via a print-optimised HTML route | No server-side PDF dependencies | The browser print dialog appears in the demo (use auto-print) |
| 12 | Synthetic world-model data with exact span labels, reserved domains and IPs, and BMP-only text | Real eval numbers with zero real personal data | The generator is on Track A's critical path |
| 13 | Residency is labelled honestly through config, and ZDR is on | Responsible design; the serverless region is "Global" | The pitch says "production on a dedicated eu-north1 endpoint" unless one is actually used |
| 14 | Sponsor tools are used only where they add product value: Nebius, NVIDIA, Supabase, n8n, Stripe and Vercel, with Aiven as the production database option | Avoids integration for show | ElevenLabs, Tavily and Lovable are not used |

---

## 21. Risks and mitigations

| Risk | Likelihood | Impact | Mitigation |
|---|---|---|---|
| A model ID or feature differs from the research | M | H | A0 smoke test; env config; fallbacks (json_object or prompt-only JSON; JSON-action tools) |
| Nebius rate limits or latency spikes | M | M | `LLM_CONCURRENCY`, retries, the cache for rehearsals, replay mode on stage |
| Venue Wi-Fi fails during the pitch | M | H | Replay mode, the Vercel link and a recorded video |
| Track A falls behind | M | H | The stub run (A4) keeps B unblocked; the cut list in §18 |
| Contract drift between the tracks | M | M | The frozen §10, the CP1 live test and the §17 step 4 diff |
| Merge conflicts | L | M | Directory ownership and per-track logs |
| Low recall on indirect references | M | M | Thread expansion, agent queries in German and English, and an honest ablation |
| Over-claiming (EU residency, numbers) | M | H | Config-driven labels, the `measured` flag and §19.2 |
| The legal accuracy is challenged | M | M | Templates from the GDPR text, human approval, "not legal advice" |
| The Presidio install is slow | M | L | The regex-only baseline |

---

## 22. Roadmap after today

| When | Milestone |
|---|---|
| Today | The access-request autopilot MVP, a measured benchmark and a live demo |
| 0–3 months | Connectors (Microsoft 365, Google Workspace, Shopify, HubSpot, Zendesk). An identity verification flow. Executing erasure and rectification. 3 design partners via external DPO firms. A dedicated eu-north1 endpoint with a DPA. A LoRA-tuned German PII span model (Qwen3-30B-A3B) distilled from judge-verified traces |
| 3–12 months | A privacy-ops suite on the same engine: a RoPA autopilot, DPIA drafts and breach triage (the Art. 33 72-hour clock). French, Dutch and Polish language packs. ISO 27001 / SOC 2 |
| 1–3+ years | The privacy operations layer for European SMEs and their DPO firms, distributed through DPO networks |

---

## Appendix A: Starter prompts for Claude Code

**A.1 Track A (paste into the Track A Claude Code session, from the repo root)**
```
You are the Claude Code session for TRACK A ("Engine") of Auskunft, a hackathon project built today by
two people working in parallel. Another Claude Code session is building TRACK B (frontend) in the same repo.

1. Read CLAUDE.md, then docs/PRD.md in full. Your plan is PRD §15. The API contract you must implement
   exactly is PRD §10. The pipeline spec is §9, the data spec is §8 and the eval spec is §13.
2. Run `git checkout track-a` (create it from main if it's missing). Create docs/progress/track-a.md from
   the template in PRD §14.4.
3. Execute tasks A0 -> A12 in order. For each task: implement it, run its acceptance check, commit
   ("A: <task id> <summary>"), push, and update the progress log.
4. Only touch backend/** and docs/progress/track-a.md. Never touch frontend/, integrations/, CLAUDE.md
   or docs/PRD.md.
5. Do not stop to ask questions unless you are blocked by missing credentials or a destructive action. If
   something is ambiguous, pick the simplest option consistent with the PRD, log it under "Decisions",
   and continue.
6. A4 (the API with a stub run) is the most important early deliverable: Track B integrates against it at
   CP1 (11:00). Reach it by ~10:45, even if that means keeping A1-A3 minimal at first.
7. When the human says "checkpoint", follow PRD §14.3.
Secrets are in backend/.env (never commit it). Start now with A0.
```

**A.2 Track B (paste into the Track B Claude Code session, from the repo root)**
```
You are the Claude Code session for TRACK B ("Experience") of Auskunft, a hackathon project built today
by two people working in parallel. Another Claude Code session is building TRACK A (backend) in the same repo.

1. Read CLAUDE.md, then docs/PRD.md in full. Your plan is PRD §16. The API contract is PRD §10: copy
   §10.2 verbatim into frontend/lib/types.ts. The UI spec is §12, and the hero data for the mocks is §8.5
   and §10.5.
2. Run `git checkout track-b` (create it from main if it's missing). Create docs/progress/track-b.md from
   the template in PRD §14.4.
3. Execute tasks B0 -> B12 in order. Build in NEXT_PUBLIC_API_MODE=mock against the GoldenRun fixture
   (PRD §16.1). Never wait for the backend. For each task: implement it, run `npm run lint && npm run
   build`, commit ("B: <task id> <summary>"), push, and update the progress log.
4. Only touch frontend/**, integrations/** and docs/progress/track-b.md. Never touch backend/,
   CLAUDE.md or docs/PRD.md.
5. Do not stop to ask questions unless you are blocked by missing credentials or a destructive action. If
   something is ambiguous, pick the simplest option consistent with the PRD, log it under "Decisions",
   and continue.
6. Design: minimal, modern, calm (PRD §12). Keep every colour and radius in theme tokens, because the
   human will drop in external UI elements later.
7. When the human says "checkpoint", follow PRD §14.3. At CP1/CP2, switch to live mode (B9) and log any
   backend mismatches under "Requests to Track A".
Start now with B0.
```

**A.3 Integration (one session on the demo laptop, at 14:00)**
```
You are the INTEGRATION session for Auskunft. Both tracks are at feature freeze. Read CLAUDE.md,
docs/PRD.md (§10, §17, §19.4), docs/progress/track-a.md and docs/progress/track-b.md. You may now edit
any file. Execute PRD §17 steps 1-9 in order. Fix only what blocks the end-to-end journey; do not
refactor. When a field differs between backend and frontend, PRD §10 wins. Finish by printing the
§19.4 checklist with a status for each item, plus the exact commands to start the demo.
```

**A.4 Resume after a context reset (either track)**
```
Resume TRACK <A|B> of Auskunft. Read CLAUDE.md, docs/PRD.md (§10 and your track plan) and
docs/progress/track-<a|b>.md. Run `git status` and `git log --oneline -10`. Continue with the first
unchecked task. Same rules as before: only your track's paths, §10 is frozen, log your decisions.
```

**A.5 Checkpoint (either track)**
```
Checkpoint now. Run your track's checks, commit everything, then follow PRD §14.3 to merge your branch
into main and push, then merge main back into your branch. Update your progress log with what main now
contains from both tracks. Then continue with your next task.
```

---

## Appendix B: Environment variables

**`backend/.env`** (template: `backend/.env.example`)

```
# Nebius Token Factory
NEBIUS_API_KEY=
NEBIUS_BASE_URL=https://api.tokenfactory.nebius.com/v1/
MODEL_AGENT=nvidia/Nemotron-3_5-Lightning          # verify in A0
MODEL_EMBED=Qwen/Qwen3-Embedding-8B                # verify in A0
MODEL_JUDGE=openai/gpt-oss-120b                    # verify in A0
PRICING_JSON={"nvidia/Nemotron-3_5-Lightning":[0.06,0.24],"openai/gpt-oss-120b":[0.15,0.60],"Qwen/Qwen3-Embedding-8B":[0.01,0]}
PROVIDER_LABEL=Nebius Token Factory
ENDPOINT_LABEL=serverless
DATA_RESIDENCY_LABEL=Global (serverless)           # "EU · eu-north1 (Finland)" only with a dedicated EU endpoint
ZDR_ENABLED=true                                   # must mirror the console setting (screenshot it)

# LLM behaviour (set from the A0 capability check)
LLM_JSON_MODE=json_schema                          # json_schema | json_object | prompt
LLM_TOOLS=native                                   # native | json
LLM_DISABLE_THINKING=true
LLM_CACHE=readwrite                                # off | read | readwrite
LLM_CONCURRENCY=16

# Pipeline
PIPELINE_MODE=stub                                 # stub until A9, then real
INCLUDE_THRESHOLD=0.5
REVIEW_THRESHOLD=0.8
SEARCH_MAX_TOOL_CALLS=8
MAX_CANDIDATES=200

# Infra
DATABASE_URL=postgresql+psycopg://USER:PASSWORD@HOST:5432/postgres   # Supabase Session pooler (EU)
CORS_ORIGINS=http://localhost:3000
PUBLIC_API_BASE_URL=http://localhost:8000
N8N_OUTBOUND_WEBHOOK_URL=

# Eval only (synthetic data; never in the product path)
BASELINE_BASE_URL=https://api.openai.com/v1/
BASELINE_API_KEY=
BASELINE_MODEL=
BASELINE_PRICE_IN=
BASELINE_PRICE_OUT=
```

**`frontend/.env.local`** (template: `frontend/.env.example`)

```
NEXT_PUBLIC_API_BASE_URL=http://localhost:8000
NEXT_PUBLIC_API_MODE=mock                          # mock | live | replay
NEXT_PUBLIC_REPLAY_SPEED=1
NEXT_PUBLIC_STRIPE_LINK_STARTER=
NEXT_PUBLIC_STRIPE_LINK_BUSINESS=
NEXT_PUBLIC_STRIPE_LINK_PARTNER=
```
