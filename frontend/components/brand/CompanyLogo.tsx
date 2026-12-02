import { cn } from "@/lib/utils";

/** Logo of the fictional demo customer "Kesselberg Home": a peak with a house, original artwork. Colours from tokens. */
export function CompanyLogo({ size = 32, className }: { size?: number; className?: string }) {
  return (
    <svg width={size} height={size} viewBox="0 0 32 32" aria-hidden className={cn("shrink-0", className)}>
      <rect width="32" height="32" rx="8" fill="var(--company)" />
      <circle cx="23" cy="9.5" r="2.6" fill="var(--company-accent)" />
      <path d="M4.5 24 L12.5 11.5 L17.5 18.5 L20 15.5 L27.5 24 Z" fill="var(--card)" opacity="0.95" />
      <path d="M10 24 V19.8 L13.5 16.9 L17 19.8 V24 Z" fill="var(--company)" />
      <rect x="12.6" y="20.6" width="1.8" height="3.4" fill="var(--company-accent)" />
    </svg>
  );
}
