"use client";

import { QueryCache, QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { ApiRequestError } from "@/lib/api-types";
import { useState } from "react";
import { Toaster } from "sonner";
import { MotionConfig } from "framer-motion";
import { TooltipProvider } from "@/components/ui/tooltip";

export function Providers({ children }: { children: React.ReactNode }) {
  const [client] = useState(() => {
    const is404 = (e: unknown) => e instanceof ApiRequestError && e.status === 404;
    const qc: QueryClient = new QueryClient({
      // A 404 on a case's sub-resource may mean the demo was reset: re-check the case, whose page redirects on 404.
      queryCache: new QueryCache({
        onError: (e, q) => {
          const [kind, caseId] = q.queryKey as [string, string?];
          if (is404(e) && caseId && ["findings", "package", "audit", "item"].includes(kind)) qc.invalidateQueries({ queryKey: ["case", caseId] });
        },
      }),
      defaultOptions: { queries: { retry: (n, e) => !is404(e) && n < 1, refetchOnWindowFocus: false, staleTime: 2_000 } },
    });
    return qc;
  });
  return (
    <QueryClientProvider client={client}>
      <MotionConfig reducedMotion="user">
        <TooltipProvider delayDuration={200}>
          {children}
          <Toaster position="bottom-right" richColors closeButton />
        </TooltipProvider>
      </MotionConfig>
    </QueryClientProvider>
  );
}
