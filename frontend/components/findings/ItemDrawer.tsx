"use client";

import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { BadgeCheck, CircleAlert, MinusCircle, PlusCircle } from "lucide-react";
import { toast } from "sonner";
import { api } from "@/lib/api";
import { qk } from "@/lib/hooks/queries";
import type { ItemDetail, Span } from "@/lib/types";
import { CATEGORY_LABEL, fmtDateTime, humanize, itemRef } from "@/lib/format";

const FOUND_BY = { identifier: "Known identifier", thread: "Same conversation", agent_search: "Search agent" } as const;
import { Sheet, SheetContent, SheetDescription, SheetHeader, SheetTitle } from "@/components/ui/sheet";
import { Button } from "@/components/ui/button";
import { Skeleton } from "@/components/ui/skeleton";
import { Chip, RelationBadge, SourceIcon } from "@/components/shell/badges";
import { RedactedText, RedactionLegend } from "./RedactedText";
import { usePatchFinding } from "./FindingsTab";
import { ImageViewer } from "./ImageViewer";

function ItemImage({ item }: { item: ItemDetail }) {
  const blackedOut = item.spans.filter((s) => s.action === "redact" && s.kind !== "employee").length;
  // key: reset the view mode when another record opens in the drawer
  return <ImageViewer key={item.item_id} original={item.image_url!} redacted={item.redacted_image_url} blackedOut={blackedOut} title={item.title} />;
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
                <SourceIcon source={item.source} /> {itemRef(item.item_id)} · {fmtDateTime(item.timestamp)}
              </div>
              <SheetTitle className="text-base">{item.title}</SheetTitle>
              <SheetDescription asChild>
                <div className="flex flex-wrap gap-1.5">
                  {f && <RelationBadge relation={f.relation} />}
                  {Object.entries(item.metadata).map(([k, v]) => <Chip key={k}>{humanize(k)}: {v}</Chip>)}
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
                    <dt className="text-muted-foreground">Confidence</dt><dd className="tabular">{Math.round(f.confidence * 100)}%</dd>
                    <dt className="text-muted-foreground">Categories</dt><dd className="flex flex-wrap gap-1">{f.categories.map((c) => <Chip key={c}>{CATEGORY_LABEL[c]}</Chip>)}</dd>
                    <dt className="text-muted-foreground">Processing activity</dt><dd>{f.processing_activity_id ?? "–"}</dd>
                    <dt className="text-muted-foreground">Found by</dt><dd>{f.found_by.map((b) => FOUND_BY[b]).join(", ")}</dd>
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
