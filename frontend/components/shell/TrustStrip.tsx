"use client";

import { useEffect, useState } from "react";
import { useHealth } from "@/lib/hooks/queries";
import { getApiMode, type ApiMode } from "@/lib/config";
import { modelShortName } from "@/lib/format";
import { cn } from "@/lib/utils";

export function TrustStrip() {
  const { data, isError, isLoading } = useHealth();
  const [mode, setMode] = useState<ApiMode | null>(null);
  // eslint-disable-next-line react-hooks/set-state-in-effect -- read localStorage override after hydration
  useEffect(() => setMode(getApiMode()), []);

  return (
    <div className="flex items-center gap-2 text-xs text-muted-foreground">
      <span
        className={cn("size-2 rounded-full", isLoading ? "bg-muted-foreground/40" : isError ? "bg-danger" : "bg-success")}
        aria-label={isError ? "Backend unreachable" : "Backend ok"}
      />
      {data ? (
        <span className="flex flex-wrap items-center gap-x-1.5">
          <span>{data.provider}</span>·<span className="font-medium text-foreground">{modelShortName(data.models.agent)}</span>·
          <span>{data.data_residency}</span>·<span>{data.zdr_enabled ? "ZDR on" : "ZDR off"}</span>
        </span>
      ) : (
        <span>{isError ? "Backend unreachable" : "Connecting..."}</span>
      )}
      {data?.pipeline_mode === "stub" && <Tag className="bg-warning-soft text-warning-strong border-warning/40">STUB</Tag>}
      {mode && mode !== "live" && <Tag className="bg-info-soft text-primary border-primary/30">{mode.toUpperCase()}</Tag>}
    </div>
  );
}

function Tag({ children, className }: { children: React.ReactNode; className?: string }) {
  return <span className={cn("rounded-md border px-1.5 py-0.5 text-[10px] font-semibold tracking-wide", className)}>{children}</span>;
}
