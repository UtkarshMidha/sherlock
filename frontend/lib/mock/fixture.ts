// ILLUSTRATIVE MOCK DATA - not measured
// Hand-authored GoldenRun (PRD §16.1) built from the hero items in PRD §8.5 / §10.5.
// Span offsets are computed with indexOf, so text[start:end] always equals span.text.

import type {
  AuditEvent, CaseDetail, CaseSummary, Category, DataCopySection, Finding, FoundBy, GoldenRun,
  ItemDetail, Package, Relation, RunEvent, RunMetrics, SourceType, Span, SpanKind, SpanOrigin,
} from "@/lib/types";

const CASE_ID = "case_0004";
const RUN_ID = "run_8f2a1c3e";
const RUN_START = Date.parse("2026-12-02T13:05:00.000Z");
const AGENT_MODEL = "nvidia/Nemotron-3_5-Lightning";

// ---------------------------------------------------------------- items

type SpanSpec = [needle: string, kind: SpanKind, occurrence?: number, origin?: SpanOrigin];

const EMPLOYEE_ROLE: Record<string, string> = {
  "Jonas Weber": "[Mitarbeiter:in Kundenservice]",
  "Lea Hoffmann": "[Mitarbeiter:in Kundenservice]",
  "Mara Lindner": "[Mitarbeiter:in Marketing]",
  "Tobias Brandt": "[Mitarbeiter:in Buchhaltung]",
};

const KIND_LABEL: Partial<Record<SpanKind, string>> = {
  email: "[E-Mail]",
  phone: "[Telefon]",
  iban: "[IBAN]",
  address: "[Adresse]",
  customer_id: "[Kundennr.]",
  other_identifier: "[geschwärzt]",
};

const DEFAULT_ORIGIN: Record<SpanKind, SpanOrigin> = {
  subject_data: "subject",
  third_party_person: "llm",
  employee: "directory",
  email: "regex",
  phone: "regex",
  iban: "regex",
  address: "regex",
  customer_id: "directory",
  other_identifier: "llm",
};

function locate(text: string, needle: string, occurrence = 0): number {
  let idx = -1;
  for (let i = 0; i <= occurrence; i++) {
    idx = text.indexOf(needle, idx + 1);
    if (idx < 0) throw new Error(`fixture: "${needle}" #${occurrence} not found`);
  }
  return idx;
}

interface RawItem {
  item_id: string;
  source: SourceType;
  title: string;
  timestamp: string;
  text: string;
  metadata: Record<string, string>;
  spans: SpanSpec[];
  image_url?: string;
  redacted_image_url?: string;
}

function buildSpans(item: RawItem): Span[] {
  const spans = item.spans
    .map(([needle, kind, occ = 0, origin]) => {
      const start = locate(item.text, needle, occ);
      return { start, end: start + needle.length, text: needle, kind, origin: origin ?? DEFAULT_ORIGIN[kind] };
    })
    .sort((a, b) => a.start - b.start);
  return spans.map((s, i) => ({
    id: `${item.item_id}.s${i + 1}`,
    item_id: item.item_id,
    start: s.start,
    end: s.end,
    text: s.text,
    kind: s.kind,
    action: s.kind === "subject_data" ? "keep" : "redact",
    replacement:
      s.kind === "subject_data" ? null
      : s.kind === "employee" ? (EMPLOYEE_ROLE[s.text] ?? "[Mitarbeiter:in]")
      : s.kind === "third_party_person" ? "" // numbered in a package-wide pass below
      : KIND_LABEL[s.kind] ?? "[geschwärzt]",
    origin: s.origin,
  }));
}

export function applyRedactions(text: string, spans: Span[]): string {
  let out = "";
  let pos = 0;
  for (const s of [...spans].sort((a, b) => a.start - b.start)) {
    if (s.action !== "redact") continue;
    out += text.slice(pos, s.start) + (s.replacement ?? "[geschwärzt]");
    pos = s.end;
  }
  return out + text.slice(pos);
}

const refundRows: [string, string, string, string][] = [
  ["C-10217", "Jürgen Hartmann", "A-77104", "49,90"],
  ["C-10482", "Anna Schmidt", "A-77812", "129,00"],
  ["C-10533", "Petra Vogel", "A-77231", "19,90"],
  ["C-10611", "Stefan Krause", "A-77355", "89,00"],
  ["C-10704", "Sabine Lorenz", "A-77402", "39,90"],
  ["C-10759", "Michael Braun", "A-77418", "24,50"],
  ["C-10822", "Claudia Zimmermann", "A-77466", "129,00"],
  ["C-10918", "Thomas Neumann", "A-77503", "9,90"],
  ["C-11034", "Katrin Schwarz", "A-77547", "64,00"],
  ["C-11102", "Frank Wolf", "A-77589", "39,90"],
  ["C-11187", "Monika Schäfer", "A-77610", "89,00"],
  ["C-11243", "Andrea Koch", "A-77644", "15,00"],
  ["C-11309", "Ralf Richter", "A-77691", "129,00"],
  ["C-11376", "Birgit Klein", "A-77703", "29,90"],
  ["C-11421", "Uwe Schröder", "A-77736", "49,90"],
  ["C-11498", "Nicole Wagner", "A-77768", "9,90"],
  ["C-11550", "Dirk Hofmann", "A-77790", "89,00"],
  ["C-11615", "Ines Okafor", "A-77801", "39,90"],
  ["C-11702", "Lukas Nguyen", "A-77833", "19,90"],
  ["C-11788", "Melanie Yilmaz", "A-77859", "129,00"],
];
const refundText =
  "From: buchhaltung@kesselberg-home.example\nTo: kundenservice@kesselberg-home.example\nDate: 2026-10-27 10:05\nSubject: Erstattungen KW 43\n\nHallo zusammen, folgende Erstattungen wurden heute angewiesen:\n" +
  refundRows.map((r) => `${r[0]} · ${r[1]} · ${r[2]} · ${r[3]} EUR`).join("\n") +
  "\nViele Grüße, Tobias Brandt";
const refundSpans: SpanSpec[] = refundRows.flatMap((r): SpanSpec[] =>
  r[0] === "C-10482"
    ? [["C-10482", "subject_data"], ["Anna Schmidt", "subject_data"], ["A-77812", "subject_data"]]
    : [[r[0], "customer_id"], [r[1], "third_party_person", 0, "directory"], [r[2], "other_identifier", 0, "regex"]],
);
refundSpans.push(["Tobias Brandt", "employee"]);

