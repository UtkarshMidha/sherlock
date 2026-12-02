"use client";

import { useEffect, useState } from "react";
import { usePathname, useRouter } from "next/navigation";
import { useMutation, useQueryClient } from "@tanstack/react-query";
import { FlaskConical, Loader2, Mail, RotateCcw, ScanEye } from "lucide-react";
import { toast } from "sonner";
import { api } from "@/lib/api";
import { qk, useApiMode, useHealth } from "@/lib/hooks/queries";
import { cn } from "@/lib/utils";
import { LetterDialog } from "./LetterDialog";

/** Demo-only controls, kept out of the product UI: simulate incoming requests and reset the shared inbox. */
export function DemoPanel() {
  const router = useRouter();
  const pathname = usePathname();
  const qc = useQueryClient();
  const [letterOpen, setLetterOpen] = useState(false);
  const [armed, setArmed] = useState(false);

  useEffect(() => {
    if (!armed) return;
    const t = setTimeout(() => setArmed(false), 3000);
    return () => clearTimeout(t);
  }, [armed]);

  const email = useMutation({
    mutationFn: () => api.simulateEmail("S01"),
    onSuccess: (c) => {
      qc.invalidateQueries({ queryKey: qk.cases });
      if (pathname !== "/") router.push("/");
      toast.success(`New request from ${c.requester_name}`, { action: { label: "Open", onClick: () => router.push(`/cases/${c.id}`) } });
    },
    onError: (e: Error) => toast.error(`Could not simulate: ${e.message}`),
  });

  const reset = useMutation({
    mutationFn: () => api.reset(),
    onSuccess: () => {
      setArmed(false);
      qc.invalidateQueries();
      if (pathname !== "/") router.push("/");
      toast.success("Demo inbox reset");
    },
    onError: (e: Error) => toast.error(`Reset failed: ${e.message}`),
  });

  return (
    <div className="rounded-xl border border-dashed border-primary/30 bg-card/60 p-2">
      <div className="mb-1 flex items-center justify-between px-1.5 pt-0.5">
        <span className="flex items-center gap-1.5 text-[11px] font-semibold tracking-wider text-muted-foreground uppercase">
          <FlaskConical className="size-3.5" /> Demo
        </span>
        <ModeLabel />
      </div>
      <div className="grid gap-0.5">
        <DemoButton icon={email.isPending ? Loader2 : Mail} spin={email.isPending} onClick={() => email.mutate()} disabled={email.isPending}>
          New email request
        </DemoButton>
        <DemoButton icon={ScanEye} onClick={() => setLetterOpen(true)}>Letter by post</DemoButton>
        <DemoButton
          icon={reset.isPending ? Loader2 : RotateCcw}
          spin={reset.isPending}
          onClick={() => (armed ? reset.mutate() : setArmed(true))}
          disabled={reset.isPending}
          className={armed ? "bg-danger-soft text-danger hover:bg-danger-soft hover:text-danger" : undefined}
        >
          {armed ? "Click again to reset" : "Reset demo"}
        </DemoButton>
      </div>
      <LetterDialog open={letterOpen} onOpenChange={setLetterOpen} />
    </div>
  );
}

function DemoButton({ icon: Icon, spin, className, children, ...p }: React.ComponentProps<"button"> & { icon: typeof Mail; spin?: boolean }) {
  return (
    <button
      {...p}
      className={cn(
        "flex items-center gap-2 rounded-md px-2 py-1.5 text-left text-[13px] text-muted-foreground transition-colors hover:bg-surface hover:text-foreground focus-visible:ring-2 focus-visible:ring-ring focus-visible:outline-none disabled:opacity-60",
        className,
      )}
    >
      <Icon className={cn("size-3.5", spin && "animate-spin")} />
      {children}
    </button>
  );
}

function ModeLabel() {
  const mode = useApiMode();
  const { isError, isLoading, data } = useHealth();
  const down = mode === "live" && isError;
  const label = down ? "Offline" : data?.pipeline_mode === "stub" ? "Stub" : mode[0].toUpperCase() + mode.slice(1);
  return (
    <span className="flex items-center gap-1.5 text-[11px] text-muted-foreground" title="Data source (change it in Settings)">
      <span className={cn("size-1.5 rounded-full", isLoading ? "bg-muted-foreground/40" : down ? "bg-danger" : mode === "live" ? "bg-success" : "bg-primary")} />
      {label}
    </span>
  );
}
