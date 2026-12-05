import type { ReactNode } from "react";
import { LogoMark } from "@/design/Logo";
import { cn } from "@/lib/cn";

export interface EmptyStateProps {
  title: string;
  description?: string;
  /** Rendered action (e.g. a Button) below the copy. */
  action?: ReactNode;
  className?: string;
}

/** Friendly empty state — used wherever a list can be empty. */
export function EmptyState({
  title,
  description,
  action,
  className,
}: EmptyStateProps) {
  return (
    <div
      className={cn(
        "flex flex-col items-center justify-center rounded-xl border border-dashed border-border-strong",
        "bg-surface/60 px-6 py-12 text-center",
        className,
      )}
    >
      <LogoMark
        variant="outline"
        size={40}
        className="text-ink-muted/50"
        aria-hidden="true"
      />
      <h3 className="mt-4 font-display text-base font-semibold text-ink">
        {title}
      </h3>
      {description && (
        <p className="mt-1.5 max-w-sm text-sm leading-relaxed text-ink-muted">
          {description}
        </p>
      )}
      {action && <div className="mt-5">{action}</div>}
    </div>
  );
}
