"""All endpoints of PRD §10.3."""

import asyncio
import json

import httpx
from dateutil.parser import isoparse
from fastapi import APIRouter, BackgroundTasks, Request
from fastapi.responses import JSONResponse, Response, StreamingResponse
from sqlmodel import select

from app import cases as cs
from app import models as m
from app import schemas as s
from app.config import BACKEND_DIR, settings
from app.db import now_iso, session
from app.events import TERMINAL, bus
from app.legal.texts import KIND_LABEL
from app.pipeline.compose import build_package, get_settings
from app.pipeline.orchestrator import start_run
from app.pipeline.policy import redacted_text
from app.sources.directory import directory
from app.vision import image_path, image_redaction, redact_png, transcribe

LETTER_IMAGE = "letter_S05.png"

router = APIRouter(prefix="/api")
RESULTS = BACKEND_DIR / "eval" / "results"


class ApiError(Exception):
    def __init__(self, status: int, code: str, message: str):
        self.status, self.code, self.message = status, code, message


def err_response(e: ApiError) -> JSONResponse:
    return JSONResponse({"error": {"code": e.code, "message": e.message}}, status_code=e.status)


def get_case(case_id: str) -> m.Case:
    with session() as db:
        c = db.get(m.Case, case_id)
    if not c:
        raise ApiError(404, "not_found", f"case {case_id} not found")
    return c


# ---- health ------------------------------------------------------------------
@router.get("/health", response_model=s.Health)
def health() -> s.Health:
    return s.Health(pipeline_mode="stub" if settings.pipeline_mode == "stub" else "real", provider=settings.provider_label,
                    models=s.HealthModels(agent=settings.model_agent, embed=settings.model_embed, judge=settings.model_judge),
                    endpoint_label=settings.endpoint_label, data_residency=settings.data_residency_label,
                    zdr_enabled=settings.zdr_enabled)


# ---- cases -------------------------------------------------------------------
@router.get("/cases", response_model=list[s.CaseSummary])
def list_cases() -> list[s.CaseSummary]:
    with session() as db:
        rows = db.exec(select(m.Case).where(m.Case.is_eval.is_(False)).order_by(m.Case.received_at.desc())).all()
    return [cs.summary(c) for c in rows]


@router.post("/cases", response_model=s.CaseDetail)
@router.post("/intake/email", response_model=s.CaseDetail)
async def create_case(req: s.CreateCaseRequest) -> s.CaseDetail:
    return cs.detail(await cs.create_case(req))


@router.get("/cases/{case_id}", response_model=s.CaseDetail)
def case_detail(case_id: str) -> s.CaseDetail:
    return cs.detail(get_case(case_id))


@router.post("/cases/{case_id}/verify", response_model=s.CaseDetail)
def verify(case_id: str, req: s.VerifyRequest) -> s.CaseDetail:
    get_case(case_id)
    with session() as db:
        c = db.get(m.Case, case_id)
        c.identity_verified, c.verification_method = req.verified, req.method if req.verified else None
        if c.status in ("new", "verified"):
            c.status = "verified" if req.verified else "new"
        c.updated_at = now_iso()
        db.add(c)
        db.commit()
    cs.audit(case_id, "identity_verified" if req.verified else "identity_unverified", f"method: {req.method}", actor="reviewer")
    return cs.detail(get_case(case_id))


@router.post("/cases/{case_id}/runs", status_code=202)
async def create_run(case_id: str) -> dict:
    c = await asyncio.to_thread(get_case, case_id)
    if not c.identity_verified:
        raise ApiError(409, "identity_not_verified", "Verify the requester's identity before running")
    if c.status == "running":
        raise ApiError(409, "run_in_progress", f"run {c.latest_run_id} is still running")
    return {"run_id": start_run(c)}


# ---- runs --------------------------------------------------------------------
def get_run(run_id: str) -> m.Run:
    with session() as db:
        r = db.get(m.Run, run_id)
    if not r:
        raise ApiError(404, "not_found", f"run {run_id} not found")
    return r