const rawItems: RawItem[] = [
  {
    item_id: "email_E0001", source: "email", title: "Auskunftsersuchen nach Art. 15 DSGVO", timestamp: "2026-12-02T12:58:03Z",
    metadata: { thread_id: "TH-0201", mailbox: "datenschutz" },
    text: "From: Anna Schmidt <anna.schmidt@example.org>\nTo: datenschutz@kesselberg-home.example\nDate: 2026-12-02 12:58\nSubject: Auskunftsersuchen nach Art. 15 DSGVO\n\nSehr geehrte Damen und Herren, hiermit mache ich von meinem Recht auf Auskunft gemäß Art. 15 DSGVO Gebrauch. Bitte teilen Sie mir mit, welche personenbezogenen Daten Sie über mich verarbeiten, und stellen Sie mir eine Kopie dieser Daten zur Verfügung. Meine Kundennummer lautet C-10482. Mit freundlichen Grüßen, Anna Schmidt, Beispielweg 12, 22767 Hamburg",
    spans: [["Anna Schmidt", "subject_data"], ["anna.schmidt@example.org", "subject_data"], ["C-10482", "subject_data"], ["Anna Schmidt", "subject_data", 1], ["Beispielweg 12, 22767 Hamburg", "subject_data"]],
  },
  {
    item_id: "crm_C-10482", source: "crm", title: "Customer record C-10482", timestamp: "2021-03-14T10:00:00Z",
    metadata: { customer_id: "C-10482" },
    text: "Customer record C-10482\nName: Anna Schmidt\nEmail: anna.schmidt@example.org\nPhone: +49 40 0000 1234\nAddress: Beispielweg 12, 22767 Hamburg (Altona)\nCustomer since: 2021-03-14\nNewsletter: yes\nInternal note: Schwierige Kundin, Kulanz nur nach Rücksprache mit der Teamleitung.",
    spans: [["C-10482", "subject_data"], ["Anna Schmidt", "subject_data"], ["anna.schmidt@example.org", "subject_data"], ["+49 40 0000 1234", "subject_data"], ["Beispielweg 12, 22767 Hamburg", "subject_data"]],
  },
  {
    item_id: "order_A-65530", source: "order", title: "Order A-65530", timestamp: "2025-11-21T18:40:00Z",
    metadata: { customer_id: "C-10482" },
    text: "Order A-65530 · 2025-11-21\nCustomer: C-10482 (Anna Schmidt)\nItems: 1x Messerset Kiri (89,00 EUR)\nTotal: 89,00 EUR · Payment: SEPA · IBAN ending 3000\nShipping address: Beispielweg 12, 22767 Hamburg\nStatus: delivered",
    spans: [["A-65530", "subject_data"], ["C-10482", "subject_data"], ["Anna Schmidt", "subject_data"], ["Beispielweg 12, 22767 Hamburg", "subject_data"]],
  },
  {
    item_id: "order_A-71207", source: "order", title: "Order A-71207", timestamp: "2026-04-02T09:12:00Z",
    metadata: { customer_id: "C-10482" },
    text: "Order A-71207 · 2026-04-02\nCustomer: C-10482 (Anna Schmidt)\nItems: 1x Wasserkocher Lumo (39,90 EUR)\nTotal: 39,90 EUR · Payment: card\nShipping address: Beispielweg 12, 22767 Hamburg\nStatus: delivered",
    spans: [["A-71207", "subject_data"], ["C-10482", "subject_data"], ["Anna Schmidt", "subject_data"], ["Beispielweg 12, 22767 Hamburg", "subject_data"]],
  },
  {
    item_id: "order_A-77812", source: "order", title: "Order A-77812", timestamp: "2026-09-28T14:03:00Z",
    metadata: { customer_id: "C-10482" },
    text: "Order A-77812 · 2026-09-28\nCustomer: C-10482 (Anna Schmidt)\nItems: 1x BlendPro 900 Standmixer (129,00 EUR)\nTotal: 129,00 EUR · Payment: card\nShipping address: Beispielweg 12, 22767 Hamburg\nStatus: Reklamation",
    spans: [["A-77812", "subject_data"], ["C-10482", "subject_data"], ["Anna Schmidt", "subject_data"], ["Beispielweg 12, 22767 Hamburg", "subject_data"]],
  },
  {
    item_id: "ticket_T-5531", source: "ticket", title: "Standmixer BlendPro 900 defekt", timestamp: "2026-10-05T08:12:00Z",
    metadata: { customer_id: "C-10482", channel: "email" },
    text: "Ticket T-5531 · email · opened 2026-10-05\nCustomer: C-10482\nSubject: Standmixer BlendPro 900 defekt\n\n[2026-10-05 08:12] Anna Schmidt (Kundin): Der Mixer macht seit gestern ein lautes Geräusch und riecht verbrannt. Bestellung A-77812.\n[2026-10-05 10:30] Jonas Weber (Kundenservice): Guten Tag Frau Schmidt, das tut uns leid. Bitte senden Sie uns ein Foto des Geräts.\n[2026-10-06 09:02] Lea Hoffmann (Kundenservice): Ein Ersatzgerät ist unterwegs.",
    spans: [["T-5531", "subject_data"], ["C-10482", "subject_data"], ["Anna Schmidt", "subject_data"], ["A-77812", "subject_data"], ["Jonas Weber", "employee"], ["Frau Schmidt", "subject_data"], ["Lea Hoffmann", "employee"]],
  },
  {
    item_id: "chat_M0042", source: "chat", title: "#kundenservice message", timestamp: "2026-10-07T09:41:00Z",
    metadata: { channel: "kundenservice", author: "Jonas Weber" },
    text: "#kundenservice · 2026-10-07 09:41 · Jonas Weber\nKann bitte jemand nochmal nach der Blender-Dame aus Altona schauen? Die schreibt jetzt zum dritten Mal wegen dem kaputten Mixer.",
    spans: [["Jonas Weber", "employee"]],
  },
  {
    item_id: "email_E0107", source: "email", title: "Zustellung A-80114", timestamp: "2026-10-08T14:12:00Z",
    metadata: { thread_id: "TH-0091", mailbox: "logistik" },
    text: "From: tracking@paketdienst.example\nTo: logistik@kesselberg-home.example\nDate: 2026-10-08 14:12\nSubject: Zustellung A-80114\n\nSendung zu Auftrag A-80114 wurde beim Nachbarn Klaus Becker (Beispielweg 14, 22767 Hamburg) abgegeben.",
    spans: [["A-80114", "subject_data"], ["A-80114", "subject_data", 1], ["Klaus Becker", "third_party_person"], ["Beispielweg 14, 22767 Hamburg", "address"]],
  },
  {
    item_id: "email_E0108", source: "email", title: "Foto: Paketschein A-80114", timestamp: "2026-10-08T15:02:00Z",
    metadata: { thread_id: "TH-0091", mailbox: "logistik", attachment: "paketschein.jpg" },
    image_url: "/mock/parcel-slip.svg", redacted_image_url: "/mock/parcel-slip-redacted.svg",
    text: "Paketdienst · Benachrichtigung\nSendung zu Auftrag A-80114\nEmpfängerin: Anna Schmidt, Beispielweg 12, 22767 Hamburg\nIhre Sendung wurde abgegeben bei:\nKlaus Becker\nBeispielweg 14, 22767 Hamburg\nZugestellt am 08.10.2026, 14:12 · tracking@paketdienst.example",
    spans: [["A-80114", "subject_data"], ["Anna Schmidt", "subject_data"], ["Beispielweg 12, 22767 Hamburg", "subject_data"], ["Klaus Becker", "third_party_person"], ["Beispielweg 14, 22767 Hamburg", "address"]],
  },
  {
    item_id: "email_E0101", source: "email", title: "Wo bleibt mein Ersatzgerät?", timestamp: "2026-10-09T19:30:00Z",
    metadata: { thread_id: "TH-0088", mailbox: "kundenservice" },
    text: "From: Anna Schmidt <anna.schmidt@example.org>\nTo: kundenservice@kesselberg-home.example\nDate: 2026-10-09 19:30\nSubject: Wo bleibt mein Ersatzgerät?\n\nWo bleibt mein Ersatzgerät? Bestellung A-77812.",
    spans: [["Anna Schmidt", "subject_data"], ["anna.schmidt@example.org", "subject_data"], ["A-77812", "subject_data"]],
  },
  {
    item_id: "email_E0102", source: "email", title: "Re: Wo bleibt mein Ersatzgerät?", timestamp: "2026-10-10T09:15:00Z",
    metadata: { thread_id: "TH-0088", mailbox: "logistik" },
    text: "From: logistik@kesselberg-home.example\nTo: kundenservice@kesselberg-home.example\nDate: 2026-10-10 09:15\nSubject: Re: Wo bleibt mein Ersatzgerät?\n\nErsatzgerät ist heute raus. Die erste Sendung kam zurück, weil die Hausnummer fehlte - Adresse im Shop korrigiert.",
    spans: [],
  },
  {
    item_id: "call_K0007", source: "call", title: "Call note K0007", timestamp: "2026-10-12T11:20:00Z",
    metadata: { agent: "Lea Hoffmann" },
    text: "Call note K0007 · 2026-10-12 11:20 · Agent: Lea Hoffmann\nCaller: +49 40 0000 1234\nKundin C-10482 fragt nach der Ersatzdichtung. Falls sie nicht da ist, nimmt ihr Mann Markus das Paket an.",
    spans: [["Lea Hoffmann", "employee"], ["+49 40 0000 1234", "subject_data"], ["C-10482", "subject_data"], ["Markus", "third_party_person"]],
  },
  {
    item_id: "order_A-80114", source: "order", title: "Order A-80114", timestamp: "2026-10-06T08:55:00Z",
    metadata: { customer_id: "C-10482" },
    text: "Order A-80114 · 2026-10-06\nCustomer: C-10482 (Anna Schmidt)\nItems: 1x Ersatzdichtung BlendPro (9,90 EUR)\nTotal: 9,90 EUR · Payment: card\nShipping address: Beispielweg 12, 22767 Hamburg\nStatus: delivered",
    spans: [["A-80114", "subject_data"], ["C-10482", "subject_data"], ["Anna Schmidt", "subject_data"], ["Beispielweg 12, 22767 Hamburg", "subject_data"]],
  },
  {
    item_id: "email_E0131", source: "email", title: "Bestellung A-77990", timestamp: "2026-10-14T16:22:00Z",
    metadata: { thread_id: "TH-0102", mailbox: "kundenservice" },
    text: "From: Anna Schmidt <a.schmidt.muc@example.net>\nTo: kundenservice@kesselberg-home.example\nDate: 2026-10-14 16:22\nSubject: Bestellung A-77990\n\nHallo, meine Bestellung A-77990 (Wasserkocher Lumo) ist immer noch nicht angekommen. Viele Grüße, Anna Schmidt, München",
    spans: [],
  },
  {
    item_id: "crm_C-20931", source: "crm", title: "Customer record C-20931", timestamp: "2022-06-02T10:00:00Z",
    metadata: { customer_id: "C-20931" },
    text: "Customer record C-20931\nName: Anna Schmidt\nEmail: a.schmidt.muc@example.net\nPhone: +49 89 0000 5521\nAddress: Musterstraße 3, 80331 München (Altstadt)\nCustomer since: 2022-06-02\nNewsletter: no",
    spans: [],
  },
  {
    item_id: "order_A-77990", source: "order", title: "Order A-77990", timestamp: "2026-10-03T12:00:00Z",
    metadata: { customer_id: "C-20931" },
    text: "Order A-77990 · 2026-10-03\nCustomer: C-20931 (Anna Schmidt)\nItems: 1x Wasserkocher Lumo (39,90 EUR)\nTotal: 39,90 EUR · Payment: card\nShipping address: Musterstraße 3, 80331 München\nStatus: shipped",
    spans: [],
  },
  {
    item_id: "email_E0140", source: "email", title: "Messerset Kiri stumpf", timestamp: "2026-10-18T08:47:00Z",
    metadata: { thread_id: "TH-0110", mailbox: "kundenservice" },
    text: "From: andreas.schmidt@example.com\nTo: kundenservice@kesselberg-home.example\nDate: 2026-10-18 08:47\nSubject: Messerset Kiri stumpf\n\nGuten Tag, das Messerset Kiri ist nach drei Wochen schon stumpf. Ich bitte um Ersatz. A. Schmidt, Hamburg",
    spans: [],
  },
  {
    item_id: "email_E0115", source: "email", title: "Erstattungen KW 43", timestamp: "2026-10-27T10:05:00Z",
    metadata: { thread_id: "TH-0097", mailbox: "buchhaltung" },
    text: refundText,
    spans: refundSpans,
  },
  {
    item_id: "chat_M0057", source: "chat", title: "#marketing message", timestamp: "2026-11-03T15:10:00Z",
    metadata: { channel: "marketing", author: "Mara Lindner" },
    text: "#marketing · 2026-11-03 15:10 · Mara Lindner\nSegment 'Top-Kundinnen Hamburg' für die Winter-Kampagne exportiert: anna.schmidt@example.org, j.krause@example.com, m.okafor@example.net, l.nguyen@example.org",
    spans: [["Mara Lindner", "employee"], ["anna.schmidt@example.org", "subject_data"], ["j.krause@example.com", "email"], ["m.okafor@example.net", "email"], ["l.nguyen@example.org", "email"]],
  },
  {
    item_id: "newsletter_N0003", source: "newsletter", title: "Newsletter subscription", timestamp: "2021-03-14T10:05:00Z",
    metadata: { subscriber_id: "N0003" },
    text: "Newsletter subscriber N0003\nEmail: anna.schmidt@example.org\nOpt-in: 2021-03-14 10:05 from IP 192.0.2.44\nDouble opt-in confirmed: 2021-03-14 10:09\nEvents: 2026-09-01 08:00 opened \"Herbst-Küche\"; 2026-10-01 08:00 opened \"Mixer-Wochen\"; 2026-11-01 08:00 opened \"Winter-Kampagne\"",
    spans: [["N0003", "subject_data"], ["anna.schmidt@example.org", "subject_data"], ["192.0.2.44", "subject_data"]],
  },
];

