"use client";

import { useState } from "react";
import { Maximize2, ScanEye, ShieldOff } from "lucide-react";
import { assetUrl } from "@/lib/api";
import { Dialog, DialogContent, DialogDescription, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { cn } from "@/lib/utils";

type Mode = "sent" | "original" | "both";

/**
 * Shows an image record read by Nemotron VL. With a redacted version it offers
 * "As sent to requester" (default), "Original" and "Side by side"; any view opens full size on click.
 */
export function ImageViewer({ original, redacted, blackedOut, title }: { original: string; redacted?: string; blackedOut?: number; title: string }) {
  const [mode, setMode] = useState<Mode>(redacted ? "sent" : "original");
  const [zoom, setZoom] = useState(false);
  const orig = assetUrl(original)!;
  const red = assetUrl(redacted);
  const modes: { id: Mode; label: string }[] = red
    ? [{ id: "sent", label: "As sent to requester" }, { id: "original", label: "Original" }, { id: "both", label: "Side by side" }]
    : [];

  const view = (cls: string) =>
    mode === "both" && red ? (
      <div className="grid grid-cols-2 gap-3">
        <Pane src={orig} label="Original" alt={`${title}, original`} cls={cls} />
        <Pane src={red} label="As sent to requester" alt={`${title}, third parties blacked out`} cls={cls} />
      </div>
    ) : (
      <Pane src={mode === "sent" && red ? red : orig} alt={mode === "sent" ? `${title}, third parties blacked out` : `${title}, original`} cls={cls} />
    );

  return (
    <figure className="space-y-2">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <figcaption className="flex items-center gap-1.5 text-xs text-muted-foreground">
          <ScanEye className="size-3.5 text-primary" /> Read by Nemotron 3.5 Super VL
          {blackedOut != null && blackedOut > 0 && (
            <span className="ml-1 inline-flex items-center gap-1 rounded-md bg-redact px-1.5 py-0.5 text-[11px] font-medium text-redact-foreground">
              <ShieldOff className="size-3" /> {blackedOut} {blackedOut === 1 ? "area" : "areas"} blacked out
            </span>
          )}
        </figcaption>
        {modes.length > 0 && (
          <div role="group" aria-label="Image version" className="inline-flex rounded-lg border bg-card p-0.5 text-xs">
            {modes.map((m) => (
              <button key={m.id} onClick={() => setMode(m.id)} aria-pressed={mode === m.id}
                className={cn("rounded-md px-2 py-1 font-medium focus-visible:ring-2 focus-visible:ring-ring focus-visible:outline-none", mode === m.id ? "bg-primary text-primary-foreground" : "text-muted-foreground hover:text-foreground")}>
                {m.label}
              </button>
            ))}
          </div>
        )}
      </div>
      <button type="button" onClick={() => setZoom(true)} className="group relative block w-full cursor-zoom-in rounded-lg text-left focus-visible:ring-2 focus-visible:ring-ring focus-visible:outline-none" aria-label="Open image full size">
        {view("max-h-80")}
        <span className="absolute top-2 right-2 rounded-md bg-background/90 p-1 opacity-0 shadow-sm transition-opacity group-hover:opacity-100 group-focus-visible:opacity-100">
          <Maximize2 className="size-3.5" />
        </span>
      </button>
      <Dialog open={zoom} onOpenChange={setZoom}>
        <DialogContent className="max-h-[92vh] overflow-y-auto sm:max-w-[min(1200px,94vw)]">
          <DialogHeader>
            <DialogTitle>{title}</DialogTitle>
            <DialogDescription>Read by Nemotron 3.5 Super VL{red ? ". The version sent to the requester has third parties blacked out." : "."}</DialogDescription>
          </DialogHeader>
          {view("max-h-[75vh]")}
        </DialogContent>
      </Dialog>
    </figure>
  );
}

function Pane({ src, alt, label, cls }: { src: string; alt: string; label?: string; cls: string }) {
  return (
    <div className="space-y-1">
      {label && <p className="text-[11px] font-medium text-muted-foreground">{label}</p>}
      {/* eslint-disable-next-line @next/next/no-img-element -- dynamic backend image, not a static asset */}
      <img src={src} alt={alt} className={cn("mx-auto w-full rounded-lg border bg-card object-contain", cls)} />
    </div>
  );
}