def run_out(r: m.Run) -> s.Run:
    return s.Run(id=r.id, case_id=r.case_id, status=r.status, started_at=r.started_at, finished_at=r.finished_at,
                 metrics=s.RunMetrics(**r.metrics) if r.metrics else None, error=r.error)


@router.get("/runs/{run_id}", response_model=s.Run)
def run_detail(run_id: str) -> s.Run:
    return run_out(get_run(run_id))


def db_events(run_id: str, from_seq: int) -> list[dict]:
    with session() as db:
        rows = db.exec(select(m.RunEvent).where(m.RunEvent.run_id == run_id, m.RunEvent.seq > from_seq)
                       .order_by(m.RunEvent.seq)).all()
    return [{"seq": r.seq, "ts": r.ts, "run_id": r.run_id, "type": r.type, **(r.payload or {})} for r in rows]


def sse(ev: dict) -> str:
    return f"id: {ev['seq']}\ndata: {json.dumps(ev, ensure_ascii=False)}\n\n"


@router.get("/runs/{run_id}/events")
async def run_events(run_id: str, request: Request, from_seq: int = 0):
    await asyncio.to_thread(get_run, run_id)
    last_id = request.headers.get("last-event-id")
    if last_id and last_id.isdigit():
        from_seq = max(from_seq, int(last_id))

    async def gen():
        last = from_seq
        sub = bus.subscribe(run_id)
        if sub:  # live in this process: replay from memory, then stream
            st, q = sub
            try:
                for ev in list(st.events):
                    if ev["seq"] > last:
                        last = ev["seq"]
                        yield sse(ev)
                        if ev["type"] in TERMINAL:
                            return
                while True:
                    try:
                        ev = await asyncio.wait_for(q.get(), timeout=15)
                    except TimeoutError:
                        yield ": keep-alive\n\n"
                        continue
                    if ev["seq"] <= last:
                        continue
                    last = ev["seq"]
                    yield sse(ev)
                    if ev["type"] in TERMINAL:
                        return
            finally:
                st.subscribers.discard(q)
        else:  # finished run, or run owned by another process: replay from the DB, poll until terminal
            idle = 0.0
            while True:
                evs = await asyncio.to_thread(db_events, run_id, last)
                for ev in evs:
                    last = ev["seq"]
                    yield sse(ev)
                    if ev["type"] in TERMINAL:
                        return
                r = await asyncio.to_thread(get_run, run_id)
                if r.status != "running" and not evs:
                    return
                await asyncio.sleep(0.5)
                idle = 0.0 if evs else idle + 0.5
                if idle >= 15:
                    idle = 0.0
                    yield ": keep-alive\n\n"

    return StreamingResponse(gen(), media_type="text/event-stream",
                             headers={"Cache-Control": "no-cache", "X-Accel-Buffering": "no", "Connection": "keep-alive"})


# ---- findings, items, spans --------------------------------------------------
def finding_out(f: m.Finding) -> s.Finding:
    it = directory().items[f.item_id]
    return s.Finding(item_id=f.item_id, source=it["source"], title=it["title"], timestamp=it["timestamp"], relation=f.relation,
                     confidence=f.confidence, included=f.included, needs_review=f.needs_review,
                     reviewer_override=f.reviewer_override, categories=f.categories or [],
                     processing_activity_id=f.processing_activity_id, rationale=f.rationale, evidence_quote=f.evidence_quote,
                     evidence_verified=f.evidence_verified, found_by=f.found_by or [], redaction_count=f.redaction_count)


def latest_run_id(case_id: str, run_id: str | None = None) -> str:
    rid = run_id or get_case(case_id).latest_run_id
    if not rid:
        raise ApiError(404, "not_found", "case has no run yet")
    return rid


@router.get("/cases/{case_id}/findings", response_model=list[s.Finding])
def findings(case_id: str, run_id: str | None = None) -> list[s.Finding]:
    rid = run_id or get_case(case_id).latest_run_id
    if not rid:
        return []
    with session() as db:
        rows = db.exec(select(m.Finding).where(m.Finding.run_id == rid)).all()
    out = [finding_out(f) for f in rows]
    return sorted(out, key=lambda f: (not f.included, f.timestamp))


