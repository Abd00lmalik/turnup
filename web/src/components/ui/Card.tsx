import type { HTMLAttributes } from "react";
import { cn } from "@/lib/cn";

export interface CardProps extends HTMLAttributes<HTMLDivElement> {
  /** Removes the default surface styling (for custom compositions). */
  bare?: boolean;
  /** Adds hover lift — for interactive cards only. */
  interactive?: boolean;
}

/** Surface card — white tile on the cream canvas, soft warm shadow. */
export function Card({
  bare = false,
  interactive = false,
  className,
  ...props
}: CardProps) {
  return (
    <div
      className={cn(
        !bare &&
          cn(
            "bg-surface rounded-xl border border-border shadow-card",
            interactive &&
              "transition-transform duration-200 ease-[cubic-bezier(0.22,1,0.36,1)] hover:-translate-y-0.5 hover:shadow-pop",
          ),
        className,
      )}
      {...props}
    />
  );
}
