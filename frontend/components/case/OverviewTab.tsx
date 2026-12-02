"use client";

import { AlertTriangle, CircleCheck, CircleMinus, ScanEye, Sparkles } from "lucide-react";
import { ImageViewer } from "@/components/findings/ImageViewer";
import type { CaseDetail, Confusable, Identifier, RequestProfile, SubjectProfile } from "@/lib/types";
import { fmtDateTime, REQUEST_TYPE_LABEL } from "@/lib/format";
import { Card } from "@/components/ui/card";
import { Chip } from "@/components/shell/badges";

export function OverviewTab({ c }: { c: CaseDetail }) {
  return (
    <div className="grid gap-6 lg:grid-cols-2">
      <div className="space-y-6">
        {c.source_image_url && (
          <Section title="Scanned letter">
            <ImageViewer original={c.source_image_url} title="Scanned letter received by post" />
            {c.request_profile && <ScanFields p={c.request_profile} />}
          </Section>
        )}
        <RequestEmailCard c={c} />
      </div>
      <div className="space-y-6">
        <RequestProfileCard p={c.request_profile} />
        {c.subject_profile && (
          <>
            <ConfusablesAlert confusables={c.subject_profile.confusables} />
            <SubjectProfileCard s={c.subject_profile} />
          </>
        )}
      </div>
    </div>
  );
}

function Section({ title, aside, children }: { title: string; aside?: React.ReactNode; children: React.ReactNode }) {
  return (
    <Card className="gap-0 rounded-xl p-0 shadow-sm">
      <div className="flex items-center justify-between border-b px-5 py-3">
        <h3 className="text-sm font-semibold">{title}</h3>
        {aside}
      </div>
      <div className="px-5 py-4">{children}</div>
    </Card>
  );
}

/** Which request fields were read off the scanned letter (shown next to the image). */
function ScanFields({ p }: { p: RequestProfile }) {
  const fields: [string, string | null][] = [
    ["Requester", p.requester_name],
    ["Customer no.", p.customer_ids.join(", ") || null],
    ["Address", p.postal_address],
    ["Request", p.request_types.map((t) => REQUEST_TYPE_LABEL[t]).join(", ")],
  ];
  return (
    <div className="mt-4 rounded-lg border bg-surface p-3">
      <p className="mb-2 flex items-center gap-1.5 text-xs font-medium text-muted-foreground"><ScanEye className="size-3.5 text-primary" /> Found on the scan</p>
      <ul className="space-y-1 text-sm">
        {fields.map(([k, v]) => (
          <li key={k} className="flex items-start gap-2">
            {v ? <CircleCheck className="mt-0.5 size-4 shrink-0 text-success" aria-label="found" /> : <CircleMinus className="mt-0.5 size-4 shrink-0 text-muted-foreground" aria-label="not found" />}
            <span className="w-28 shrink-0 text-muted-foreground">{k}</span>
            <span className={v ? "" : "text-muted-foreground"}>{v ?? "not on the letter"}</span>
          </li>
        ))}
      </ul>
    </div>
  );
}

export function RequestEmailCard({ c }: { c: CaseDetail }) {
  const e = c.raw_email;
  return (
    <Section title="Request email">
      <dl className="grid grid-cols-[64px_1fr] gap-y-1 text-sm">
        <dt className="text-muted-foreground">From</dt><dd className="break-all">{e.from}</dd>
        <dt className="text-muted-foreground">To</dt><dd className="break-all">{e.to}</dd>
        <dt className="text-muted-foreground">Date</dt><dd>{fmtDateTime(e.date || c.received_at)}</dd>
        <dt className="text-muted-foreground">Subject</dt><dd className="font-medium">{e.subject}</dd>
      </dl>
      <p className="mt-4 text-sm leading-relaxed whitespace-pre-wrap">{e.body || <span className="text-muted-foreground">(no body)</span>}</p>
    </Section>
  );
}

function RequestProfileCard({ p }: { p: RequestProfile | null }) {
  return (
    <Section
      title="Request profile"
      aside={<span className="inline-flex items-center gap-1 text-[11px] text-primary"><Sparkles className="size-3" /> AI-extracted</span>}
    >
      {!p ? (
        <p className="text-sm text-muted-foreground">Extraction pending. It is retried when the run starts.</p>
      ) : (
        <dl className="grid grid-cols-[120px_1fr] gap-y-1.5 text-sm">
          <dt className="text-muted-foreground">Name</dt><dd>{p.requester_name}</dd>
          <dt className="text-muted-foreground">Emails</dt><dd className="break-all">{p.emails.join(", ") || "–"}</dd>
          <dt className="text-muted-foreground">Customer no.</dt><dd className="font-mono text-xs leading-5">{p.customer_ids.join(", ") || "–"}</dd>
          <dt className="text-muted-foreground">Address</dt><dd>{p.postal_address ?? "–"}</dd>
          <dt className="text-muted-foreground">Request</dt>
          <dd className="flex flex-wrap gap-1">{p.request_types.map((t) => <Chip key={t}>{REQUEST_TYPE_LABEL[t]}</Chip>)}</dd>
          <dt className="text-muted-foreground">Language</dt><dd className="uppercase">{p.language}</dd>
          <dt className="text-muted-foreground">Summary</dt><dd>{p.summary}</dd>
        </dl>
      )}
    </Section>
  );
}

const KIND_LABEL: Record<Identifier["kind"], string> = {
  name: "Names", email: "Emails", phone: "Phones", customer_id: "Customer no.", order_id: "Orders",
  ticket_id: "Tickets", subscriber_id: "Newsletter", ip: "IP addresses", address: "Addresses",
};

function SubjectProfileCard({ s }: { s: SubjectProfile }) {
  const groups = new Map<Identifier["kind"], string[]>();
  for (const i of s.identifiers) {
    const g = groups.get(i.kind) ?? [];
    if (!g.includes(i.value)) g.push(i.value);
    groups.set(i.kind, g);
  }
  return (
    <Section title={`Resolved requester · ${s.crm_ids.join(", ")}`}>
      <p className="mb-3 text-sm text-muted-foreground">{s.resolution_rationale}</p>
      <dl className="space-y-2">
        {[...groups].map(([kind, values]) => (
          <div key={kind} className="grid grid-cols-[110px_1fr] items-start gap-2">
            <dt className="pt-0.5 text-xs text-muted-foreground">{KIND_LABEL[kind]}</dt>
            <dd className="flex flex-wrap gap-1">
              {values.map((v) => (
                <span key={v} className="rounded-md bg-subject px-1.5 py-0.5 font-mono text-[11px] text-subject-foreground">{v}</span>
              ))}
            </dd>
          </div>
        ))}
      </dl>
    </Section>
  );
}

export function ConfusablesAlert({ confusables }: { confusables: Confusable[] }) {
  if (!confusables.length) return null;
  return (
    <div className="rounded-xl border border-warning/40 bg-warning-soft p-4 shadow-sm">
      <div className="flex items-center gap-2 text-sm font-semibold text-warning-strong">
        <AlertTriangle className="size-4" />
        {confusables.length} {confusables.length === 1 ? "person" : "people"} with similar names were excluded
      </div>
      <ul className="mt-2 space-y-1.5 text-sm">
        {confusables.map((x) => (
          <li key={x.crm_id} className="flex flex-wrap gap-x-2">
            <span className="font-medium">{x.name}</span>
            <span className="text-muted-foreground">{x.city} · <span className="font-mono text-xs">{x.crm_id}</span></span>
            <span className="text-muted-foreground">— {x.reason}</span>
          </li>
        ))}
      </ul>
    </div>
  );
}
