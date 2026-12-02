# Sherlock: submission answers

> Working draft. Every number marked **TODO** is filled in from Track A's measured eval (`backend/eval/results/latest.md`). Do not submit a TODO. Numbers marked *(verify)* come from desk research and must be checked against the source before they go on a slide.

**Links**
- Live product: https://sherlock-gdpr.vercel.app (backend API: https://sherlock-ynnh.onrender.com)
- Replay fallback (works with the backend off): https://sherlock-gdpr.vercel.app/settings → Data source → Replay
- Pitch slides: https://claude.ai/artifact/1Hka4LWRoZvENiZshc4yuK (share it publicly from the deck's Share menu, then test in incognito)
- Repo: https://github.com/NishankKS/NishankKS-Auskunft
- Eval table: `docs/eval/results.md`

---

## 1. Problem and company

**The problem.** Under Art. 15 GDPR anyone can ask a company for every piece of personal data it holds about them. The company has one month to answer (Art. 12(3)). The answer must be complete: purposes, recipients by name (CJEU C-154/21), retention, sources, and a faithful copy of the data (C-487/21). It must also not leak anyone else's data (Art. 15(4)).

**The user.** The privacy lead or data-protection officer (DPO) at an EU company with 50–2,000 employees, often doing this on top of another job. The buyer channel is external DPO firms (externe Datenschutzbeauftragte), each serving dozens of SMEs.

**How often, and what they do today.** Each request means searching mailboxes, the CRM, the shop, tickets, chat and call notes by hand, deciding which records belong to *this* person when names collide, blacking out everyone else, mapping it to the record of processing activities, and drafting the letter. TODO: one DPO quote, hours per request and requests per month from our own conversations. Two ways to fail: miss data (complaints, damages under Art. 82, fines up to 4% of turnover under Art. 83(5)(b)) or send someone else's data, which is itself a reportable breach (Art. 33). The tempting shortcut, pasting mailboxes into a consumer chatbot, creates a new transfer risk.

**What Sherlock does.** An access request arrives by email. Sherlock identifies the requester (and excludes look-alikes with the same name), searches seven systems, including an agent that finds indirect references such as "the blender lady from Altona", classifies every candidate record with a verbatim evidence quote, redacts third parties at span level, and drafts the complete Art. 15 package in German with an English preview. A human verifies identity before the run and approves before anything is sent.

**Would they pay.** Pricing hypothesis (to validate): Starter €149/month (10 requests), Business €499/month (50 requests, API/n8n), DPO Partner €12 per request, white-label. The pricing page links to Stripe test-mode Payment Links (TODO: add the links). TODO: willingness-to-pay signal from DPO conversations.

**Why it could be a company.** The hard part of privacy operations is item-level triage and redaction in messy German business data, not ticketing. The same engine extends to erasure and rectification requests, RoPA upkeep, DPIA drafts and breach triage (the 72-hour Art. 33 clock). Distribution runs through DPO firms, each of which brings dozens of SME clients.

## 2. Models and Token Factory

All product-path models run on **Nebius Token Factory** with zero data retention enabled.

| Model | Role | Why this model |
|---|---|---|
| **NVIDIA Nemotron 3.5 Lightning** (`nvidia/Nemotron-3_5-Lightning`) | Agent brain: request extraction, identity adjudication between same-name customers, bounded tool-using search (`search_items`, `get_item`, `finish`), per-record classification, third-party span proposals, letter summary | An access request is dozens to hundreds of short structured decisions. A 3B-active MoE makes per-record triage cheap and fast. Native tool calling and JSON schema output work on Token Factory (verified in our A0 capability check). |
| **gpt-oss-120b** (`openai/gpt-oss-120b`) | Independent QA judge on the redacted package | A different, larger model checks the small model's output, so one model never grades itself. |
| **Qwen3-Embedding-8B** (`Qwen/Qwen3-Embedding-8B`, 4096 dims) | Semantic search over ~650 records in Postgres + pgvector | Multilingual (German and English records), served on the same platform. |

**Why several.** Each job gets the smallest model that does it well: a fast agent for volume, a large judge for an independent second opinion, a dedicated embedding model for retrieval. Code wraps the models: deterministic identifier sweeps, regex and directory redaction, an automated leak check. The LLM proposes and the code disposes.

**Closed models.** Not in the product. Claude Haiku 5.5, Claude Sonnet 5.5 and GPT-5.4 mini ran only as evaluation baselines on synthetic data (same pipeline, same prompts), to measure what the open-weight models give up. On text: nothing measurable. They tie, and Sherlock costs 1/4 to 1/77 as much per request.

## 3. Measurable model advantage

Dataset: 12 synthetic requesters, 654 records across 7 systems (3 of them image records), 136 gold items, 197 labelled third-party spans. Fully synthetic, seed 42. Metrics micro-averaged (definitions in PRD §13.2). Measured 2 Dec 2026 12:36 UTC, LLM cache off. Closed models ran only here, as baselines on synthetic data.

