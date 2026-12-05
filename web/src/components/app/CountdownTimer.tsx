import { countdownParts } from "@/lib/format";
import { useNow } from "@/hooks/useNow";
import { cn } from "@/lib/cn";

export interface CountdownTimerProps {
  /** Target moment, unix seconds. */
  target: number;
  /** Verb rendered before the value, e.g. "Closes in". */
  label?: string;
  className?: string;
  /** Show seconds precision even above one hour. */
  showSeconds?: boolean;
}

/** Live countdown — content, not decoration; updates for everyone. */
export function CountdownTimer({
  target,
  label,
  className,
  showSeconds = false,
}: CountdownTimerProps) {
  const now = useNow(1_000);
  const parts = countdownParts(target, now);

  if (parts.total <= 0) return null;

  const verbose =
    parts.days > 0
      ? `${parts.days}d ${parts.hours}h ${parts.minutes}m`
      : parts.hours > 0
        ? `${parts.hours}h ${parts.minutes}m`
        : parts.minutes > 0
          ? `${parts.minutes}m ${showSeconds ? `${parts.seconds}s` : ""}`
          : `${parts.seconds}s`;

  return (
    <span
      className={cn("inline-flex items-center gap-1.5 text-[13px] text-ink", className)}
      aria-live="off"
    >
      {label && (
        <span className="text-ink-muted">{label}</span>
      )}
      <span className="num font-semibold" title={verbose}>
        {verbose}
      </span>
    </span>
  );
}
