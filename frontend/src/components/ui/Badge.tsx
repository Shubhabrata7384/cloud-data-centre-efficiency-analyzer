import type { ReactNode } from "react";
import { cn } from "@/lib/cn";

export type BadgeTone =
  | "neutral"
  | "accent"
  | "success"
  | "warning"
  | "error"
  | "danger"
  | "info"
  | "ideal"
  | "very_efficient"
  | "efficient"
  | "moderate"
  | "inefficient";

const TONE_CLASSES: Record<BadgeTone, string> = {
  neutral: "border-border-subtle bg-bg-muted text-text-secondary",
  accent: "border-accent/30 bg-accent-subtle text-accent-hover",
  success: "alert-success",
  warning: "alert-warning",
  error: "alert-error",
  danger: "alert-error",
  info: "alert-info",
  ideal: "tier-badge-ideal",
  very_efficient: "tier-badge-very-efficient",
  efficient: "tier-badge-efficient",
  moderate: "tier-badge-moderate",
  inefficient: "tier-badge-inefficient",
};

export function Badge({
  children,
  tone = "neutral",
  className,
  "data-testid": testId,
}: {
  children: ReactNode;
  tone?: BadgeTone;
  className?: string;
  "data-testid"?: string;
}) {
  return (
    <span
      data-testid={testId}
      className={cn(
        "inline-flex items-center gap-1.5 rounded-full border px-2.5 py-0.5 text-xs font-semibold whitespace-nowrap",
        TONE_CLASSES[tone],
        className
      )}
    >
      {children}
    </span>
  );
}