def item_detail(item_id: str, run_id: str | None, case_id: str | None = None) -> s.ItemDetail:
    it = directory().items.get(item_id)
    if not it:
        raise ApiError(404, "not_found", f"item {item_id} not found")
    spans, f = [], None
    if run_id:
        with session() as db:
            spans = db.exec(select(m.Span).where(m.Span.run_id == run_id, m.Span.item_id == item_id)).all()
            f = db.get(m.Finding, (run_id, item_id))
    sp = sorted([s.Span(**x.model_dump(exclude={"run_id", "case_id"})) for x in spans], key=lambda x: x.start)
    img = f"/api/cases/{case_id}/items/{item_id}/image" if it["metadata"].get("image") and case_id else None
    return s.ItemDetail(item_id=item_id, source=it["source"], title=it["title"], timestamp=it["timestamp"], text=it["text"],
                        metadata=it["metadata"], spans=sp, redacted_text=redacted_text(it["text"], [x.model_dump() for x in sp]),
                        finding=finding_out(f) if f else None, image_url=img, redacted_image_url=img and img + "?redacted=1")


@router.get("/cases/{case_id}/items/{item_id}", response_model=s.ItemDetail)
def item(case_id: str, item_id: str) -> s.ItemDetail:
    return item_detail(item_id, get_case(case_id).latest_run_id, case_id)


@router.get("/cases/{case_id}/items/{item_id}/image")
async def item_image(case_id: str, item_id: str, redacted: bool = False) -> Response:
    """Image records (Nemotron 3.5 Super VL). redacted=1: boxes for the current redact spans, so reviewer edits apply."""
    it = directory().items.get(item_id)
    if not it or not it["metadata"].get("image"):
        raise ApiError(404, "not_found", f"no image for {item_id}")
    name = it["metadata"]["image"]
    if not redacted:
        return Response(image_path(name).read_bytes(), media_type="image/png")
    rid = get_case(case_id).latest_run_id
    with session() as db:
        sps = [x.model_dump() for x in db.exec(select(m.Span).where(m.Span.run_id == rid, m.Span.item_id == item_id)).all()] if rid else []
    boxes, _ = await image_redaction(it, sps)
    return Response(redact_png(name, boxes), media_type="image/png", headers={"Cache-Control": "no-store"})


def mark_dirty(case_id: str) -> None:
    with session() as db:
        row = db.get(m.PackageRow, case_id)
        if row:
            row.dirty = True
            db.add(row)
            db.commit()


@router.patch("/cases/{case_id}/findings/{item_id}", response_model=s.Finding)
def patch_finding(case_id: str, item_id: str, req: s.FindingPatch) -> s.Finding:
    rid = latest_run_id(case_id)
    with session() as db:
        f = db.get(m.Finding, (rid, item_id))
        if not f:
            raise ApiError(404, "not_found", f"no finding for {item_id}")
        changes = []
        if req.included is not None and req.included != f.included:
            f.included = req.included
            changes.append(f"included={req.included}")
        if req.needs_review is False and f.needs_review:
            f.needs_review = False
            changes.append("review confirmed")
        f.reviewer_override = True
        db.add(f)
        db.commit()
    if req.included:
        from app.pipeline.redact import ensure_spans
        ensure_spans(get_case(case_id), rid, item_id)
    cs.audit(case_id, "finding_override", f"{item_id}: {', '.join(changes) or 'no change'}", run_id=rid, actor="reviewer")
    mark_dirty(case_id)
    with session() as db:
        return finding_out(db.get(m.Finding, (rid, item_id)))


