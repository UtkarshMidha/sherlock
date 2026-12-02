// Replays public/golden/golden_run.json through the mock engine (replay mode). Run: npx tsx scripts/check-golden.ts
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { MockEngine } from "../lib/mock/engine";
import type { GoldenRun, RunEvent } from "../lib/types";

async function main() {
  const g: GoldenRun = JSON.parse(readFileSync("public/golden/golden_run.json", "utf8"));
  console.log({
    version: g.version, events: g.events.length, lastOffsetMs: g.events.at(-1)?.offset_ms, inbox: g.cases.length,
    case: g.case.id, findings: g.findings.length, items: g.items.length, benchmark: !!g.benchmark,
    mode: g.health.pipeline_mode, residency: g.health.data_residency, qaPassed: g.package.qa.passed,
  });
  for (const it of g.items) for (const s of it.spans) assert.equal(it.text.slice(s.start, s.end), s.text, `${s.id} offset`);

  const api = new MockEngine(g, 1000);
  assert.ok((await api.listCases()).length > 0, "inbox not empty");
  const c = await api.simulateEmail();
  await api.verify(c.id, { verified: true, method: "sender_email_matches_account" });
  const { run_id } = await api.startRun(c.id);
  const evs: RunEvent[] = [];
  await new Promise<void>((done) => api.streamRun(run_id, 0, { onEvent: (e) => { evs.push(e); if (e.type === "run_completed") done(); } }));
  const f = await api.listFindings(c.id);
  const pkg = await api.getPackage(c.id);
  const approved = await api.approve(c.id, { reviewer: "check", override_warnings: true });
  assert.equal(approved.status, "approved");
  console.log(`ok: replayed ${evs.length} events, ${f.filter((x) => x.included).length} included, ${pkg.redaction_log.length} redactions`);
}

main().catch((e) => { console.error(e); process.exit(1); });
