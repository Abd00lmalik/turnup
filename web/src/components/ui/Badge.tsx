import type { HTMLAttributes } from "react";
import { cn } from "@/lib/cn";

export type BadgeTone = "neutral" | "accent" | "success" | "warning" | "error";

const toneClasses: Record<BadgeTone, string> = {
  /* All pairs are soft background + strong text: WCAG AA. */
  neutral: "bg-cream text-ink-muted border-border-strong",
  accent: "bg-accent-soft text-accent-deep border-transparent",
  success: "bg-success-soft text-success-strong border-transparent",
  warning: "bg-warning-soft text-warning-strong border-transparent",
  error: "bg-error-soft text-error-strong border-transparent",
} as const;

export interface BadgeProps extends HTMLAttributes<HTMLSpanElement> {
  tone?: BadgeTone;
  /** Leading dot in the tone color. */
  dot?: boolean;
}

/** Compact status label. Non-interactive; never the only carrier of meaning. */
export function Badge({
  tone = "neutral",
  dot = false,
  className,
  children,
  ...props
}: BadgeProps) {
  return (
    <span
      className={cn(
        "inline-flex items-center gap-1.5 rounded-full border px-2.5 py-0.5",
        "font-display text-xs font-semibold tracking-wide",
        toneClasses[tone],
        className,
      )}
      {...props}
    >
      {dot && (
        <span
          aria-hidden="true"
          className={cn(
            "h-1.5 w-1.5 rounded-full",
            tone === "neutral" && "bg-ink-muted",
            tone === "accent" && "bg-accent-strong",
            tone === "success" && "bg-success",
            tone === "warning" && "bg-warning",
            tone === "error" && "bg-error",
          )}
        />
      )}
      {children}
    </span>
  );
}
