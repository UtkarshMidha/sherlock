"use client";

import { usePathname } from "next/navigation";
import { useEffect, useState } from "react";
import { TrustStrip } from "./TrustStrip";
import { useHealth } from "@/lib/hooks/queries";
import { getApiMode, setApiModeOverride } from "@/lib/config";

function titleFor(path: string) {
  if (path.startsWith("/cases")) return "Request";
  if (path.startsWith("/benchmark")) return "Benchmark";
  if (path.startsWith("/pricing")) return "Pricing";
  if (path.startsWith("/settings")) return "Settings";
  return "Requests";
}

export function Topbar() {
  const pathname = usePathname();
  const { isError } = useHealth();
  const [live, setLive] = useState(false);
  // eslint-disable-next-line react-hooks/set-state-in-effect -- read localStorage override after hydration
  useEffect(() => setLive(getApiMode() === "live"), []);

  return (
    <div className="no-print sticky top-0 z-30 border-b bg-background/90 backdrop-blur">
      {live && isError && (
        <div role="alert" className="flex items-center justify-between gap-4 bg-danger-soft px-8 py-2 text-sm text-danger">
          <span>Backend unreachable: set NEXT_PUBLIC_API_MODE=replay, or switch to replay now.</span>
          <button className="font-medium underline underline-offset-2" onClick={() => setApiModeOverride("replay")}>
            Switch to replay
          </button>
        </div>
      )}
      <header className="flex h-14 items-center justify-between gap-4 px-8">
        <h1 className="text-sm font-medium text-muted-foreground">{titleFor(pathname)}</h1>
        <TrustStrip />
      </header>
    </div>
  );
}
