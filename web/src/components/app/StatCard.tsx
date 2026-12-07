import { cn } from "@/lib/cn";
import { formatGnot } from "@/lib/format";

export interface StatCardProps {
  label: string;
  /** Integer ugnot (money variant). */
  valueUgnot?: number;
  /** Plain display value (count variant) - takes precedence. */
  valueText?: string;
  tone?: "default" | "accent" | "success" | "warning" | "error";
  sub?: string;
  className?: string;
}

const toneClasses = {
  default: "text-ink",
  accent: "text-accent-deep",
  success: "text-success-strong",
  warning: "text-warning-strong",
  error: "text-error-strong",
} as const;

/** Stat tile with tabular numerals - money or count. */
export function StatCard({
  label,
  valueUgnot,
  valueText,
  tone = "default",
  sub,
  className,
}: StatCardProps) {
  const value =
    valueText !== undefined
      ? valueText
      : valueUgnot !== undefined
        ? formatGnot(valueUgnot)
        : "N/A";
  const unit =
    valueText === undefined && valueUgnot !== undefined ? (
      <span className="ml-1 text-[12px] font-bold text-ink-muted">GNOT</span>
    ) : null;
  return (
    <div
      className={cn(
        "rounded-xl border border-border bg-surface p-4 shadow-card",
        className,
      )}
    >
      <p className="text-[11px] font-semibold uppercase tracking-wider text-ink-muted">
        {label}
      </p>
      <p className={cn("num mt-1 font-display text-xl font-extrabold", toneClasses[tone])}>
        {value}
        {unit}
      </p>
      {sub && <p className="mt-1 text-[12px] text-ink-muted">{sub}</p>}
    </div>
  );
}
