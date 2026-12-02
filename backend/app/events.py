"""Run event bus (PRD §10.4, FR-14): sequenced events, kept in memory while the run is live, persisted in
batches to run_events, and fanned out to SSE subscribers."""

import asyncio

from app import models as m
from app.db import now_iso, session

TERMINAL = {"run_completed", "run_failed"}


class RunStream:
    def __init__(self, run_id: str):
        self.run_id = run_id
        self.events: list[dict] = []
        self.subscribers: set[asyncio.Queue] = set()
        self.pending: list[dict] = []
        self.done = False


class Bus:
    def __init__(self):
        self.runs: dict[str, RunStream] = {}

    def open(self, run_id: str) -> RunStream:
        self.runs[run_id] = RunStream(run_id)
        return self.runs[run_id]

    async def emit(self, run_id: str, type_: str, **payload) -> dict:
        st = self.runs[run_id]
        ev = {"seq": len(st.events) + 1, "ts": now_iso(), "run_id": run_id, "type": type_, **payload}
        st.events.append(ev)
        st.pending.append(ev)
        for q in st.subscribers:
            q.put_nowait(ev)
        if len(st.pending) >= 20 or type_ in TERMINAL or type_ == "step_completed":
            await self.flush(run_id)
        if type_ in TERMINAL:
            st.done = True
        return ev

    async def flush(self, run_id: str) -> None:
        st = self.runs[run_id]
        batch, st.pending = st.pending, []
        if batch:
            await asyncio.to_thread(_persist, batch)

    def subscribe(self, run_id: str) -> tuple[RunStream, asyncio.Queue] | None:
        st = self.runs.get(run_id)
        if not st:
            return None
        q: asyncio.Queue = asyncio.Queue()
        st.subscribers.add(q)
        return st, q


def _persist(batch: list[dict]) -> None:
    with session() as db:
        for ev in batch:
            payload = {k: v for k, v in ev.items() if k not in ("seq", "ts", "run_id", "type")}
            db.add(m.RunEvent(run_id=ev["run_id"], seq=ev["seq"], type=ev["type"], payload=payload, ts=ev["ts"]))
        db.commit()


bus = Bus()
