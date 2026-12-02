export const TABS = ["overview", "run", "findings", "package", "audit"] as const;
export type Tab = (typeof TABS)[number];
