"use client";

import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { useState } from "react";
import { BadgeCheck, CircleAlert, MinusCircle, PlusCircle, ScanEye } from "lucide-react";
import { toast } from "sonner";
import { api, assetUrl } from "@/lib/api";
import { qk } from "@/lib/hooks/queries";
import type { ItemDetail, Span } from "@/lib/types";
import { CATEGORY_LABEL, fmtDateTime, SOURCE_LABEL } from "@/lib/format";
import { Sheet, SheetContent, SheetDescription, SheetHeader, SheetTitle } from "@/components/ui/sheet";
import { Button } from "@/components/ui/button";
import { Skeleton } from "@/components/ui/skeleton";
import { Chip, RelationBadge, SourceIcon } from "@/components/shell/badges";
import { RedactedText, RedactionLegend } from "./RedactedText";
import { usePatchFinding } from "./FindingsTab";
import { cn } from "@/lib/utils";

function ItemImage({ item }: { item: ItemDetail }) {
  const [sent, setSent] = useState(true);
  const src = assetUrl(sent ? item.redacted_image_url ?? item.image_url : item.image_url);
  return (
    <figure className="space-y-2">
      <div className="flex items-center justify-between">
        <figcaption className="flex items-center gap-1.5 text-xs text-muted-foreground">
          <ScanEye className="size-3.5 text-primary" /> Read by Nemotron 3.5 Super VL
        </figcaption>
        <div role="group" aria-label="Image version" className="inline-flex rounded-lg border p-0.5 text-xs">
          {[false, true].map((v) => (
            <button key={String(v)} onClick={() => setSent(v)} aria-pressed={sent === v}
              className={cn("rounded-md px-2 py-1 font-medium focus-visible:ring-2 focus-visible:ring-ring focus-visible:outline-none", sent === v ? "bg-primary text-primary-foreground" : "text-muted-foreground")}>
              {v ? "As sent to requester" : "Original"}
            </button>
          ))}
        </div>
      </div>
      {/* eslint-disable-next-line @next/next/no-img-element -- dynamic backend image, not a static asset */}
      <img src={src} alt={sent ? "Image as sent to the requester, third parties blacked out" : "Original image"} className="max-w-full rounded-lg border" />
    </figure>
  );
}

export function ItemDrawer({ caseId, itemId, onClose }: { caseId: string; itemId: string | null; onClose: () => void }) {
  const qc = useQueryClient();
  const { data: item, isLoading } = useQuery({
    queryKey: qk.item(caseId, itemId ?? ""),
    queryFn: () => api.getItem(caseId, itemId!),
    enabled: !!itemId,
  });
  const patchFinding = usePatchFinding(caseId);
  const patchSpan = useMutation({
    mutationFn: (s: Span) => api.patchSpan(caseId, s.id, { action: s.action === "redact" ? "keep" : "redact" }),
    onSuccess: (span) => {
      // Optimistically patch the span, then refetch the item so redacted_text + counts come from the source of truth.
      qc.setQueryData<ItemDetail>(qk.item(caseId, span.item_id), (old) => old && { ...old, spans: old.spans.map((x) => (x.id === span.id ? span : x)) });
      qc.invalidateQueries({ queryKey: qk.item(caseId, span.item_id) });
      qc.invalidateQueries({ queryKey: qk.findings(caseId) });
      qc.invalidateQueries({ queryKey: qk.pkg(caseId) });
      qc.invalidateQueries({ queryKey: qk.audit(caseId) });
      toast.success(span.action === "redact" ? "Span redacted" : "Span kept visible");
    },
    onError: (e: Error) => toast.error(e.message),
  });

  const f = item?.finding;
  return (
    <Sheet open={!!itemId} onOpenChange={(o) => !o && onClose()}>
      <SheetContent className="w-full gap-0 overflow-y-auto sm:max-w-[640px]">
        {isLoading || !item ? (
          <div className="space-y-4 p-6"><Skeleton className="h-6 w-2/3" /><Skeleton className="h-40 w-full" /></div>
        ) : (
          <>
            <SheetHeader className="border-b p-6">
              <div className="flex items-center gap-2 text-xs text-muted-foreground">
                <SourceIcon source={item.source} /> {SOURCE_LABEL[item.source]} · <span className="font-mono">{item.item_id}</span> · {fmtDateTime(item.timestamp)}
              </div>
              <SheetTitle className="text-base">{item.title}</SheetTitle>
              <SheetDescription asChild>
                <div className="flex flex-wrap gap-1.5">
                  {f && <RelationBadge relation={f.relation} />}
                  {Object.entries(item.metadata).map(([k, v]) => <Chip key={k}>{k}: {v}</Chip>)}
                </div>
              </SheetDescription>
            </SheetHeader>

            <div className="space-y-5 p-6">
              {item.image_url && <ItemImage item={item} />}
              <div className="rounded-xl border bg-surface p-4">
                <RedactedText text={item.text} spans={item.spans} onToggle={f?.included ? (s) => patchSpan.mutate(s) : undefined} pending={patchSpan.isPending ? patchSpan.variables?.id : null} />
              </div>
              <RedactionLegend />

              {f && (
                <div className="space-y-3 rounded-xl border bg-card p-4">
                  <h4 className="text-sm font-semibold">Why</h4>
                  <p className="text-sm">{f.rationale}</p>
                  <blockquote className="flex items-start gap-2 border-l-2 border-primary/40 pl-3 text-sm italic">
                    &ldquo;{f.evidence_quote}&rdquo;
                    {f.evidence_verified ? (
                      <BadgeCheck className="mt-0.5 size-4 shrink-0 text-success" aria-label="Quote verified verbatim in the record" />
                    ) : (
                      <CircleAlert className="mt-0.5 size-4 shrink-0 text-warning-strong" aria-label="Quote could not be verified" />
                    )}
                  </blockquote>
                  <dl className="grid grid-cols-[130px_1fr] gap-y-1.5 text-sm">
                    <dt className="text-muted-foreground">Confidence</dt><dd className="font-mono tabular">{f.confidence.toFixed(2)}</dd>
                    <dt className="text-muted-foreground">Categories</dt><dd className="flex flex-wrap gap-1">{f.categories.map((c) => <Chip key={c}>{CATEGORY_LABEL[c]}</Chip>)}</dd>
                    <dt className="text-muted-foreground">Processing activity</dt><dd className="font-mono text-xs leading-5">{f.processing_activity_id ?? "–"}</dd>
                    <dt className="text-muted-foreground">Found by</dt><dd>{f.found_by.join(", ")}</dd>
                  </dl>
                </div>
              )}

              {f && (
                <div className="flex flex-wrap gap-2">
                  {f.included && f.needs_review && (
                    <Button onClick={() => patchFinding.mutate({ itemId: item.item_id, patch: { needs_review: false } })} disabled={patchFinding.isPending}>
                      <BadgeCheck /> Confirm
                    </Button>
                  )}
                  <Button variant="outline" onClick={() => patchFinding.mutate({ itemId: item.item_id, patch: { included: !f.included } })} disabled={patchFinding.isPending}>
                    {f.included ? <><MinusCircle /> Exclude</> : <><PlusCircle /> Include</>}
                  </Button>
                </div>
              )}
              {!f && <p className="text-sm text-muted-foreground">This record was not a candidate in the latest run.</p>}
            </div>
          </>
        )}
      </SheetContent>
    </Sheet>
  );
}
