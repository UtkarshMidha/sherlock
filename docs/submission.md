# Auskunft: submission answers

> Working draft. Every number marked **TODO** is filled in from Track A's measured eval (`backend/eval/results/latest.md`). Do not submit a TODO. Numbers marked *(verify)* come from desk research and must be checked against the source before they go on a slide.

**Links**
- Live product: TODO (Vercel URL)
- Replay fallback (works with the backend off): TODO (Vercel URL + `/settings` → Replay)
- Pitch slides: TODO
- Repo: https://github.com/NishankKS/NishankKS-Auskunft
- Eval table: `backend/eval/results/latest.md` (TODO: link on GitHub once merged)

---

## 1. Problem and company

**The problem.** Under Art. 15 GDPR anyone can ask a company for every piece of personal data it holds about them. The company has one month to answer (Art. 12(3)). The answer must be complete: purposes, recipients by name (CJEU C-154/21), retention, sources, and a faithful copy of the data (C-487/21). It must also not leak anyone else's data (Art. 15(4)).

**The user.** The privacy lead or data-protection officer (DPO) at an EU company with 50–2,000 employees, often doing this on top of another job. The buyer channel is external DPO firms (externe Datenschutzbeauftragte), each serving dozens of SMEs.

**How often, and what they do today.** Each request means searching mailboxes, the CRM, the shop, tickets, chat and call notes by hand, deciding which records belong to *this* person when names collide, blacking out everyone else, mapping it to the record of processing activities, and drafting the letter. TODO: one DPO quote, hours per request and requests per month from our own conversations. Two ways to fail: miss data (complaints, damages under Art. 82, fines up to 4% of turnover under Art. 83(5)(b)) or send someone else's data, which is itself a reportable breach (Art. 33). The tempting shortcut, pasting mailboxes into a consumer chatbot, creates a new transfer risk.

**What Auskunft does.** An access request arrives by email. Auskunft identifies the requester (and excludes look-alikes with the same name), searches seven systems, including an agent that finds indirect references such as "the blender lady from Altona", classifies every candidate record with a verbatim evidence quote, redacts third parties at span level, and drafts the complete Art. 15 package in German with an English preview. A human verifies identity before the run and approves before anything is sent.

**Would they pay.** Pricing hypothesis (to validate): Starter €149/month (10 requests), Business €499/month (50 requests, API/n8n), DPO Partner €12 per request, white-label. Stripe test-mode links are live on the pricing page. TODO: willingness-to-pay signal from DPO conversations.

**Why it could be a company.** The hard part of privacy operations is item-level triage and redaction in messy German business data, not ticketing. The same engine extends to erasure and rectification requests, RoPA upkeep, DPIA drafts and breach triage (the 72-hour Art. 33 clock). Distribution runs through DPO firms, each of which brings dozens of SME clients.

## 2. Models and Token Factory

All product-path models run on **Nebius Token Factory** with zero data retention enabled.

| Model | Role | Why this model |
|---|---|---|
| **NVIDIA Nemotron 3.5 Lightning** (`nvidia/Nemotron-3_5-Lightning`) | Agent brain: request extraction, identity adjudication between same-name customers, bounded tool-using search (`search_items`, `get_item`, `finish`), per-record classification, third-party span proposals, letter summary | An access request is dozens to hundreds of short structured decisions. A 3B-active MoE makes per-record triage cheap and fast. Native tool calling and JSON schema output work on Token Factory (verified in our A0 capability check). |
| **gpt-oss-120b** (`openai/gpt-oss-120b`) | Independent QA judge on the redacted package | A different, larger model checks the small model's output, so one model never grades itself. |
| **Qwen3-Embedding-8B** (`Qwen/Qwen3-Embedding-8B`, 4096 dims) | Semantic search over ~650 records in Postgres + pgvector | Multilingual (German and English records), served on the same platform. |

**Why several.** Each job gets the smallest model that does it well: a fast agent for volume, a large judge for an independent second opinion, a dedicated embedding model for retrieval. Code wraps the models: deterministic identifier sweeps, regex and directory redaction, an automated leak check. The LLM proposes and the code disposes.

**Closed models.** TODO (Track A): name the closed model used as `closed_model` in the eval, if any. It runs **only as a benchmark baseline on synthetic data**, never in the product path.

## 3. Measurable model advantage

Dataset: 12 synthetic requesters, TODO records, TODO labelled third-party spans. Fully synthetic, generated with a fixed seed.

| System | Item recall | Different-person records | Third-party leaks | Redaction F1 | $ per request | Median s |
|---|---|---|---|---|---|---|
| Auskunft (Nemotron 3.5 Lightning) | TODO | TODO | TODO | TODO | TODO | TODO |
| Without the search agent (ablation) | TODO | TODO | TODO | TODO | TODO | TODO |
| Keyword search + Presidio (today's practice) | TODO | TODO | TODO | TODO | 0 | TODO |
| Closed model, same pipeline | TODO | TODO | TODO | TODO | TODO | TODO |

Full table and definitions: `backend/eval/results/latest.md` (TODO link). Metric definitions: PRD §13.2. Live demo case: TODO s end to end, TODO $ model cost, 0 leaks (automated leak check).

## 4. Responsible design

- **Human in the loop twice**: identity must be verified by a person before a run (Art. 12(6)); the package must be approved by a person before sending. Approval is blocked while any QA check fails, and warnings need an explicit override.
- **Zero-leak redaction**: span-level redaction of third parties (Art. 15(4)); the requester's own data is never redacted. An automated leak check scans the letter and every excerpt for other customers' and employees' identifiers and blocks approval on any hit. Every decision has its evidence quote one click away, and the reviewer can toggle any span.
- **Audit log**: every pipeline step, tool call, model call (with tokens and cost) and reviewer action is recorded.
- **Synthetic data only**: reserved domains (`example.org/.net/.com`), documentation IP ranges, invalid phone numbers. No real personal data anywhere.
- **Honest residency label**: the UI reads provider, model, residency and ZDR status from the backend config. Today that reads "Global (serverless)" because Token Factory serverless endpoints show the region as Global. We never claim "EU-only". Production would use a dedicated eu-north1 endpoint, or self-host the open weights.
- **Not legal advice**: the letter's legal content comes from templates and the company's record of processing activities. The model writes only a short summary paragraph, so it cannot invent legal facts.

## 5. NVIDIA Nemotron bounty

NVIDIA Nemotron 3.5 Lightning is the agent brain of Auskunft. It:
1. extracts the request into a structured profile;
2. adjudicates identity between same-name customers;
3. runs a bounded, tool-using search (at most 8 tool calls) for indirect references the identifier sweep misses: descriptions, nicknames, product plus place;
4. classifies every candidate record with a verbatim evidence quote that code verifies;
5. proposes third-party spans for redaction;
6. writes the letter summary.

**Why it matters.** An access request is dozens to hundreds of short, structured decisions. A 3B-active MoE makes per-record triage affordable (TODO $ per request) and fast (TODO s p50), so a DPO can check every decision instead of skimming.

**How we get the most out of it**: strict JSON schemas (thinking off), a bounded tool loop with state kept in code, parallel per-record calls, verbatim-evidence checks, deterministic validators and an automated leak check around the model, gpt-oss-120b as an independent judge, and an ablation that shows the search agent adds TODO recall on indirect references.

## 6. Pitch slides

TODO: public link, tested in an incognito window. Covers all six criteria in 5 minutes including the live demo (PRD §19.3).
