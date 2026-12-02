import { formatDistanceToNowStrict } from "date-fns";
import type { Category, Relation, RequestType, SourceType, SpanKind } from "@/lib/types";

const BERLIN = "Europe/Berlin";

/** Times are stored in UTC and displayed in Europe/Berlin (CLAUDE.md). */
export const fmtDateTime = (iso: string) =>
  new Intl.DateTimeFormat("en-GB", { timeZone: BERLIN, day: "2-digit", month: "short", year: "numeric", hour: "2-digit", minute: "2-digit" }).format(new Date(iso));
export const fmtDate = (iso: string) =>
  new Intl.DateTimeFormat("en-GB", { timeZone: BERLIN, day: "numeric", month: "short", year: "numeric" }).format(new Date(iso));
export const fmtDateDe = (iso: string) =>
  new Intl.DateTimeFormat("de-DE", { timeZone: BERLIN, day: "numeric", month: "long", year: "numeric" }).format(new Date(iso));
export const fmtTime = (iso: string) =>
  new Intl.DateTimeFormat("en-GB", { timeZone: BERLIN, hour: "2-digit", minute: "2-digit", second: "2-digit" }).format(new Date(iso));
export const fmtRelative = (iso: string) => formatDistanceToNowStrict(new Date(iso), { addSuffix: true });

export const fmtUsd = (n: number | undefined | null) => (n == null ? "–" : `$${n < 0.01 ? n.toFixed(4) : n.toFixed(3)}`);
export const fmtInt = (n: number | undefined | null) => (n == null ? "–" : n.toLocaleString("en-US"));
export const fmtPct = (n: number) => `${Math.round(n * 100)}%`;
export const fmtSecs = (ms: number) => `${(ms / 1000).toFixed(1)}s`;

export const RELATION_LABEL: Record<Relation, string> = {
  subject: "Requester",
  mentions_subject: "Mentions requester",
  other_person: "Different person",
  unrelated: "Unrelated",
};

export const SOURCE_LABEL: Record<SourceType, string> = {
  email: "Email", crm: "CRM", order: "Order", ticket: "Ticket", chat: "Chat", call: "Call note", newsletter: "Newsletter",
};

export const CATEGORY_LABEL: Record<Category, string> = {
  identity: "Identity", contact: "Contact", address: "Address", order_history: "Orders", payment: "Payment",
  communication: "Communication", support_case: "Support", marketing_consent: "Marketing consent",
  technical_identifiers: "Technical IDs", internal_note: "Internal note", voice_call: "Call", other: "Other",
};

export const REQUEST_TYPE_LABEL: Record<RequestType, string> = {
  access: "Access", erasure: "Erasure", rectification: "Rectification", portability: "Portability", objection: "Objection", other: "Other",
};

export const SPAN_KIND_LABEL: Record<SpanKind, string> = {
  subject_data: "Requester data", third_party_person: "Third-party person", employee: "Employee", email: "Email",
  phone: "Phone", iban: "IBAN", address: "Address", customer_id: "Customer no.", other_identifier: "Other identifier",
};

const MODEL_NAMES: Record<string, string> = {
  "nvidia/Nemotron-3_5-Lightning": "Nemotron 3.5 Lightning",
  "nvidia/Nemotron-3.5-Super-VL": "Nemotron 3.5 Super VL",
  "nvidia/nemotron-3-super-120b-a12b": "Nemotron 3 Super 120B",
  "openai/gpt-oss-120b": "gpt-oss-120b",
  "Qwen/Qwen3-Embedding-8B": "Qwen3 Embedding 8B",
  "claude-haiku-5-5": "Claude Haiku 5.5",
  "claude-sonnet-5-5": "Claude Sonnet 5.5",
  "gpt-5.4-mini": "GPT-5.4 mini",
};
export const modelShortName = (id: string) => MODEL_NAMES[id] ?? id.split("/").pop() ?? id;

/** "processing_activity" -> "Processing activity" */
export const humanize = (s: string) => {
  const t = s.replace(/[_-]+/g, " ").trim();
  return t.charAt(0).toUpperCase() + t.slice(1);
};

/** Record ids read as names, not variables: "chat_M0010" -> "Chat M0010". */
export const itemRef = (id: string) => {
  const i = id.indexOf("_");
  if (i < 0) return id;
  const src = id.slice(0, i);
  return `${SOURCE_LABEL[src as SourceType] ?? humanize(src)} ${id.slice(i + 1)}`;
};

/** Greeting for the signed-in user's local time of day. */
export const greetingFor = (d: Date) => {
  const h = d.getHours();
  return h < 5 ? "Good evening" : h < 12 ? "Good morning" : h < 18 ? "Good afternoon" : "Good evening";
};
