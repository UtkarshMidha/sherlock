// Self-check for the mock fixture: span offsets align, spans don't overlap, BMP-only, reserved domains.
// Run: npx tsx scripts/check-fixture.ts
import assert from "node:assert/strict";
import { fixture } from "../lib/mock/fixture";

for (const it of fixture.items) {
  let prevEnd = -1;
  for (const s of it.spans) {
    assert.equal(it.text.slice(s.start, s.end), s.text, `${s.id} offset mismatch`);
    assert.ok(s.start >= prevEnd, `${s.id} overlaps previous span`);
    prevEnd = s.end;
  }
  assert.ok(![...it.text].some((c) => c.codePointAt(0)! > 0xffff), `${it.item_id} has non-BMP chars`);
  for (const m of it.text.matchAll(/[\w.-]+@([\w.-]+)/g)) {
    assert.ok(/(^|\.)example(\.(org|net|com))?$/.test(m[1]) || m[1].endsWith(".example"), `${it.item_id} non-reserved domain ${m[1]}`);
  }
}
const e107 = fixture.items.find((i) => i.item_id === "email_E0107")!;
assert.deepEqual(e107.spans.map((s) => [s.start, s.end]), [[115, 122], [143, 150], [171, 183], [185, 214]], "H7 offsets must match PRD §10.5");
assert.ok(e107.redacted_text.includes("[Person 1] ([Adresse])"));
const e115 = fixture.items.find((i) => i.item_id === "email_E0115")!;
assert.equal(e115.spans.filter((s) => s.kind === "third_party_person").length, 19);
assert.ok(e115.redacted_text.includes("C-10482 · Anna Schmidt · A-77812"));
const seqs = fixture.events.map((e) => e.seq);
assert.deepEqual(seqs, [...seqs].sort((a, b) => a - b));
console.log(`ok: ${fixture.items.length} items, ${fixture.findings.length} findings, ${fixture.events.length} events, last offset ${fixture.events.at(-1)!.offset_ms}ms, redactions ${fixture.run.metrics!.redactions}`);
