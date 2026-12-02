import { Database, FileText, Mail, MessageSquare, Newspaper, Phone, ShoppingBag, Ticket } from "lucide-react";
import type { CaseStatus, Relation, SourceType } from "@/lib/types";
import { RELATION_LABEL, SOURCE_LABEL } from "@/lib/format";
import { cn } from "@/lib/utils";

const pill = "inline-flex items-center gap-1 rounded-md border px-1.5 py-0.5 text-xs font-medium whitespace-nowrap";

export function DeadlinePill({ daysLeft }: { daysLeft: number }) {
  const cls =
    daysLeft < 0 ? "bg-danger text-white border-danger"
    : daysLeft < 7 ? "bg-danger-soft text-danger border-danger/30"
    : daysLeft <= 14 ? "bg-warning-soft text-warning-strong border-warning/40"
    : "bg-success-soft text-success border-success/30";
  const text = daysLeft < 0 ? `${-daysLeft} days overdue` : daysLeft === 1 ? "1 day left" : `${daysLeft} days left`;
  return <span className={cn(pill, "tabular", cls)}>{text}</span>;
}

const STATUS: Record<CaseStatus, { label: string; cls: string }> = {
  new: { label: "New", cls: "bg-surface text-foreground border-border" },
  verified: { label: "Verified", cls: "bg-info-soft text-primary border-primary/20" },
  running: { label: "Running", cls: "bg-info-soft text-primary border-primary/20" },
  review: { label: "In review", cls: "bg-warning-soft text-warning-strong border-warning/40" },
  approved: { label: "Approved", cls: "bg-success-soft text-success border-success/30" },
  sent: { label: "Sent", cls: "bg-success-soft text-success border-success/30" },
  failed: { label: "Failed", cls: "bg-danger-soft text-danger border-danger/30" },
};

export function StatusBadge({ status }: { status: CaseStatus }) {
  const s = STATUS[status];
  return (
    <span className={cn(pill, s.cls)}>
      {status === "running" && <span className="size-1.5 animate-pulse rounded-full bg-primary" />}
      {s.label}
    </span>
  );
}

const REL_CLS: Record<Relation, string> = {
  subject: "bg-info-soft text-primary border-primary/20",
  mentions_subject: "bg-surface text-foreground border-border",
  other_person: "bg-danger-soft text-danger border-danger/30",
  unrelated: "bg-surface text-muted-foreground border-border",
};

export function RelationBadge({ relation }: { relation: Relation }) {
  return <span className={cn(pill, REL_CLS[relation])}>{RELATION_LABEL[relation]}</span>;
}

const SOURCE_ICON: Record<SourceType, typeof Mail> = {
  email: Mail, crm: Database, order: ShoppingBag, ticket: Ticket, chat: MessageSquare, call: Phone, newsletter: Newspaper,
};

export function SourceIcon({ source, className }: { source: SourceType; className?: string }) {
  const Icon = SOURCE_ICON[source] ?? FileText;
  return <Icon className={cn("size-4 text-muted-foreground", className)} strokeWidth={1.75} aria-label={SOURCE_LABEL[source]} />;
}

export function Avatar({ name, size = "md" }: { name: string; size?: "md" | "lg" }) {
  const initials = name.split(/\s+/).filter(Boolean).slice(0, 2).map((w) => w[0]).join("").toUpperCase();
  return (
    <span
      aria-hidden
      className={cn(
        "flex shrink-0 items-center justify-center rounded-full bg-info-soft font-semibold text-primary",
        size === "lg" ? "size-16 text-xl ring-4 ring-card" : "size-8 text-xs",
      )}
    >
      {initials}
    </span>
  );
}

export function Chip({ children, className }: { children: React.ReactNode; className?: string }) {
  return <span className={cn("inline-flex items-center rounded-md bg-muted px-1.5 py-0.5 text-[11px] text-muted-foreground", className)}>{children}</span>;
}
