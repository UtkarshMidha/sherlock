"use client";

import { useApiMode, useHealth } from "@/lib/hooks/queries";
import { setApiModeOverride } from "@/lib/config";

/** Stage safety net: if the live backend is down, offer the recorded replay in one click. */
export function BackendAlert() {
  const { isError } = useHealth();
  const live = useApiMode() === "live";
  if (!live || !isError) return null;
  return (
    <div role="alert" className="no-print sticky top-0 z-30 flex items-center justify-between gap-4 bg-danger-soft px-8 py-2 text-sm text-danger">
      <span>The backend is not reachable right now.</span>
      <button className="font-medium underline underline-offset-2" onClick={() => setApiModeOverride("replay")}>Switch to the recorded replay</button>
    </div>
  );
}
