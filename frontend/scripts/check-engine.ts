// End-to-end self-check of the mock engine (J1-J5). Run: npx tsx scripts/check-engine.ts
import assert from "node:assert/strict";
import { MockEngine } from "../lib/mock/engine";
import { fixture } from "../lib/mock/fixture";
import type { RunEvent } from "../lib/types";

async function main() {
  const api = new MockEngine(fixture, 1000);
  const inbox = await api.listCases();
  assert.equal(inbox.length, 3, "3 seeded cases");
  assert.ok(inbox.some((c) => c.days_left <= 7), "one case near deadline");

  const c = await api.simulateEmail();
  assert.equal(c.status, "new");
  await assert.rejects(api.startRun(c.id), /Verify/);
  await api.verify(c.id, { verified: true, method: "sender_email_matches_account" });
  const { run_id } = await api.startRun(c.id);

  const events: RunEvent[] = [];
  await new Promise<void>((done) => api.streamRun(run_id, 0, { onEvent: (e) => { events.push(e); if (e.type === "run_completed") done(); } }));
  assert.ok(events.every((e, i) => e.seq === i + 1), "seq contiguous");
  assert.ok(events.every((e) => e.run_id === run_id));

  // reconnect with from_seq resumes without duplicates
  const resumed: RunEvent[] = [];
  await new Promise<void>((done) => api.streamRun(run_id, 50, { onEvent: (e) => { resumed.push(e); if (e.type === "run_completed") done(); } }));
  assert.equal(resumed[0].seq, 51);

  const after = await api.getCase(c.id);
  assert.equal(after.status, "review");
  assert.ok(after.subject_profile);

  const findings = await api.listFindings(c.id);
  assert.ok(findings.find((f) => f.item_id === "chat_M0042")!.found_by.includes("agent_search"));
  assert.ok(!findings.find((f) => f.item_id === "email_E0131")!.included);

  const item = await api.getItem(c.id, "email_E0107");
  const klaus = item.spans.find((s) => s.text === "Klaus Becker")!;
  await api.patchSpan(c.id, klaus.id, { action: "keep" });
  assert.ok((await api.getItem(c.id, "email_E0107")).redacted_text.includes("Klaus Becker"));
  await api.patchSpan(c.id, klaus.id, { action: "redact" });

  await assert.rejects(api.approve(c.id, { reviewer: "J" }), /warnings/);
  for (const f of findings.filter((x) => x.included && x.needs_review)) await api.patchFinding(c.id, f.item_id, { needs_review: false });
  const pkg = await api.getPackage(c.id);
  assert.equal(pkg.qa.checks.find((x) => x.id === "review_resolved")!.status, "pass");
  const approved = await api.approve(c.id, { reviewer: "J" });
  assert.equal(approved.status, "approved");
  const audit = await api.listAudit(c.id);
  assert.ok(audit.some((a) => a.action === "approved"));
  console.log(`ok: ${events.length} events, ${findings.length} findings, ${audit.length} audit events`);
}

main().catch((e) => { console.error(e); process.exit(1); });
