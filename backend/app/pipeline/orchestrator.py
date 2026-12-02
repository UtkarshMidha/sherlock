"""Run lifecycle (PRD §9.0): a plain async state machine. Shared by the stub and the real pipeline."""

import asyncio
import time
from contextlib import asynccontextmanager

from app import models as m
from app.cases import audit
from app.config import settings
from app.db import new_id, now_iso, session
from app.events import bus
from app.llm.client import agent_model_override, current_run, usage_by_run
from app.schemas import RunMetrics
from app.sources.directory import directory

STEP_LABELS = {"intake": "Reading the request", "resolve": "Identifying the requester", "search": "Searching all systems",
               "classify": "Checking every record", "redact": "Protecting third parties",
               "compose": "Drafting the Art. 15 response", "verify": "Quality and leak checks"}
SOURCE_DEFAULTS = {"crm": (["identity", "contact", "address"], "PA-01"), "order": (["order_history", "payment"], "PA-02"),
                   "ticket": (["support_case", "communication"], "PA-03"), "email": (["communication"], "PA-03"),
                   "chat": (["internal_note"], "PA-07"), "call": (["voice_call"], "PA-03"),
                   "newsletter": (["marketing_consent", "technical_identifiers"], "PA-04")}
_tasks: set[asyncio.Task] = set()


class Ctx:
    def __init__(self, case: m.Case, run_id: str, options: dict):
        self.case, self.run_id, self.options = case, run_id, options
        self.t0 = time.perf_counter()
        self.m = RunMetrics(items_scanned=len(directory().items))
        self._last_metrics = 0.0

    async def emit(self, type_: str, **kw) -> dict:
        return await bus.emit(self.run_id, type_, **kw)

    def metrics(self) -> RunMetrics:
        u = usage_by_run[self.run_id]
        self.m.duration_s = round(time.perf_counter() - self.t0, 2)
        self.m.llm_calls, self.m.tokens_in, self.m.tokens_out = u.llm_calls, u.tokens_in, u.tokens_out
        self.m.cost_usd, self.m.models = round(u.cost_usd, 6), list(u.models)
        return self.m

    async def emit_metrics(self, force: bool = True) -> None:
        if force or time.perf_counter() - self._last_metrics >= 1.0:
            self._last_metrics = time.perf_counter()
            await self.emit("metrics", metrics=self.metrics().model_dump())

    async def tool(self, step: str, tool: str, args: dict, result_count: int, duration_ms: int) -> None:
        self.m.tool_calls += 1
        await self.emit("tool_call", step=step, tool=tool, args=args, result_count=result_count, duration_ms=duration_ms)
        await asyncio.to_thread(audit, self.case.id, "tool_call", f"{tool}({args}) -> {result_count}", run_id=self.run_id,
                                actor="agent")

    @asynccontextmanager
    async def step(self, sid: str):
        t = time.perf_counter()
        await self.emit("step_started", step=sid, label=STEP_LABELS[sid])
        holder = {"summary": ""}
        yield holder
        await self.emit_metrics()
        ms = int((time.perf_counter() - t) * 1000)
        await self.emit("step_completed", step=sid, summary=holder["summary"], duration_ms=ms)
        await asyncio.to_thread(audit, self.case.id, "step_completed", f"{sid}: {holder['summary']}", run_id=self.run_id)


def save_results(ctx: Ctx, findings: list[dict], spans: list[dict]) -> None:
    with session() as db:
        for f in findings:
            db.add(m.Finding(run_id=ctx.run_id, case_id=ctx.case.id, **f))
        for s in spans:
            db.add(m.Span(run_id=ctx.run_id, case_id=ctx.case.id, **s))
        db.commit()


def update_case(case_id: str, **kw) -> m.Case:
    with session() as db:
        c = db.get(m.Case, case_id)
        for k, v in kw.items():
            setattr(c, k, v)
        c.updated_at = now_iso()
        db.add(c)
        db.commit()
        return c


def start_run(case: m.Case, options: dict | None = None) -> str:
    run_id, _ = launch(case, options)
    return run_id


def launch(case: m.Case, options: dict | None = None) -> tuple[str, asyncio.Task]:
    run_id = new_id("run")
    mode = (options or {}).get("pipeline_mode") or settings.pipeline_mode
    with session() as db:
        db.add(m.Run(id=run_id, case_id=case.id, status="running", started_at=now_iso(), pipeline_mode=mode, options=options))
        db.commit()
    case = update_case(case.id, status="running", latest_run_id=run_id)
    bus.open(run_id)
    t = asyncio.create_task(execute(case, run_id, mode, options or {}))
    _tasks.add(t)
    t.add_done_callback(_tasks.discard)
    return run_id, t


async def execute(case: m.Case, run_id: str, mode: str, options: dict) -> None:
    current_run.set(run_id)
    if options.get("agent_model"):
        agent_model_override.set(options["agent_model"])
    ctx = Ctx(case, run_id, options)
    try:
        await ctx.emit("run_started", case_id=case.id)
        await asyncio.to_thread(audit, case.id, "run_started", f"Run {run_id} started ({mode})", run_id=run_id)
        if mode == "stub":
            from app.pipeline.stub import run_stub
            await run_stub(ctx)
        else:
            from app.pipeline.real import run_real
            await run_real(ctx)
        met = ctx.metrics()
        with session() as db:
            r = db.get(m.Run, run_id)
            r.status, r.finished_at, r.metrics = "completed", now_iso(), met.model_dump()
            db.add(r)
            db.commit()
        update_case(case.id, status="review", stats={"items_included": met.items_included, "needs_review": met.needs_review,
                                                     "redactions": met.redactions})
        await asyncio.to_thread(audit, case.id, "run_completed",
                                f"{met.items_included} records, {met.redactions} redactions in {met.duration_s:.0f}s",
                                run_id=run_id, model=", ".join(met.models) or None, tokens=met.tokens_in + met.tokens_out,
                                cost_usd=met.cost_usd)
        await ctx.emit("run_completed", metrics=met.model_dump())
    except Exception as e:  # any crash -> run_failed (A12)
        msg = f"{type(e).__name__}: {str(e)[:300]}"
        with session() as db:
            r = db.get(m.Run, run_id)
            r.status, r.finished_at, r.error, r.metrics = "failed", now_iso(), msg, ctx.metrics().model_dump()
            db.add(r)
            db.commit()
        update_case(case.id, status="failed")
        await asyncio.to_thread(audit, case.id, "run_failed", msg, run_id=run_id)
        await ctx.emit("run_failed", error=msg)
