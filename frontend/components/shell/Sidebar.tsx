"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";
import { CreditCard, Gauge, Inbox, Settings } from "lucide-react";
import { cn } from "@/lib/utils";
import { useHealth } from "@/lib/hooks/queries";
import { modelShortName } from "@/lib/format";
import { SherlockMark } from "@/components/brand/SherlockMark";

const NAV = [
  { href: "/", label: "Requests", icon: Inbox },
  { href: "/benchmark", label: "Benchmark", icon: Gauge },
  { href: "/pricing", label: "Pricing", icon: CreditCard },
  { href: "/settings", label: "Settings", icon: Settings },
];

export function Sidebar() {
  const pathname = usePathname();
  const { data: health } = useHealth();
  return (
    <aside className="no-print sticky top-0 flex h-screen w-60 shrink-0 flex-col border-r bg-sidebar">
      <div className="px-6 pt-6 pb-8">
        <Link href="/" className="flex items-center gap-2 text-lg font-semibold tracking-tight"><SherlockMark size={28} title="" />Sherlock</Link>
        <p className="text-xs text-muted-foreground">GDPR access-request autopilot</p>
      </div>
      <nav className="flex flex-col gap-0.5 px-3">
        {NAV.map(({ href, label, icon: Icon }) => {
          const active = href === "/" ? pathname === "/" || pathname.startsWith("/cases") : pathname.startsWith(href) || (href === "/pricing" && pathname.startsWith("/checkout"));
          return (
            <Link
              key={href}
              href={href}
              className={cn(
                "flex items-center gap-2.5 rounded-lg px-3 py-2 text-sm transition-colors focus-visible:ring-2 focus-visible:ring-ring focus-visible:outline-none",
                active ? "bg-sidebar-accent font-medium text-foreground" : "text-muted-foreground hover:bg-sidebar-accent hover:text-foreground",
              )}
            >
              <Icon className="size-4" strokeWidth={1.75} />
              {label}
            </Link>
          );
        })}
      </nav>
      <div className="mt-auto space-y-1 border-t px-6 py-4 text-xs text-muted-foreground">
        {/* Honest model + region label, read from backend config via /api/health (NFR-1) */}
        {health && (
          <p className="leading-relaxed">
            Model: {modelShortName(health.models.agent)} · {health.provider}
            <br />
            Region: {health.data_residency}
          </p>
        )}
        <p>Kesselberg Home GmbH · demo data</p>
      </div>
    </aside>
  );
}