// ---------------------------------------------------------------- findings

type FindingSpec = [
  item_id: string, relation: Relation, confidence: number, categories: Category[], pa: string | null,
  found_by: FoundBy[], rationale: string, evidence: string, needs_review?: boolean,
];

const findingSpecs: FindingSpec[] = [
  ["email_E0001", "subject", 0.99, ["communication"], "PA-03", ["identifier"], "The requester's own Art. 15 request email.", "Meine Kundennummer lautet C-10482"],
  ["crm_C-10482", "subject", 0.99, ["identity", "contact", "address", "internal_note"], "PA-01", ["identifier"], "Master customer record of the requester, including an internal opinion note.", "Schwierige Kundin, Kulanz nur nach Rücksprache mit der Teamleitung."],
  ["order_A-65530", "subject", 0.97, ["order_history", "payment"], "PA-02", ["identifier"], "Order placed by customer C-10482, paid by SEPA.", "Customer: C-10482 (Anna Schmidt)"],
  ["order_A-71207", "subject", 0.97, ["order_history"], "PA-02", ["identifier"], "Order placed by customer C-10482.", "Customer: C-10482 (Anna Schmidt)"],
  ["order_A-77812", "subject", 0.98, ["order_history", "payment"], "PA-02", ["identifier"], "The requester's BlendPro order, under complaint.", "BlendPro 900 Standmixer (129,00 EUR)"],
  ["order_A-80114", "subject", 0.96, ["order_history"], "PA-02", ["identifier"], "Spare-part order for the requester's blender.", "Ersatzdichtung BlendPro (9,90 EUR)"],
  ["ticket_T-5531", "subject", 0.97, ["support_case", "communication"], "PA-03", ["identifier"], "Support ticket about the requester's defective blender.", "Der Mixer macht seit gestern ein lautes Geräusch"],
  ["chat_M0042", "mentions_subject", 0.86, ["internal_note", "support_case"], "PA-07", ["agent_search"], "Internal remark about the Altona customer with the defective BlendPro blender (order A-77812).", "nach der Blender-Dame aus Altona schauen"],
  ["email_E0107", "subject", 0.95, ["order_history", "address"], "PA-02", ["identifier"], "Delivery notice for the requester's order A-80114.", "Sendung zu Auftrag A-80114"],
  ["email_E0108", "subject", 0.93, ["order_history", "address"], "PA-02", ["identifier"], "Photo of the delivery slip for the requester's order A-80114, read from the image.", "Sendung zu Auftrag A-80114"],
  ["email_E0101", "subject", 0.98, ["communication", "support_case"], "PA-03", ["identifier"], "The requester asks about her replacement device.", "Wo bleibt mein Ersatzgerät? Bestellung A-77812."],
  ["email_E0102", "mentions_subject", 0.74, ["communication", "address"], "PA-02", ["thread"], "Logistics reply in the requester's thread about her corrected address.", "Adresse im Shop korrigiert", true],
  ["call_K0007", "subject", 0.94, ["voice_call", "support_case"], "PA-03", ["identifier"], "Call from customer C-10482 about the spare seal.", "Kundin C-10482 fragt nach der Ersatzdichtung"],
  ["email_E0115", "mentions_subject", 0.88, ["payment", "order_history"], "PA-06", ["identifier"], "Refund batch containing the requester's refund for A-77812.", "C-10482 · Anna Schmidt · A-77812 · 129,00 EUR"],
  ["chat_M0057", "mentions_subject", 0.72, ["marketing_consent", "contact"], "PA-04", ["identifier"], "Marketing segment export that includes the requester's email.", "Segment 'Top-Kundinnen Hamburg' für die Winter-Kampagne exportiert", true],
  ["newsletter_N0003", "subject", 0.97, ["marketing_consent", "technical_identifiers"], "PA-04", ["identifier"], "Newsletter consent record with opt-in IP.", "Opt-in: 2021-03-14 10:05 from IP 192.0.2.44"],
  ["email_E0131", "other_person", 0.93, ["communication"], null, ["identifier"], "Same name, but sender a.schmidt.muc@example.net lives in München: a different customer (C-20931).", "Viele Grüße, Anna Schmidt, München"],
  ["crm_C-20931", "other_person", 0.96, ["identity"], null, ["identifier"], "Different customer: same name, München address and different email.", "Address: Musterstraße 3, 80331 München"],
  ["order_A-77990", "other_person", 0.95, ["order_history"], null, ["identifier"], "Order belongs to customer C-20931, not the requester.", "Customer: C-20931 (Anna Schmidt)"],
  ["email_E0140", "other_person", 0.9, ["communication"], null, ["agent_search"], "Signed 'A. Schmidt' but sent by andreas.schmidt@example.com (C-11250).", "A. Schmidt, Hamburg"],
];