@router.patch("/cases/{case_id}/spans/{span_id}", response_model=s.Span)
def patch_span(case_id: str, span_id: str, req: s.SpanPatch) -> s.Span:
    rid = latest_run_id(case_id)
    with session() as db:
        sp = db.get(m.Span, (rid, span_id))
        if not sp:
            raise ApiError(404, "not_found", f"span {span_id} not found")
        old = sp.action
        sp.action = req.action
        if sp.kind == "subject_data" and req.action == "redact":
            sp.kind = "other_identifier"
        if req.action == "redact" and not sp.replacement:
            lang = (get_case(case_id).request_profile or {}).get("language") or "de"
            lab = KIND_LABEL[lang]
            sp.replacement = lab["person"].format(n="?") if sp.kind == "third_party_person" else lab.get(sp.kind, lab["other_identifier"])
        sp.origin = "reviewer"
        db.add(sp)
        f = db.get(m.Finding, (rid, sp.item_id))
        if f:
            f.reviewer_override = True
            db.add(f)
        db.commit()
        out = s.Span(**sp.model_dump(exclude={"run_id", "case_id"}))
    cs.audit(case_id, "span_override", f"{span_id}: {old} -> {req.action}", run_id=rid, actor="reviewer")
    mark_dirty(case_id)
    return out


# ---- package, approve, export, audit ------------------------------------------
def package_for(case_id: str) -> dict:
    c = get_case(case_id)
    if not c.latest_run_id:
        raise ApiError(404, "not_found", "no package yet")
    with session() as db:
        row = db.get(m.PackageRow, case_id)
        run = db.get(m.Run, c.latest_run_id)
    if run and run.status != "completed" and not row:
        raise ApiError(404, "not_found", "package not ready")
    if not row or row.dirty or row.run_id != c.latest_run_id:
        return build_package(c, c.latest_run_id)
    return row.json_


@router.get("/cases/{case_id}/package", response_model=s.Package)
def package(case_id: str):
    return package_for(case_id)


async def fire_webhook(payload: dict, case_id: str) -> None:
    try:
        async with httpx.AsyncClient(timeout=10) as client:
            r = await client.post(settings.n8n_outbound_webhook_url, json=payload)
        cs.audit(case_id, "webhook_sent", f"n8n on-approval webhook: HTTP {r.status_code}")
    except Exception as e:
        cs.audit(case_id, "webhook_failed", f"n8n webhook failed: {type(e).__name__}")


@router.post("/cases/{case_id}/approve", response_model=s.CaseDetail)
def approve(case_id: str, req: s.ApproveRequest, bg: BackgroundTasks) -> s.CaseDetail:
    pkg = package_for(case_id)
    qa = pkg["qa"]
    if not qa["passed"]:
        fails = [c["id"] for c in qa["checks"] if c["status"] == "fail"]
        raise ApiError(409, "qa_failed", f"QA failed: {', '.join(fails)}")
    warns = [c["id"] for c in qa["checks"] if c["status"] == "warn"]
    if warns and not req.override_warnings:
        raise ApiError(409, "qa_failed", f"QA warnings need override_warnings=true: {', '.join(warns)}")
    c = get_case(case_id)
    with session() as db:
        row = db.get(m.Case, case_id)
        row.status, row.updated_at = "approved", now_iso()
        db.add(row)
        db.commit()
    note = f" · note: {req.note}" if req.note else ""
    cs.audit(case_id, "approved", f"Approved by {req.reviewer}{' (warnings overridden)' if warns else ''}{note}",
             run_id=c.latest_run_id, actor="reviewer")
    if settings.n8n_outbound_webhook_url:
        sm = cs.summary(c)
        bg.add_task(fire_webhook, {"event": "package_approved", "case_id": case_id, "requester_name": sm.requester_name,
                                   "requester_email": sm.requester_email, "due_at": c.due_at,
                                   "export_url": f"{settings.public_api_base_url}/api/cases/{case_id}/export.json"}, case_id)
    return cs.detail(get_case(case_id))


@router.get("/cases/{case_id}/export.json")
def export_json(case_id: str):
    pkg = s.Package(**package_for(case_id)).model_dump(mode="json")
    return JSONResponse(pkg, headers={"Content-Disposition": f'attachment; filename="sherlock-{case_id}.json"'})


