"use client";

import { useEffect, useRef, useState } from "react";
import { useRouter } from "next/navigation";
import { useMutation, useQueryClient } from "@tanstack/react-query";
import { AnimatePresence, motion } from "framer-motion";
import { FileText, Loader2, ScanEye, Upload, X } from "lucide-react";
import { toast } from "sonner";
import { api, assetUrl } from "@/lib/api";
import { getApiMode } from "@/lib/config";
import { qk } from "@/lib/hooks/queries";
import { Button } from "@/components/ui/button";
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { cn } from "@/lib/utils";

interface Attachment { name: string; size: string; url: string; image: boolean; sample: boolean }

const fmtBytes = (n: number) => (n < 1024 * 1024 ? `${Math.max(1, Math.round(n / 1024))} KB` : `${(n / 1024 / 1024).toFixed(1)} MB`);

/** "Letter by post": attach the mailroom scan, Sherlock reads it with Nemotron VL and opens a new request. */
export function LetterDialog({ open, onOpenChange }: { open: boolean; onOpenChange: (o: boolean) => void }) {
  const router = useRouter();
  const qc = useQueryClient();
  const input = useRef<HTMLInputElement>(null);
  const [file, setFile] = useState<Attachment | null>(null);
  const [drag, setDrag] = useState(false);

  // free the object URL of a picked file when it is replaced or the dialog closes
  useEffect(() => () => { if (file && !file.sample) URL.revokeObjectURL(file.url); }, [file]);

  const read = useMutation({
    mutationFn: () => api.simulateLetter(),
    onSuccess: (c) => {
      qc.invalidateQueries({ queryKey: qk.cases });
      onOpenChange(false);
      setFile(null);
      toast.success(`Letter from ${c.requester_name} read and filed`);
      router.push(`/cases/${c.id}`);
    },
    onError: (e: Error) => toast.error(`Could not read the letter: ${e.message}`),
  });

  const pick = (f: File | undefined) => {
    if (!f) return;
    setFile({ name: f.name, size: fmtBytes(f.size), url: URL.createObjectURL(f), image: f.type.startsWith("image/"), sample: false });
  };
  const useSample = () =>
    setFile({
      name: "scan_letter_2026-12-02.png", size: "77 KB", image: true, sample: true,
      url: assetUrl(getApiMode() === "live" ? "/api/demo/letter-image" : "/mock/letter.svg")!,
    });

  return (
    <Dialog open={open} onOpenChange={(o) => { if (!read.isPending) { onOpenChange(o); if (!o) setFile(null); } }}>
      <DialogContent className="max-h-[90vh] overflow-y-auto sm:max-w-lg">
        <DialogHeader>
          <DialogTitle className="flex items-center gap-2"><ScanEye className="size-4 text-primary" /> New letter by post</DialogTitle>
          <DialogDescription>Attach the scanned letter. Sherlock reads it, picks out who is asking and for what, and files a new request.</DialogDescription>
        </DialogHeader>

        <AnimatePresence mode="wait" initial={false}>
          {!file ? (
            <motion.div key="drop" initial={{ opacity: 0 }} animate={{ opacity: 1 }} exit={{ opacity: 0 }} className="space-y-3">
              <label
                onDragOver={(e) => { e.preventDefault(); setDrag(true); }}
                onDragLeave={() => setDrag(false)}
                onDrop={(e) => { e.preventDefault(); setDrag(false); pick(e.dataTransfer.files[0]); }}
                className={cn(
                  "flex cursor-pointer flex-col items-center justify-center gap-2 rounded-xl border-2 border-dashed px-6 py-10 text-center transition-colors focus-within:ring-2 focus-within:ring-ring",
                  drag ? "border-primary bg-info-soft" : "border-border hover:border-primary/50 hover:bg-surface",
                )}
              >
                <span className="flex size-11 items-center justify-center rounded-full bg-info-soft text-primary"><Upload className="size-5" /></span>
                <span className="text-sm font-medium">Drop the scan here or <span className="text-primary underline underline-offset-2">browse</span></span>
                <span className="text-xs text-muted-foreground">PNG, JPG or PDF</span>
                <input ref={input} type="file" accept="image/*,application/pdf" className="sr-only" onChange={(e) => pick(e.target.files?.[0])} />
              </label>
              <p className="text-center text-xs text-muted-foreground">
                No scan at hand? <button type="button" onClick={useSample} className="font-medium text-primary underline underline-offset-2">Use the sample letter</button>
              </p>
            </motion.div>
          ) : (
            <motion.div key="file" initial={{ opacity: 0, y: 6 }} animate={{ opacity: 1, y: 0 }} exit={{ opacity: 0 }} className="space-y-3">
              <div className="overflow-hidden rounded-xl border bg-surface">
                {file.image ? (
                  // eslint-disable-next-line @next/next/no-img-element -- local preview of the attached scan
                  <img src={file.url} alt="Attached scan" className="mx-auto max-h-64 w-full object-contain p-3" />
                ) : (
                  <div className="flex h-40 items-center justify-center text-muted-foreground"><FileText className="size-10" /></div>
                )}
                <div className="flex items-center gap-2 border-t bg-card px-3 py-2 text-sm">
                  <FileText className="size-4 text-muted-foreground" />
                  <span className="min-w-0 flex-1 truncate font-medium">{file.name}</span>
                  <span className="text-xs text-muted-foreground">{file.size}</span>
                  <button type="button" onClick={() => setFile(null)} disabled={read.isPending} aria-label="Remove attachment"
                    className="rounded-md p-1 text-muted-foreground hover:bg-surface hover:text-foreground focus-visible:ring-2 focus-visible:ring-ring focus-visible:outline-none">
                    <X className="size-3.5" />
                  </button>
                </div>
              </div>
              {!file.sample && (
                <p className="text-xs text-muted-foreground">In this demo Sherlock reads the sample letter; your file stays in this browser.</p>
              )}
            </motion.div>
          )}
        </AnimatePresence>

        <DialogFooter>
          <Button variant="ghost" onClick={() => onOpenChange(false)} disabled={read.isPending}>Cancel</Button>
          <Button onClick={() => read.mutate()} disabled={!file || read.isPending}>
            {read.isPending ? <><Loader2 className="animate-spin" /> Reading the letter</> : <><ScanEye /> Read letter</>}
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}