// ---------------------------------------------------------------- assemble items + findings

const itemsUnnumbered = rawItems.map((r) => ({ raw: r, spans: buildSpans(r) }));

// Package-wide [Person n] numbering: by item timestamp, then offset (PRD §9.5).
{
  const personNo = new Map<string, number>();
  const ordered = [...itemsUnnumbered].sort((a, b) => a.raw.timestamp.localeCompare(b.raw.timestamp));
  for (const it of ordered) {
    for (const s of it.spans) {
      if (s.kind !== "third_party_person") continue;
      if (!personNo.has(s.text)) personNo.set(s.text, personNo.size + 1);
      s.replacement = `[Person ${personNo.get(s.text)}]`;
    }
  }
}

const findings: Finding[] = findingSpecs.map(([item_id, relation, confidence, categories, pa, found_by, rationale, evidence, review]) => {
  const it = itemsUnnumbered.find((x) => x.raw.item_id === item_id)!;
  const included = relation === "subject" || relation === "mentions_subject";
  return {
    item_id,
    source: it.raw.source,
    title: it.raw.title,
    timestamp: it.raw.timestamp,
    relation,
    confidence,
    included,
    needs_review: included && (!!review || confidence < 0.8),
    reviewer_override: false,
    categories,
    processing_activity_id: pa,
    rationale,
    evidence_quote: evidence,
    evidence_verified: it.raw.text.toLowerCase().includes(evidence.toLowerCase()),
    found_by,
    redaction_count: included ? it.spans.filter((s) => s.action === "redact").length : 0,
    ...(it.raw.image_url ? { has_image: true } : {}),
  };
});

const items: ItemDetail[] = itemsUnnumbered.map(({ raw, spans }) => {
  const finding = findings.find((f) => f.item_id === raw.item_id) ?? null;
  const effective = finding?.included ? spans : [];
  return {
    item_id: raw.item_id,
    source: raw.source,
    title: raw.title,
    timestamp: raw.timestamp,
    text: raw.text,
    metadata: raw.metadata,
    spans: effective,
    redacted_text: applyRedactions(raw.text, effective),
    ...(raw.image_url ? { image_url: raw.image_url, redacted_image_url: raw.redacted_image_url } : {}),
    finding,
  };
});

const totalRedactions = items.reduce((n, i) => n + i.spans.filter((s) => s.action === "redact").length, 0);
const included = findings.filter((f) => f.included);

// ---------------------------------------------------------------- metrics + events

