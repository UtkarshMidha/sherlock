import { cn } from "@/lib/utils";

/**
 * Original Sherlock mascot: a friendly detective with a deerstalker hat, round glasses and a magnifying glass.
 * Colours come from theme tokens (--mascot-*). `scanning` animates the magnifying glass (off under reduced motion).
 */
export function SherlockMark({ size = 24, scanning = false, className, title = "Sherlock" }: { size?: number; scanning?: boolean; className?: string; title?: string }) {
  return (
    <svg width={size} height={size} viewBox="0 0 64 64" {...(title ? { role: "img", "aria-label": title } : { "aria-hidden": true })} className={cn("shrink-0", className)}>
      {/* ear flaps */}
      <path d="M14 30 L11 41 Q14.5 42.5 18 36 Z" fill="var(--mascot-hat-dark)" />
      <path d="M46 30 L49 41 Q45.5 42.5 42 36 Z" fill="var(--mascot-hat-dark)" />
      {/* face */}
      <circle cx="30" cy="37" r="15" fill="var(--mascot-skin)" />
      {/* deerstalker crown + checks */}
      <path d="M13 31 C13 18 21 11 30 11 C39 11 47 18 47 31 Z" fill="var(--mascot-hat)" />
      <path d="M22 13.5 L20 31 M30 11 L30 31 M38 13.5 L40 31 M15 24 L45 24" stroke="var(--mascot-hat-dark)" strokeWidth="1.4" opacity="0.55" fill="none" />
      {/* front and back peaks */}
      <path d="M7 31 Q30 25.5 53 31 Q30 35.5 7 31 Z" fill="var(--mascot-hat-dark)" />
      <circle cx="30" cy="10.5" r="2.2" fill="var(--mascot-hat-dark)" />
      {/* glasses */}
      <circle cx="24.5" cy="38" r="4.6" fill="var(--mascot-glass)" stroke="var(--mascot-ink)" strokeWidth="2" />
      <circle cx="35.5" cy="38" r="4.6" fill="var(--mascot-glass)" stroke="var(--mascot-ink)" strokeWidth="2" />
      <path d="M29.1 38 H30.9" stroke="var(--mascot-ink)" strokeWidth="2" strokeLinecap="round" />
      <circle cx="24.5" cy="38.5" r="1.4" fill="var(--mascot-ink)" />
      <circle cx="35.5" cy="38.5" r="1.4" fill="var(--mascot-ink)" />
      {/* smile */}
      <path d="M26 45.5 Q30 48.5 34 45.5" stroke="var(--mascot-ink)" strokeWidth="1.8" strokeLinecap="round" fill="none" />
      {/* magnifying glass */}
      <g className={scanning ? "sherlock-scan" : undefined}>
        <circle cx="50" cy="48" r="7.5" fill="var(--mascot-lens)" stroke="var(--mascot-ink)" strokeWidth="3" />
        <path d="M44.5 45 Q46 42.5 48.5 42" stroke="#ffffff" strokeWidth="1.6" strokeLinecap="round" fill="none" opacity="0.8" />
        <path d="M55.5 53.5 L61 59" stroke="var(--mascot-ink)" strokeWidth="4.5" strokeLinecap="round" />
      </g>
    </svg>
  );
}
