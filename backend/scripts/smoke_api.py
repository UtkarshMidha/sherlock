"""create case -> verify -> run -> stream to completion -> findings, item, package -> approve -> export."""

import json
import sys
import time

import httpx

from app import schemas as s

BASE = sys.argv[1] if len(sys.argv) > 1 else "http://localhost:8000"
c = httpx.Client(base_url=BASE, timeout=120)


def ok(r: httpx.Response, model=None, many=False):
    assert r.status_code < 300, f"{r.request.method} {r.request.url} -> {r.status_code} {r.text[:300]}"
    data = r.json()
    if model:
        [model.model_validate(x) for x in data] if many else model.model_validate(data)
    print(f"ok  {r.request.method:5} {r.request.url.path}")
    return data


t0 = time.time()
ok(c.get("/api/health"), s.Health)
ok(c.get("/api/cases"), s.CaseSummary, many=True)
case = ok(c.post("/api/demo/simulate-email", json={"subject_id": "S01"}), s.CaseDetail)
cid = case["id"]
r = c.post(f"/api/cases/{cid}/runs")
assert r.status_code == 409 and r.json()["error"]["code"] == "identity_not_verified", r.text
print("ok  409 identity_not_verified before verify")
ok(c.post(f"/api/cases/{cid}/verify", json={"verified": True, "method": "sender_email_matches_account"}), s.CaseDetail)
r = c.post(f"/api/cases/{cid}/runs")
assert r.status_code == 202, r.text
run_id = r.json()["run_id"]
print(f"ok  POST  run {run_id}")
seqs, last = [], None
with c.stream("GET", f"/api/runs/{run_id}/events", params={"from_seq": 0}, timeout=600) as st:
    for line in st.iter_lines():
        if line.startswith("data: "):
            ev = json.loads(line[6:])
            seqs.append(ev["seq"])
            last = ev
            if ev["type"] in ("step_completed", "run_completed", "run_failed"):
                print(f"    {ev['type']:15} {ev.get('step', '')} {ev.get('summary', ev.get('error', ''))}")
assert last and last["type"] == "run_completed", last
assert seqs == list(range(1, len(seqs) + 1)), "seq gaps/dupes"
with c.stream("GET", f"/api/runs/{run_id}/events", params={"from_seq": len(seqs) - 3}) as st:
    resumed = [json.loads(line[6:])["seq"] for line in st.iter_lines() if line.startswith("data: ")]
assert resumed == seqs[-3:], resumed
print(f"ok  SSE {len(seqs)} events, resume from_seq works")
run = ok(c.get(f"/api/runs/{run_id}"), s.Run)
fs = ok(c.get(f"/api/cases/{cid}/findings"), s.Finding, many=True)
item = ok(c.get(f"/api/cases/{cid}/items/email_E0107"), s.ItemDetail)
for sp in item["spans"]:
    assert item["text"][sp["start"]:sp["end"]] == sp["text"]
pkg = ok(c.get(f"/api/cases/{cid}/package"), s.Package)
print("    QA:", [(ch["id"], ch["status"]) for ch in pkg["qa"]["checks"]])
red = next((sp for sp in item["spans"] if sp["action"] == "redact"), None)
if red:
    ok(c.patch(f"/api/cases/{cid}/spans/{red['id']}", json={"action": "redact"}), s.Span)
ok(c.patch(f"/api/cases/{cid}/findings/{fs[0]['item_id']}", json={"needs_review": False}), s.Finding)
ok(c.post(f"/api/cases/{cid}/approve", json={"reviewer": "Smoke Test", "override_warnings": True}), s.CaseDetail)
r = c.get(f"/api/cases/{cid}/export.json")
assert "attachment" in r.headers.get("content-disposition", ""), r.headers
ok(r, s.Package)
ok(c.get(f"/api/cases/{cid}/audit"), s.AuditEvent, many=True)
ok(c.get(f"/api/runs/{run_id}/export"), s.GoldenRun)
m = run["metrics"]
print(f"PASS in {time.time() - t0:.0f}s · run {m['duration_s']}s · {m['items_included']} included · "
      f"{m['redactions']} redactions · ${m['cost_usd']:.4f} · leak_check={pkg['qa']['checks'][0]['status']}")