const finalMetrics: RunMetrics = {
  duration_s: 54.8,
  items_scanned: 652,
  candidates: 46,
  items_included: included.length,
  needs_review: findings.filter((f) => f.needs_review).length,
  excluded_other_person: findings.filter((f) => f.relation === "other_person").length,
  redactions: totalRedactions,
  llm_calls: 63,
  tool_calls: 7,
  tokens_in: 48200,
  tokens_out: 9100,
  cost_usd: 0.0051,
  models: [AGENT_MODEL, "Qwen/Qwen3-Embedding-8B"],
};

type EventBody = RunEvent extends infer E ? (E extends RunEvent ? Omit<E, "seq" | "ts" | "run_id"> : never) : never;
const timeline: [number, EventBody][] = [];
const at = (ms: number, e: EventBody) => timeline.push([ms, e]);

at(0, { type: "run_started", case_id: CASE_ID });
at(50, { type: "step_started", step: "intake", label: "Reading the request" });
at(1200, { type: "step_completed", step: "intake", summary: "Access request (Art. 15), German, customer no. C-10482", duration_ms: 1150 });
at(1250, { type: "step_started", step: "resolve", label: "Identifying the requester" });
at(2300, { type: "confusable_excluded", crm_id: "C-20931", name: "Anna Schmidt", city: "München", reason: "Same name, different email and city" });
at(2600, { type: "confusable_excluded", crm_id: "C-11250", name: "Andreas Schmidt", city: "Hamburg", reason: "Similar name (\"A. Schmidt\"), different first name and email" });
at(2900, { type: "confusable_excluded", crm_id: "C-31007", name: "Anna Schmitt", city: "Köln", reason: "Spelling variant, different city (Köln) and email" });
at(3000, { type: "step_completed", step: "resolve", summary: "Matched C-10482 · 14 identifiers · 3 look-alikes excluded", duration_ms: 1750 });
at(3050, { type: "step_started", step: "search", label: "Searching all systems" });
at(3300, { type: "tool_call", step: "search", tool: "identifier_sweep", args: { identifiers: 14 }, result_count: 38, duration_ms: 240 });
at(3500, { type: "tool_call", step: "search", tool: "thread_expansion", args: { threads: 6 }, result_count: 3, duration_ms: 120 });
at(3600, { type: "metrics", metrics: { items_scanned: 652, candidates: 41, tool_calls: 2 } });
at(5100, { type: "tool_call", step: "search", tool: "search_items", args: { query: "Blender Altona Mixer kaputt", mode: "semantic" }, result_count: 3, duration_ms: 410 });
at(6300, { type: "tool_call", step: "search", tool: "get_item", args: { item_id: "chat_M0042" }, result_count: 1, duration_ms: 35 });
at(6900, { type: "tool_call", step: "search", tool: "read_image", args: { item_id: "email_E0108" }, result_count: 2, duration_ms: 1840 });
at(7600, { type: "tool_call", step: "search", tool: "search_items", args: { query: "Kundin Altona BlendPro Ersatzgerät", mode: "keyword" }, result_count: 2, duration_ms: 60 });
at(9000, { type: "tool_call", step: "search", tool: "search_items", args: { query: "customer Hamburg blender complaint", mode: "semantic", sources: ["chat", "call", "ticket"] }, result_count: 4, duration_ms: 380 });
at(11800, { type: "tool_call", step: "search", tool: "finish", args: { reason: "Indirect references checked; no further leads." }, result_count: 0, duration_ms: 5 });
at(12000, { type: "step_completed", step: "search", summary: "46 candidates from 7 systems (2 found only by the agent)", duration_ms: 8950 });
at(12050, { type: "step_started", step: "classify", label: "Checking every record" });

// classify: spread item_classified events + metrics ticks over ~22 s
const classifyStart = 12600;
const classifyEnd = 34000;
const step = (classifyEnd - classifyStart) / findings.length;
let inc = 0;
let other = 0;
findings.forEach((f, i) => {
  const t = Math.round(classifyStart + i * step);
  at(t, { type: "item_classified", item_id: f.item_id, source: f.source, title: f.title, relation: f.relation, included: f.included, confidence: f.confidence });
  if (f.included) inc++;
  if (f.relation === "other_person") other++;
  at(t + 100, {
    type: "metrics",
    metrics: {
      candidates: 46, items_included: inc, excluded_other_person: other, llm_calls: 6 + Math.round(((i + 1) / findings.length) * 46),
      tokens_in: 6200 + Math.round(((i + 1) / findings.length) * 30000), tokens_out: 900 + Math.round(((i + 1) / findings.length) * 5200),
      cost_usd: Number((0.0006 + ((i + 1) / findings.length) * 0.0031).toFixed(4)),
    },
  });
});
at(34500, { type: "step_completed", step: "classify", summary: `${included.length} included · ${finalMetrics.needs_review} to review · ${other} different person`, duration_ms: 22450 });
at(34550, { type: "step_started", step: "redact", label: "Protecting third parties" });

// redaction events, at most ~14 shown individually; metrics ticks every second
const redactSpans = items.flatMap((i) => i.spans.filter((s) => s.action === "redact"));
const shown = redactSpans.filter((s, i) => s.kind !== "other_identifier" && i % 2 === 0).slice(0, 14);
shown.forEach((s, i) => {
  at(35200 + i * 1100, { type: "redaction", item_id: s.item_id, kind: s.kind, replacement: s.replacement ?? "" });
  at(35300 + i * 1100, { type: "metrics", metrics: { redactions: Math.round(((i + 1) / shown.length) * totalRedactions), llm_calls: 52 + i, cost_usd: Number((0.0038 + i * 0.00005).toFixed(4)) } });
});
at(51000, { type: "step_completed", step: "redact", summary: `${totalRedactions} third-party values redacted in ${included.length} records`, duration_ms: 16450 });
at(51050, { type: "step_started", step: "compose", label: "Drafting the Art. 15 response" });
at(52900, { type: "step_completed", step: "compose", summary: "German letter + English preview · 7 processing activities", duration_ms: 1850 });
at(52950, { type: "step_started", step: "verify", label: "Quality and leak checks" });
at(54600, { type: "step_completed", step: "verify", summary: "0 leaks · Art. 15 complete · deadline met · 2 items to review", duration_ms: 1650 });
at(54800, { type: "run_completed", metrics: finalMetrics });

timeline.sort((a, b) => a[0] - b[0]);
const events = timeline.map(([offset_ms, body], i) => ({
  ...body,
  seq: i + 1,
  ts: new Date(RUN_START + offset_ms).toISOString(),
  run_id: RUN_ID,
  offset_ms,
})) as GoldenRun["events"];

// ---------------------------------------------------------------- case + inbox

