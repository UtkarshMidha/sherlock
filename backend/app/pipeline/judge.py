"""LLM judge QA check (PRD §9.7, FR-26): gpt-oss-120b reviews the redacted package."""

import asyncio

from pydantic import BaseModel, Field

from app import models as m
from app.config import settings
from app.db import session
from app.llm.client import LLMError, chat_json
from app.pipeline.compose import build_package
from app.pipeline.verify import package_texts

PROMPT = """Review this redacted draft response to a GDPR access request (Art. 15).
Check: elements (a)-(h) present and consistent, no visible third-party personal data (labels like [Person 1] or [E-Mail] are
correct redactions; the requester's own data must stay visible), clear language, no legal advice.
Return {"score": 1-5, "issues": ["..."]} with at most 5 short issues."""


class Verdict(BaseModel):
    score: int = Field(ge=1, le=5)
    issues: list[str]


async def judge_package(case: m.Case, run_id: str) -> dict:
    with session() as db:
        pkg = dict(db.get(m.PackageRow, case.id).json_)
    a = pkg["art15"]
    body = "\n\n".join(package_texts(pkg))[:24000]
    art = (f"Purposes: {[p['name'] for p in a['purposes']]}\nCategories: {[c['label'] for c in a['categories']]}\n"
           f"Recipients: {[r['name'] for r in a['recipients']]}\nRetention: {[r['period'] for r in a['retention']]}\n"
           f"Sources: {a['sources']}\nAutomated decisions: {a['automated_decisions']}\nTransfers: {a['transfers']}\n"
           f"Rights: {a['rights'][:200]}\nComplaint: {a['complaint']}")
    try:
        v = await asyncio.wait_for(chat_json(
            "judge", [{"role": "system", "content": PROMPT}, {"role": "user", "content": f"{art}\n\n{body}"}],
            Verdict, model=settings.model_judge, max_tokens=1500, extra={"reasoning_effort": "low"}), timeout=25)
        j = {"status": "pass" if v.score >= 4 else "warn",
             "detail": f"Score {v.score}/5" + (": " + "; ".join(i[:160] for i in v.issues[:5]) if v.issues else "")}
    except (LLMError, TimeoutError) as e:
        j = {"status": "skipped", "detail": f"Judge unavailable ({type(e).__name__})"}
    with session() as db:
        row = db.get(m.PackageRow, case.id)
        row.json_ = {**row.json_, "_judge": j}
        db.add(row)
        db.commit()
    return await asyncio.to_thread(build_package, case, run_id)
