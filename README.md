# 🔎 Sherlock

> Every trace, every case. GDPR access requests answered completely, on open models.

**Built by [Utkarsh Midha (@UtkarshMidha)](https://github.com/UtkarshMidha) and [Nishank Satish (@NishankKS)](https://github.com/NishankKS)** · 💻 **Finalist, Accel AI Innovate Berlin Hackathon** (team Orange Whiskey, 2 December 2026)

**[▶ Live app](https://sherlock-gdpr.vercel.app)** (for the recorded replay: **Settings → Data source → Replay**) · **[🖥️ Pitch slides](https://sherlock-gdpr.vercel.app/pitch.html)** · **[🎬 Demo video](#-demo-video)** · **[📸 Walkthrough](WALKTHROUGH.md)**

## 💭 Imagine this

Have you ever wanted to know what data a company holds about you? In Europe it
is simple: you ask, and under GDPR (Art. 15) they have to answer, as a rule
within one month.

**Now imagine you are on the other side.** The email lands in your inbox:
"Send me every piece of data you hold about me." You have to go through the
CRM, the shop, mailboxes, tickets, chat and call notes. You have to work out
which Anna Schmidt is asking, find the note that only says "the blender lady
from Altona", and black out everyone else. Miss a record and the answer is
incomplete. Leave in someone else's data and you have caused a breach.

**Sherlock does that legwork.** It reads the request, searches seven systems,
blacks out other people and drafts the full response for a human to approve.

![Sherlock: an access request arrives, identity is verified, the agent searches every system and a redacted response is approved](docs/media/demo.gif)

*Anna asks "What do you have on me?". Step-by-step tour: **[WALKTHROUGH.md](WALKTHROUGH.md)**.*

## 🎬 Demo video

[![Watch the 2-minute Sherlock demo](docs/media/poster.png)](docs/media/sherlock-demo.mp4)

**[▶ Watch the demo (2:13, with voiceover)](docs/media/sherlock-demo.mp4)** · [Google Drive mirror](https://drive.google.com/file/d/1p14_ULm70mOiAkDd9-G20l-KiClQI2Ou/view)

## 📊 Results

Measured on 12 synthetic requesters, 654 records, 136 gold records and 197 labelled third-party spans.

| System | Record recall | Record precision | Other person's records sent | Third-party leaks | Cost / request |
| :-- | --: | --: | --: | --: | --: |
| Keyword search + Microsoft Presidio | 0.765 | 0.897 | 12 | 113 | $0 |
| Sherlock (without search agent) | 0.904 | 1.000 | 0 | 0 | $0.0016 |
| **Sherlock (Nemotron 3.5 Lightning)** | **0.993** | **1.000** | **0** | **0** | **$0.0040** |
| Sherlock (Claude Haiku 5.5) | 1.000 | 1.000 | 0 | 0 | $0.0145 |
| Sherlock (GPT-5.4 mini) | 1.000 | 1.000 | 0 | 0 | $0.0487 |
| Sherlock (Claude Sonnet 5.5) | 1.000 | 1.000 | 0 | 0 | $0.3126 |

On text the small open model matches the closed models on precision and leaks,
trails by 0.7 points of recall, and costs 3.6 to 77 times less. Caveats: the data
is synthetic and the prompts were tuned on Nemotron. All eight systems and the
image benchmark: [`docs/eval/results.md`](docs/eval/results.md), [`docs/eval/vision.md`](docs/eval/vision.md).

## ✨ Key features

- **Tells look-alikes apart.** Two Anna Schmidts and an Anna Schmitt are excluded, with the reason shown.
- **Finds records with no name in them.** A tool-using search agent finds "the blender lady from Altona".
- **Evidence for every decision.** Each record carries a quote that code checks verbatim.
- **Redacts other people.** Span-level redaction in text and images, plus an automated leak check that blocks approval.
- **Reads scans and letters.** A vision model transcribes images and locates names to black out.
- **Human in the loop twice.** Identity before the search, approval before anything is sent.
- **No invented law.** Legal text comes from templates and the record of processing activities.
- **Full audit log.** Every step, tool call, model call (tokens and cost) and reviewer action.
- **Runs without cloud keys.** Replay mode plays back a recorded real run.
- **Cost kill switch.** The backend makes no model calls and rejects writes unless `LLM_ENABLED=true`.

## ⚙️ How it works

**The model proposes, the code disposes.** Deterministic identifier sweeps,
regex and directory redaction, and the leak check surround every model call.

![How Sherlock works: request, read, a person verifies identity, search, classify, redact, draft and check, a person approves](docs/media/how-it-works.png)

## 🏗️ Architecture

![Sherlock architecture: reviewer, mailbox and seven company systems feed a Next.js app, FastAPI pipeline and Postgres, which call four models on Nebius Token Factory](docs/media/architecture.png)

| Job | Model |
| :-- | :-- |
| Agent: read, identify, search, classify, redact | NVIDIA Nemotron 3.5 Lightning |
| Images and scanned letters | NVIDIA Nemotron 3.5 Super VL |
| Independent QA judge | gpt-oss-120b |
| Multilingual retrieval | Qwen3-Embedding-8B |

Closed models were used only as evaluation baselines. The app shows data
residency as reported by the backend; the hackathon deployment used serverless
endpoints labelled "Global (serverless)".

## 🧱 Technology stack

- **Backend:** Python 3.12, FastAPI, Pydantic v2, SQLModel, psycopg 3, pgvector, uv
- **Frontend:** Next.js 16, React 19, TypeScript (strict), Tailwind CSS 4, shadcn/ui, framer-motion, GSAP
- **Integrations:** n8n workflows, Stripe Payment Link hooks, Vercel, Render

## 📁 Repository structure

```text
.
├── backend/
│   ├── app/            API, pipeline, LLM client and cost ledger, legal templates
│   ├── data/           synthetic company (7 systems) and ground-truth labels
│   ├── eval/           benchmark runner, Presidio baseline, vision benchmark
│   ├── scripts/        data generation, DB seed, smoke and end-to-end tests
│   └── tests/
├── frontend/           Next.js app (live, replay and mock modes)
├── integrations/       n8n workflows, voiceover script
└── docs/               PRD, eval results, progress logs, media
```

## 🚀 Quick start

**No keys needed (replay of a recorded run):**

```bash
cd frontend
npm install
NEXT_PUBLIC_API_MODE=replay npm run dev     # http://localhost:3000
```

**Full stack** (needs a Nebius Token Factory key and Postgres with pgvector):

```bash
docker run -d -p 5432:5432 -e POSTGRES_PASSWORD=postgres pgvector/pgvector:pg16

cd backend
cp .env.example .env                        # add NEBIUS_API_KEY and DATABASE_URL (LLM_ENABLED=true)
uv sync
uv run python -m scripts.seed_db --reset
uv run uvicorn app.main:app --port 8000

cd ../frontend
cp .env.example .env.local                  # NEXT_PUBLIC_API_MODE=live, NEXT_PUBLIC_LIVE_ENABLED=1
npm run dev
```

## 🧪 Testing

```bash
cd backend && uv run pytest -q              # 14 passed
cd frontend && npm run lint && npm run build
```

## 🚧 Known limits

- Synthetic data only: one fictional company, 12 evaluation requesters. It has not been tested on real company data.
- No authentication or multi-tenancy; this is a hackathon build.
- The seven source systems are files loaded into Postgres, not live connectors.
- The image benchmark is a small sanity check (5 images, 3 repeats): 14 of 18 third-party names fully hidden.
- Drafts need review by a privacy professional. Not legal advice.

## 📜 Provenance

Built in one day at the **Accel AI Innovate Berlin Hackathon**, 2 December 2026, by
two people working in parallel:
**[Utkarsh Midha](https://github.com/UtkarshMidha)** and
**[Nishank Satish](https://github.com/NishankKS)**. The build spec is
[`docs/PRD.md`](docs/PRD.md). All people, companies and records are invented.