const subjectProfile: CaseDetail["subject_profile"] = {
  crm_ids: ["C-10482"],
  display_name: "Anna Schmidt",
  city: "Hamburg (Altona)",
  identifiers: [
    { kind: "name", value: "Anna Schmidt", source: "crm_C-10482" },
    { kind: "name", value: "Frau Schmidt", source: "crm_C-10482" },
    { kind: "email", value: "anna.schmidt@example.org", source: "crm_C-10482" },
    { kind: "phone", value: "+49 40 0000 1234", source: "crm_C-10482" },
    { kind: "address", value: "Beispielweg 12, 22767 Hamburg", source: "crm_C-10482" },
    { kind: "customer_id", value: "C-10482", source: "crm_C-10482" },
    { kind: "order_id", value: "A-77812", source: "order_A-77812" },
    { kind: "order_id", value: "A-71207", source: "order_A-71207" },
    { kind: "order_id", value: "A-65530", source: "order_A-65530" },
    { kind: "order_id", value: "A-80114", source: "order_A-80114" },
    { kind: "ticket_id", value: "T-5531", source: "ticket_T-5531" },
    { kind: "subscriber_id", value: "N0003", source: "newsletter_N0003" },
    { kind: "ip", value: "192.0.2.44", source: "newsletter_N0003" },
    { kind: "email", value: "anna.schmidt@example.org", source: "email_E0001" },
  ],
  confusables: [
    { crm_id: "C-20931", name: "Anna Schmidt", city: "München", reason: "Same name, different email and city" },
    { crm_id: "C-11250", name: "Andreas Schmidt", city: "Hamburg", reason: "Similar name (\"A. Schmidt\"), different first name and email" },
    { crm_id: "C-31007", name: "Anna Schmitt", city: "Köln", reason: "Spelling variant, different city (Köln) and email" },
  ],
  resolution_rationale: "Sender email and customer number C-10482 both match exactly one CRM record.",
};

const annaCase: CaseDetail = {
  id: CASE_ID,
  status: "new",
  requester_name: "Anna Schmidt",
  requester_email: "anna.schmidt@example.org",
  request_types: ["access"],
  language: "de",
  received_at: "2026-12-02T12:58:03Z",
  due_at: "2027-01-02T12:58:03Z",
  days_left: 31,
  identity_verified: false,
  latest_run_id: null,
  stats: null,
  raw_email: {
    from: "Anna Schmidt <anna.schmidt@example.org>",
    to: "datenschutz@kesselberg-home.example",
    subject: "Auskunftsersuchen nach Art. 15 DSGVO",
    body: "Sehr geehrte Damen und Herren, hiermit mache ich von meinem Recht auf Auskunft gemäß Art. 15 DSGVO Gebrauch. Bitte teilen Sie mir mit, welche personenbezogenen Daten Sie über mich verarbeiten, und stellen Sie mir eine Kopie dieser Daten zur Verfügung. Meine Kundennummer lautet C-10482. Mit freundlichen Grüßen, Anna Schmidt, Beispielweg 12, 22767 Hamburg",
    date: "2026-12-02T12:58:03Z",
  },
  identity_hint: "Sender address matches customer account C-10482",
  request_profile: {
    requester_name: "Anna Schmidt",
    emails: ["anna.schmidt@example.org"],
    phones: [],
    postal_address: "Beispielweg 12, 22767 Hamburg",
    customer_ids: ["C-10482"],
    order_ids: [],
    request_types: ["access"],
    language: "de",
    summary: "Customer requests access to and a copy of her personal data under Art. 15 GDPR.",
  },
  subject_profile: null,
};

/** Seeded inbox (PRD §10.6). received_at offsets are relative; the engine re-bases them on "now". */
export const seededCases: (CaseDetail & { received_days_ago: number })[] = [
  {
    received_days_ago: 12, id: "case_0001", status: "verified", requester_name: "Mehmet Yılmaz", requester_email: "m.yilmaz@example.com",
    request_types: ["access"], language: "de", received_at: "", due_at: "", days_left: 0, identity_verified: true, latest_run_id: null, stats: null,
    raw_email: { from: "Mehmet Yılmaz <m.yilmaz@example.com>", to: "datenschutz@kesselberg-home.example", subject: "Auskunft über meine Daten", body: "Guten Tag, bitte senden Sie mir eine Kopie aller Daten, die Sie über mich gespeichert haben (Art. 15 DSGVO). Kundennummer C-10377. Mehmet Yılmaz", date: "" },
    identity_hint: "Sender address matches customer account C-10377",
    request_profile: { requester_name: "Mehmet Yılmaz", emails: ["m.yilmaz@example.com"], phones: [], postal_address: null, customer_ids: ["C-10377"], order_ids: [], request_types: ["access"], language: "de", summary: "Customer requests a copy of his personal data under Art. 15 GDPR." },
    subject_profile: null,
  },
  {
    received_days_ago: 26, id: "case_0002", status: "new", requester_name: "Sophie Wagner", requester_email: "sophie.wagner@example.net",
    request_types: ["access", "erasure"], language: "de", received_at: "", due_at: "", days_left: 0, identity_verified: false, latest_run_id: null, stats: null,
    raw_email: { from: "Sophie Wagner <sophie.wagner@example.net>", to: "datenschutz@kesselberg-home.example", subject: "Auskunft und Löschung", body: "Hallo, ich möchte wissen, welche Daten Sie über mich haben, und bitte anschließend um Löschung meines Kontos. Sophie Wagner", date: "" },
    identity_hint: "Sender address matches customer account C-12904",
    request_profile: { requester_name: "Sophie Wagner", emails: ["sophie.wagner@example.net"], phones: [], postal_address: null, customer_ids: [], order_ids: [], request_types: ["access", "erasure"], language: "de", summary: "Customer requests access to her data and erasure of her account." },
    subject_profile: null,
  },
  {
    received_days_ago: 3, id: "case_0003", status: "new", requester_name: "James O'Connor", requester_email: "james.oconnor@example.org",
    request_types: ["access"], language: "en", received_at: "", due_at: "", days_left: 0, identity_verified: false, latest_run_id: null, stats: null,
    raw_email: { from: "James O'Connor <james.oconnor@example.org>", to: "datenschutz@kesselberg-home.example", subject: "Subject access request", body: "Hello, under Article 15 GDPR please provide a copy of all personal data you hold about me. Order A-79120. Regards, James O'Connor", date: "" },
    identity_hint: null,
    request_profile: { requester_name: "James O'Connor", emails: ["james.oconnor@example.org"], phones: [], postal_address: null, customer_ids: [], order_ids: ["A-79120"], request_types: ["access"], language: "en", summary: "Customer requests a copy of his personal data under Article 15 GDPR." },
    subject_profile: null,
  },
];

// ---------------------------------------------------------------- package

const CATEGORY_LABEL: Record<Category, string> = {
  identity: "Identitätsdaten", contact: "Kontaktdaten", address: "Adressdaten", order_history: "Bestellhistorie",
  payment: "Zahlungsdaten", communication: "Kommunikation", support_case: "Kundenservice-Vorgänge",
  marketing_consent: "Marketing-Einwilligungen", technical_identifiers: "Technische Kennungen",
  internal_note: "Interne Vermerke", voice_call: "Telefonnotizen", other: "Sonstiges",
};
const CATEGORY_ORDER: Category[] = ["identity", "contact", "address", "order_history", "payment", "support_case", "communication", "internal_note", "voice_call", "marketing_consent", "technical_identifiers", "other"];

