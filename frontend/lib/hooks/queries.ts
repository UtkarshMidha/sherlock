"use client";

import { useQuery } from "@tanstack/react-query";
import { api } from "@/lib/api";
import { useSyncExternalStore } from "react";
import { config, getApiMode } from "@/lib/config";

export const qk = {
  health: ["health"] as const,
  cases: ["cases"] as const,
  case: (id: string) => ["case", id] as const,
  findings: (id: string) => ["findings", id] as const,
  item: (id: string, item: string) => ["item", id, item] as const,
  pkg: (id: string) => ["package", id] as const,
  audit: (id: string) => ["audit", id] as const,
  benchmark: ["benchmark"] as const,
  settings: ["settings"] as const,
};

export const useHealth = () =>
  useQuery({ queryKey: qk.health, queryFn: () => api.health(), refetchInterval: 30_000, retry: 0 });

export const useCases = () =>
  useQuery({ queryKey: qk.cases, queryFn: () => api.listCases(), refetchInterval: getApiMode() === "live" ? 5_000 : 2_000 });

export const useCase = (id: string) =>
  useQuery({
    queryKey: qk.case(id),
    queryFn: () => api.getCase(id),
    // poll fast while a run is in progress; slowly otherwise, so a reset of the shared demo inbox shows up
    refetchInterval: (q) => (q.state.data?.status === "running" ? 3_000 : getApiMode() === "live" ? 10_000 : false),
  });

export const useFindings = (id: string, enabled = true) =>
  useQuery({ queryKey: qk.findings(id), queryFn: () => api.listFindings(id), enabled });

export const usePackage = (id: string, enabled = true) =>
  // the package can 404 for a moment around run_completed; retry briefly instead of caching the 404
  useQuery({ queryKey: qk.pkg(id), queryFn: () => api.getPackage(id), enabled, retry: 4, retryDelay: 1500 });

export const useAudit = (id: string) => useQuery({ queryKey: qk.audit(id), queryFn: () => api.listAudit(id) });

export const useBenchmark = () => useQuery({ queryKey: qk.benchmark, queryFn: () => api.benchmark(), retry: 0 });

const noopSubscribe = () => () => {};
/** Current API mode, hydration-safe (server snapshot = build-time env). */
export const useApiMode = () => useSyncExternalStore(noopSubscribe, getApiMode, () => config.apiMode);