def audit_list(case_id: str) -> list[s.AuditEvent]:
    with session() as db:
        rows = db.exec(select(m.AuditEvent).where(m.AuditEvent.case_id == case_id).order_by(m.AuditEvent.ts)).all()
    return [s.AuditEvent(**r.model_dump()) for r in rows]


@router.get("/cases/{case_id}/audit", response_model=list[s.AuditEvent])
def audit(case_id: str) -> list[s.AuditEvent]:
    get_case(case_id)
    return audit_list(case_id)


# ---- benchmark, golden export --------------------------------------------------
def load_benchmark() -> dict | None:
    p, v = RESULTS / "latest.json", RESULTS / "vision.json"
    if not p.exists():
        return None
    b = json.loads(p.read_text())
    if v.exists():
        b["vision"] = json.loads(v.read_text())
    return b


@router.get("/benchmark", response_model=s.BenchmarkResult)
def benchmark():
    b = load_benchmark()
    if not b:
        raise ApiError(404, "not_found", "no eval results yet")
    return b


@router.get("/runs/{run_id}/export", response_model=s.GoldenRun)
def export_run(run_id: str):
    r = get_run(run_id)
    c = get_case(r.case_id)
    evs = db_events(run_id, 0)
    t0 = isoparse(evs[0]["ts"]) if evs else None
    for ev in evs:
        ev["offset_ms"] = int((isoparse(ev["ts"]) - t0).total_seconds() * 1000)
    with session() as db:
        fs = db.exec(select(m.Finding).where(m.Finding.run_id == run_id)).all()
    pkg = package_for(c.id) if r.status == "completed" else None
    return {"version": 1, "exported_at": now_iso(), "health": health(), "cases": list_cases(), "case": cs.detail(c),
            "run": run_out(r), "events": evs, "findings": [finding_out(f) for f in fs],
            "items": [item_detail(f.item_id, run_id, c.id) for f in fs], "package": pkg, "audit": audit_list(c.id),
            "benchmark": load_benchmark()}


# ---- demo + settings ----------------------------------------------------------
@router.post("/demo/simulate-email", response_model=s.CaseDetail)
async def simulate(req: s.SimulateRequest | None = None) -> s.CaseDetail:
    sid = (req.subject_id if req else None) or "S01"
    r = directory().requests.get(sid)
    if not r:
        raise ApiError(404, "not_found", f"unknown subject {sid}")
    c = await cs.create_case(s.CreateCaseRequest(**{"from": r["from"], "to": r["to"], "subject": r["subject"], "body": r["body"]}),
                             subject_id=sid)
    return cs.detail(c)


@router.post("/demo/simulate-letter", response_model=s.CaseDetail)
async def simulate_letter() -> s.CaseDetail:
    """A request that arrives by post: Nemotron 3.5 Super VL reads the scanned letter, then the normal intake runs."""
    body = await transcribe(LETTER_IMAGE, step="intake_letter")
    co = directory().company
    c = await cs.create_case(s.CreateCaseRequest(**{"from": cs.LETTER_FROM, "to": co["dpo_email"],
                                                    "subject": "Brief per Post (gescannt)", "body": body}), subject_id="S05")
    return cs.detail(c)


@router.get("/demo/letter-image")
def letter_image() -> Response:
    return Response(image_path(LETTER_IMAGE).read_bytes(), media_type="image/png")


@router.post("/demo/reset")
async def reset() -> dict:
    from scripts.seed_db import wipe_cases
    await asyncio.to_thread(wipe_cases)
    await cs.seed_inbox()
    return {"ok": True}


@router.get("/settings", response_model=s.AppSettings)
def get_app_settings():
    return get_settings()


@router.put("/settings", response_model=s.AppSettings)
def put_app_settings(req: s.AppSettings):
    with session() as db:
        row = db.get(m.SettingsRow, 1) or m.SettingsRow(id=1)
        row.json_ = req.model_dump()
        db.add(row)
        db.commit()
    return req