const dataCopy: DataCopySection[] = CATEGORY_ORDER.map((category) => ({
  category,
  label: CATEGORY_LABEL[category],
  entries: included
    .filter((f) => f.categories[0] === category)
    .map((f) => {
      const it = items.find((i) => i.item_id === f.item_id)!;
      return { item_id: f.item_id, source: f.source, title: f.title, timestamp: f.timestamp, excerpt_redacted: it.redacted_text.slice(0, 4000) };
    }),
})).filter((s) => s.entries.length > 0);

const catCounts = new Map<Category, number>();
for (const f of included) for (const c of f.categories) catCounts.set(c, (catCounts.get(c) ?? 0) + 1);

const RIGHTS_DE =
  "Sie haben das Recht auf Berichtigung unrichtiger Daten (Art. 16 DSGVO), auf Löschung (Art. 17 DSGVO), auf Einschränkung der Verarbeitung (Art. 18 DSGVO), auf Datenübertragbarkeit (Art. 20 DSGVO) sowie das Recht, der Verarbeitung zu widersprechen (Art. 21 DSGVO).";
const COMPLAINT_DE =
  "Sie haben das Recht, sich bei einer Aufsichtsbehörde zu beschweren (Art. 77 DSGVO). Zuständig ist: Der Hamburgische Beauftragte für Datenschutz und Informationsfreiheit (HmbBfDI).";

const pkg: Package = {
  case_id: CASE_ID,
  run_id: RUN_ID,
  language: "de",
  generated_at: "2026-12-02T13:05:54Z",
  letter: {
    subject: "Ihre Auskunft nach Art. 15 DSGVO",
    salutation: "Guten Tag Anna Schmidt,",
    body_markdown:
      "vielen Dank für Ihre Anfrage vom 2. Dezember 2026. Wir bestätigen, dass die Kesselberg Home GmbH personenbezogene Daten über Sie verarbeitet.\n\n" +
      "Wir haben 15 Datensätze aus sieben Systemen gefunden: Ihr Kundenkonto, vier Bestellungen samt Zahlungsinformationen, Ihren Kundenservice-Vorgang zum Standmixer, E-Mails, eine Telefonnotiz, interne Vermerke und Ihre Newsletter-Einwilligung. Eine Kopie dieser Daten finden Sie in der Anlage, geordnet nach Kategorien.\n\n" +
      "Zum Schutz der Rechte anderer Personen (Art. 15 Abs. 4 DSGVO) haben wir personenbezogene Daten Dritter in der Kopie geschwärzt. Namen unserer Mitarbeitenden sind durch ihre Funktion ersetzt.\n\n" +
      "Die Angaben nach Art. 15 Abs. 1 lit. a bis h DSGVO (Zwecke, Kategorien, Empfänger, Speicherdauer, Ihre Rechte, Herkunft und automatisierte Entscheidungen) finden Sie im folgenden Abschnitt.",
    closing: "Mit freundlichen Grüßen\nDatenschutzteam der Kesselberg Home GmbH\ndatenschutz@kesselberg-home.example",
  },
  letter_en: {
    subject: "Your access request under Art. 15 GDPR",
    salutation: "Dear Anna Schmidt,",
    body_markdown:
      "thank you for your request of 2 December 2026. We confirm that Kesselberg Home GmbH processes personal data about you.\n\n" +
      "We found 15 records across seven systems: your customer account, four orders with payment details, your support case about the blender, emails, a call note, internal notes and your newsletter consent. A copy of this data is attached, grouped by category.\n\n" +
      "To protect the rights of others (Art. 15(4) GDPR), we have redacted other people's personal data in the copy. Names of our staff are replaced by their role.\n\n" +
      "The information required by Art. 15(1)(a) to (h) GDPR (purposes, categories, recipients, retention, your rights, source and automated decisions) follows below.",
    closing: "Kind regards\nPrivacy team, Kesselberg Home GmbH\ndatenschutz@kesselberg-home.example",
  },
  art15: {
    confirmation: "Ja, die Kesselberg Home GmbH verarbeitet personenbezogene Daten über Sie.",
    purposes: [
      { activity_id: "PA-01", name: "Kundenkonto & Stammdaten", purpose: "Verwaltung des Kundenkontos und Durchführung des Kaufvertrags", legal_basis: "Art. 6 Abs. 1 lit. b DSGVO" },
      { activity_id: "PA-02", name: "Bestellabwicklung & Versand", purpose: "Abwicklung von Bestellungen, Versand und Retouren", legal_basis: "Art. 6 Abs. 1 lit. b DSGVO" },
      { activity_id: "PA-03", name: "Kundenservice", purpose: "Bearbeitung von Anfragen, Reklamationen und Gewährleistung", legal_basis: "Art. 6 Abs. 1 lit. b DSGVO" },
      { activity_id: "PA-04", name: "Newsletter", purpose: "Versand des Newsletters", legal_basis: "Art. 6 Abs. 1 lit. a DSGVO (Einwilligung)" },
      { activity_id: "PA-05", name: "Betrugsprävention", purpose: "Vermeidung von Zahlungsausfällen und Betrug", legal_basis: "Art. 6 Abs. 1 lit. f DSGVO" },
      { activity_id: "PA-06", name: "Buchhaltung & steuerliche Aufbewahrung", purpose: "Erfüllung handels- und steuerrechtlicher Pflichten", legal_basis: "Art. 6 Abs. 1 lit. c DSGVO i.V.m. § 147 AO, § 257 HGB" },
      { activity_id: "PA-07", name: "Interne Kommunikation & Qualitätssicherung", purpose: "Abstimmung im Team und Sicherung der Servicequalität", legal_basis: "Art. 6 Abs. 1 lit. f DSGVO" },
    ],
    categories: CATEGORY_ORDER.filter((c) => catCounts.has(c)).map((c) => ({ category: c, label: CATEGORY_LABEL[c], item_count: catCounts.get(c)! })),
    recipients: [
      { name: "Hosting-Dienstleister (EU)", role: "Auftragsverarbeiter", country: "DE", safeguard: null },
      { name: "DHL Group", role: "Versand", country: "DE", safeguard: null },
      { name: "Stripe Payments Europe Ltd.", role: "Zahlungsabwicklung", country: "IE", safeguard: null },
      { name: "Ticket-System-Anbieter", role: "Auftragsverarbeiter", country: "US", safeguard: "EU-Standardvertragsklauseln (Art. 46 Abs. 2 lit. c DSGVO)" },
      { name: "Newsletter-Dienstleister (EU)", role: "Auftragsverarbeiter", country: "DE", safeguard: null },
    ],
    retention: [
      { activity_id: "PA-01", name: "Kundenkonto & Stammdaten", period: "3 Jahre nach der letzten Bestellung (regelmäßige Verjährung, § 195 BGB)" },
      { activity_id: "PA-02", name: "Bestellabwicklung & Versand", period: "siehe PA-06" },
      { activity_id: "PA-03", name: "Kundenservice", period: "3 Jahre" },
      { activity_id: "PA-04", name: "Newsletter", period: "bis zum Widerruf + 3 Jahre Nachweis" },
      { activity_id: "PA-06", name: "Buchhaltung & steuerliche Aufbewahrung", period: "8 bis 10 Jahre je nach Unterlage" },
      { activity_id: "PA-07", name: "Interne Kommunikation & Qualitätssicherung", period: "2 Jahre" },
    ],
    rights: RIGHTS_DE,
    complaint: COMPLAINT_DE,
    sources: ["Angaben der betroffenen Person", "Versanddienstleister (Zustellinformationen)", "Interne Vermerke unserer Mitarbeitenden"],
    automated_decisions: "Automatisierte Risikobewertung durch den Zahlungsdienstleister; keine ausschließlich automatisierte Entscheidung mit rechtlicher Wirkung (Art. 22 DSGVO); manuelle Prüfung bei Auffälligkeiten.",
    transfers: "Ticket-System-Anbieter (US): EU-Standardvertragsklauseln (Art. 46 Abs. 2 lit. c DSGVO)",
  },
  data_copy: dataCopy,
  redaction_log: items.flatMap((i) => i.spans.filter((s) => s.action === "redact").map((s) => ({ item_id: i.item_id, span_id: s.id, kind: s.kind, replacement: s.replacement ?? "" }))),
  qa: {
    passed: true,
    checks: [
      { id: "leak_check", label: "Third-party leak check", status: "pass", detail: `0 leaks · ${totalRedactions} redactions verified across letter and data copy` },
      { id: "completeness", label: "Art. 15 completeness", status: "pass", detail: "All elements (a)-(h) present · data copy has 15 records" },
      { id: "deadline", label: "Deadline", status: "pass", detail: "31 days left (due 2 Jan 2027)" },
      { id: "review_resolved", label: "Review items resolved", status: "warn", detail: "2 included records still marked for review" },
      { id: "judge", label: "Independent judge (gpt-oss-120b)", status: "pass", detail: "Score 5/5 · no issues" },
    ],
  },
};