| System | Item recall | Item precision | Different-person records | Third-party leaks | Redaction F1 | $ per request | Median s | Image records |
|---|---|---|---|---|---|---|---|---|
| **Sherlock (Nemotron 3.5 Lightning)** | 0.993 | **1.000** | **0** | **0** | 0.925 | **$0.0040** | 31.2 | 3/3 |
| Without the search agent (ablation) | 0.904 | 1.000 | 0 | 0 | 0.879 | $0.0016 | 15.5 | 2/3 |
| Keyword search + Presidio (today's practice) | 0.765 | 0.897 | 12 | 113 | 0.312 | $0 | 0.2 | 0/3 |
| Same pipeline on Nemotron 3 Super 120B (open) | 1.000 | 1.000 | 0 | 0 | 1.000 | $0.0197 | 31.2 | 3/3 |
| Same pipeline on gpt-oss-120b (open) | 1.000 | 0.715 | 8 | 0 | 0.997 | $0.0215 | 47.2 | n/a |
| Same pipeline on Claude Haiku 5.5 (closed) | 1.000 | 1.000 | 0 | 0 | 0.992 | $0.0145 | 37.0 | 3/3 |
| Same pipeline on GPT-5.4 mini (closed) | 1.000 | 1.000 | 0 | 0 | 0.970 | $0.0487 | 29.4 | 3/3 |
| Same pipeline on Claude Sonnet 5.5 (closed) | 1.000 | 1.000 | 0 | 0 | 1.000 | $0.3126 | 45.7 | 3/3 |

- **vs today's practice**: recall 0.993 vs 0.765; 0 vs 12 records of a different person; 0 vs 113 third-party leaks.
- **What the agent adds**: +8.9 points of recall (0.904 → 0.993). The agent finds records that mention the requester only by description ("die Blender-Dame aus Altona"), with no name or identifier.
- **vs closed models**: the same precision (1.000), 0 wrong-person records and 0 leaks as Claude and GPT, recall within 0.7 points, at 1/4 (Claude Haiku 5.5) to 1/77 (Claude Sonnet 5.5) of the cost per request. We do not claim to beat them: on text they tie.
- **Bigger open model**: Nemotron 3 Super 120B scores 1.000 on every metric at $0.0197 (5x Lightning), so the upgrade path stays on open weights. gpt-oss-120b as the agent includes 8 other people's records (precision 0.715). Prompts were tuned on Nemotron.
- **Reading images** (Nemotron 3.5 Super VL; 5 images x 3 repeats): text 0.998 correct, 14 of 18 third-party names fully hidden, $0.00056 per image. Claude Sonnet 5.5 hides 18/18 at 13x the cost; Claude Haiku 5.5 1/18; GPT-5.4 mini 3/18. A small sanity check, not a leaderboard.
- **Cost and latency**: $0.0040 per request at Nebius list prices; median 31.2 s per request.

Full table: `docs/eval/results.md` (source `backend/eval/results/latest.json`). Live demo case (Anna, S01): 15 of 15 records found, 0 wrong-person records, 69 redactions, 0 leaks, QA passed.

## 4. Responsible design

- **Human in the loop twice**: identity must be verified by a person before a run (Art. 12(6)); the package must be approved by a person before sending. Approval is blocked while any QA check fails, and warnings need an explicit override.
- **Zero-leak redaction**: span-level redaction of third parties (Art. 15(4)); the requester's own data is never redacted. An automated leak check scans the letter and every excerpt for other customers' and employees' identifiers and blocks approval on any hit. Every decision has its evidence quote one click away, and the reviewer can toggle any span.
- **Audit log**: every pipeline step, tool call, model call (with tokens and cost) and reviewer action is recorded.
- **Synthetic data only**: reserved domains (`example.org/.net/.com`), documentation IP ranges, invalid phone numbers. No real personal data anywhere.
- **Honest residency label**: the UI reads provider, model, residency and ZDR status from the backend config. Today that reads "Global (serverless)" because Token Factory serverless endpoints show the region as Global. We never claim "EU-only". Production would use a dedicated eu-north1 endpoint, or self-host the open weights.
- **Not legal advice**: the letter's legal content comes from templates and the company's record of processing activities. The model writes only a short summary paragraph, so it cannot invent legal facts.

## 5. NVIDIA Nemotron bounty

NVIDIA Nemotron 3.5 Lightning is the agent brain of Sherlock. It:
1. extracts the request into a structured profile;
2. adjudicates identity between same-name customers;
3. runs a bounded, tool-using search (at most 8 tool calls) for indirect references the identifier sweep misses: descriptions, nicknames, product plus place;
4. classifies every candidate record with a verbatim evidence quote that code verifies;
5. proposes third-party spans for redaction;
6. writes the letter summary.

**Why it matters.** An access request is dozens to hundreds of short, structured decisions. A 3B-active MoE makes per-record triage affordable ($0.0039 per request) and fast (24.3 s median per request), so a DPO can check every decision instead of skimming.

**How we get the most out of it**: strict JSON schemas (thinking off), a bounded tool loop with state kept in code, parallel per-record calls, verbatim-evidence checks, deterministic validators and an automated leak check around the model, gpt-oss-120b as an independent judge, and an ablation that shows the search agent adds +8.9 points of recall (0.904 to 0.993) by finding the description-only records that keyword and identifier search miss.

## 6. Pitch slides

https://claude.ai/artifact/1Hka4LWRoZvENiZshc4yuK — 12 slides: problem (2–3), live demo (4), how it works (5), models and Token Factory (6), measured advantage (7–8), responsible design (9), business (10), why open weights (11), close (12). Speaker notes follow PRD §19.3. Bracketed placeholders (team names, DPO quote and figures, the ask) must be filled before presenting. TODO: share publicly and test in incognito.
