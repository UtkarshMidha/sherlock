"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";
import { motion } from "framer-motion";
import { BarChart3, Inbox, Settings, Sparkles, Telescope } from "lucide-react";
import { cn } from "@/lib/utils";
import { useCases } from "@/lib/hooks/queries";
import { WORKSPACE } from "@/lib/config";
import { SherlockMark } from "@/components/brand/SherlockMark";
import { CompanyLogo } from "@/components/brand/CompanyLogo";
import { Button } from "@/components/ui/button";
import { DemoPanel } from "./DemoPanel";

const NAV = [
  { href: "/", label: "Requests", icon: Inbox },
  { href: "/benchmark", label: "Benchmark", icon: BarChart3 },
  { href: "/analysis", label: "Analysis", icon: Telescope },
];

const isOpen = (s: string) => !["approved", "sent"].includes(s);

export function Sidebar() {
  const pathname = usePathname();
  const { data: cases } = useCases();
  const open = cases?.filter((c) => isOpen(c.status)).length;

  return (
    <aside className="no-print sticky top-0 flex h-screen w-(--sidebar-w) shrink-0 flex-col border-r bg-sidebar">
      <div className="px-5 pt-6 pb-7">
        <Link href="/" className="flex items-center gap-2.5 rounded-lg focus-visible:ring-2 focus-visible:ring-ring focus-visible:outline-none">
          <SherlockMark size={38} title="" />
          <span className="font-display text-[34px] leading-none tracking-tight">Sherlock</span>
        </Link>
        <p className="mt-2.5 font-display text-[15px] text-muted-foreground italic">Every trace, every case.</p>
      </div>

      <nav aria-label="Main" className="flex flex-col gap-0.5 px-3">
        {NAV.map(({ href, label, icon: Icon }) => {
          const active = href === "/" ? pathname === "/" || pathname.startsWith("/cases") : pathname.startsWith(href);
          return (
            <Link
              key={href}
              href={href}
              aria-current={active ? "page" : undefined}
              className={cn(
                "relative flex items-center gap-2.5 rounded-lg px-3 py-2 text-sm transition-colors focus-visible:ring-2 focus-visible:ring-ring focus-visible:outline-none",
                active ? "font-medium text-foreground" : "text-muted-foreground hover:text-foreground",
              )}
            >
              {active && <motion.span layoutId="nav-active" className="absolute inset-0 rounded-lg bg-card shadow-sm ring-1 ring-border" transition={{ type: "spring", stiffness: 420, damping: 34 }} />}
              <Icon className={cn("relative size-4", active && "text-primary")} strokeWidth={1.75} />
              <span className="relative">{label}</span>
              {href === "/" && !!open && (
                <span className="relative ml-auto rounded-full bg-primary px-1.5 py-px text-[10px] font-semibold text-primary-foreground tabular">{open}</span>
              )}
            </Link>
          );
        })}
      </nav>

      <div className="mt-auto space-y-3 p-3">
        <DemoPanel />
        <OrgCard used={cases?.filter((c) => new Date(c.received_at).getMonth() === new Date().getMonth()).length} />
      </div>
    </aside>
  );
}

function OrgCard({ used }: { used?: number }) {
  const pct = used == null ? 0 : Math.min(100, (used / WORKSPACE.planLimit) * 100);
  return (
    <div className="rounded-xl border bg-card p-3 shadow-sm">
      <div className="flex items-center gap-2.5">
        <CompanyLogo size={36} />
        <div className="min-w-0 flex-1">
          <p className="truncate text-sm font-semibold">{WORKSPACE.company}</p>
          <p className="text-xs text-muted-foreground">{WORKSPACE.plan} plan</p>
        </div>
        <Link href="/settings" aria-label="Settings" title="Settings"
          className="rounded-md p-1.5 text-muted-foreground transition-colors hover:bg-surface hover:text-foreground focus-visible:ring-2 focus-visible:ring-ring focus-visible:outline-none">
          <Settings className="size-4" />
        </Link>
      </div>
      <div className="mt-3">
        <div className="flex justify-between text-[11px] text-muted-foreground">
          <span>Requests this month</span>
          <span className="font-mono tabular">{used ?? "–"} / {WORKSPACE.planLimit}</span>
        </div>
        <div className="mt-1 h-1.5 overflow-hidden rounded-full bg-muted">
          <motion.div className="h-full rounded-full bg-primary" initial={{ width: 0 }} animate={{ width: `${pct}%` }} transition={{ duration: 0.8, ease: [0.22, 1, 0.36, 1] }} />
        </div>
      </div>
      <Button asChild size="sm" className="mt-3 w-full">
        <Link href="/pricing"><Sparkles /> Upgrade plan</Link>
      </Button>
    </div>
  );
}