// ---------------------------------------------------------------- audit

const audit: AuditEvent[] = [
  ["2026-12-02T12:58:03Z", null, "system", "case_created", "Case created from email (intake via n8n)", null, null, null],
  ["2026-12-02T12:58:04Z", null, "agent", "intake_extracted", "Request profile extracted: access, de, C-10482", AGENT_MODEL, 812, 0.0001],
  ["2026-12-02T13:04:40Z", null, "reviewer", "identity_verified", "Identity verified: sender_email_matches_account", null, null, null],
  ["2026-12-02T13:05:00Z", RUN_ID, "system", "run_started", "Run started", null, null, null],
  ["2026-12-02T13:05:03Z", RUN_ID, "agent", "step_completed", "resolve: matched C-10482, 3 look-alikes excluded", AGENT_MODEL, 1450, 0.0001],
  ["2026-12-02T13:05:06Z", RUN_ID, "agent", "tool_call", "search_items(\"Blender Altona Mixer kaputt\", semantic) -> 3", AGENT_MODEL, 2210, 0.0002],
  ["2026-12-02T13:05:12Z", RUN_ID, "agent", "step_completed", "search: 46 candidates (2 found only by the agent)", AGENT_MODEL, 6100, 0.0005],
  ["2026-12-02T13:05:34Z", RUN_ID, "agent", "step_completed", "classify: 15 included, 4 different person", AGENT_MODEL, 28100, 0.0025],
  ["2026-12-02T13:05:51Z", RUN_ID, "agent", "step_completed", `redact: ${totalRedactions} third-party values redacted`, AGENT_MODEL, 15600, 0.0014],
  ["2026-12-02T13:05:53Z", RUN_ID, "agent", "package_generated", "Art. 15 package drafted (de + en preview)", AGENT_MODEL, 1900, 0.0003],
  ["2026-12-02T13:05:54Z", RUN_ID, "system", "step_completed", "verify: 0 leaks, completeness pass, 2 review items", "openai/gpt-oss-120b", 3100, 0.0006],
  ["2026-12-02T13:05:55Z", RUN_ID, "system", "run_completed", "Run completed in 54.8 s", null, null, null],
].map(([ts, run_id, actor, action, detail, model, tokens, cost], i) => ({
  id: `aud_${String(i + 1).padStart(3, "0")}`, ts: ts as string, case_id: CASE_ID, run_id: run_id as string | null,
  actor: actor as AuditEvent["actor"], action: action as string, detail: detail as string,
  model: model as string | null, tokens: tokens as number | null, cost_usd: cost as number | null,
}));

// ---------------------------------------------------------------- golden run

const annaSummary: CaseSummary = (({ raw_email: _r, identity_hint: _i, request_profile: _p, subject_profile: _s, ...rest }) => rest)(annaCase);

export const fixture: GoldenRun = {
  version: 1,
  exported_at: "2026-12-02T13:06:00Z",
  health: {
    status: "ok",
    pipeline_mode: "real",
    provider: "Nebius Token Factory",
    models: { agent: AGENT_MODEL, embed: "Qwen/Qwen3-Embedding-8B", judge: "openai/gpt-oss-120b" },
    endpoint_label: "serverless",
    data_residency: "Global (serverless)",
    zdr_enabled: true,
  },
  cases: [annaSummary],
  case: { ...annaCase, subject_profile: subjectProfile },
  run: { id: RUN_ID, case_id: CASE_ID, status: "completed", started_at: new Date(RUN_START).toISOString(), finished_at: new Date(RUN_START + 54800).toISOString(), metrics: finalMetrics, error: null },
  events,
  findings,
  items,
  package: pkg,
  audit,
  benchmark: {
    generated_at: "2026-12-02T13:40:00Z",
    measured: false,
    dataset: { subjects: 12, items: 650, gold_items: 210, gold_third_party_spans: 380 },
    systems: [
      { id: "sherlock", label: "Sherlock (Nemotron 3.5 Lightning)", model: AGENT_MODEL, provider: "Nebius Token Factory", item_recall: 0.97, item_precision: 0.96, item_f1: 0.965, wrong_person_items: 0, redaction_recall: 0.96, redaction_precision: 0.93, redaction_f1: 0.945, leaks: 0, over_redactions: 2, latency_p50_s: 58.0, cost_per_request_usd: 0.008, notes: null },
      { id: "sherlock_no_agent", label: "Without search agent", model: AGENT_MODEL, provider: "Nebius Token Factory", item_recall: 0.88, item_precision: 0.97, item_f1: 0.923, wrong_person_items: 0, redaction_recall: 0.96, redaction_precision: 0.93, redaction_f1: 0.945, leaks: 0, over_redactions: 2, latency_p50_s: 41.0, cost_per_request_usd: 0.006, notes: "Ablation" },
      { id: "keyword_presidio", label: "Keyword search + Presidio", model: null, provider: null, item_recall: 0.71, item_precision: 0.78, item_f1: 0.744, wrong_person_items: 23, redaction_recall: 0.62, redaction_precision: 0.55, redaction_f1: 0.583, leaks: 141, over_redactions: 37, latency_p50_s: 1.2, cost_per_request_usd: 0.0, notes: "What a DPO does by hand" },
    ],
  },
};
