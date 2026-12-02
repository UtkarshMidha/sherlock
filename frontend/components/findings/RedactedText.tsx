"use client";

import type { Span } from "@/lib/types";
import { SPAN_KIND_LABEL } from "@/lib/format";
import { cn } from "@/lib/utils";

/** Renders item text with requester data highlighted and redact spans as pills. Click a third-party span to toggle it. */
export function RedactedText({ text, spans, onToggle, pending }: { text: string; spans: Span[]; onToggle?: (s: Span) => void; pending?: string | null }) {
  const out: React.ReactNode[] = [];
  let pos = 0;
  for (const s of [...spans].sort((a, b) => a.start - b.start)) {
    if (s.start < pos) continue; // defensive: spans are contract-guaranteed non-overlapping
    if (s.start > pos) out.push(text.slice(pos, s.start));
    const orig = text.slice(s.start, s.end);
    if (s.kind === "subject_data") {
      out.push(
        <mark key={s.id} className="rounded-sm bg-subject px-0.5 text-subject-foreground underline decoration-subject-line underline-offset-2" title="Requester data (never redacted)">
          {orig}
        </mark>,
      );
    } else {
      const redacted = s.action === "redact";
      out.push(
        <button
          key={s.id}
          type="button"
          disabled={!onToggle || pending === s.id}
          onClick={() => onToggle?.(s)}
          title={`${SPAN_KIND_LABEL[s.kind]} · ${redacted ? "redacted: click to keep" : "kept: click to redact"} · origin: ${s.origin}`}
          className={cn(
            "mx-px inline rounded-md align-baseline transition-opacity focus-visible:ring-2 focus-visible:ring-ring focus-visible:outline-none disabled:opacity-60",
            redacted
              ? "bg-redact px-1.5 py-0.5 text-[11px] font-medium text-redact-foreground"
              : "border border-dashed border-danger/60 px-0.5 text-danger",
          )}
        >
          {redacted ? s.replacement ?? "[geschwärzt]" : orig}
        </button>,
      );
    }
    pos = s.end;
  }
  if (pos < text.length) out.push(text.slice(pos));
  return <div className="text-sm leading-7 whitespace-pre-wrap">{out}</div>;
}

export function RedactionLegend() {
  return (
    <div className="flex flex-wrap items-center gap-4 text-xs text-muted-foreground">
      <span className="flex items-center gap-1.5"><mark className="rounded-sm bg-subject px-1 text-subject-foreground underline decoration-subject-line underline-offset-2">Anna</mark> Requester data</span>
      <span className="flex items-center gap-1.5"><span className="rounded-md bg-redact px-1.5 py-0.5 text-[11px] font-medium text-redact-foreground">[Person 1]</span> Redacted third party</span>
      <span className="flex items-center gap-1.5"><span className="rounded-md border border-dashed border-danger/60 px-1 text-danger">kept</span> Third party kept by reviewer</span>
    </div>
  );
}
