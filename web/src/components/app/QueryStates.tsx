import type { ReactNode } from "react";
import { Button } from "@/components/ui/Button";
import { Card } from "@/components/ui/Card";

/**
 * Shared async states for chain-read sections. Every data section in the
 * app renders one of these when it is not showing content, so a failed
 * RPC can never leave an endless skeleton behind (the reported
 * post-creation freeze) and an empty result is a proper empty state.
 */

export function SectionErrorState({
  title = "Could not reach the chain",
  description = "The Onyx network did not answer in time. Your wallet and the chain are fine - this is a connection problem.",
  hint,
  onRetry,
  retryLabel = "Retry",
}: {
  title?: string;
  description?: string;
  /** Optional reassurance line under the description (e.g. the
      automatic background-retry cadence). */
  hint?: string;
  onRetry?: () => void;
  retryLabel?: string;
}) {
  return (
    <Card className="flex flex-col items-start gap-3 border-error/30 p-5">
      <p className="font-display text-sm font-bold text-error" role="alert">
        {title}
      </p>
      <p className="max-w-md text-[13px] leading-relaxed text-ink-muted">
        {description}
      </p>
      {hint && (
        <p className="max-w-md text-[12px] leading-relaxed text-ink-muted/90">
          {hint}
        </p>
      )}
      {onRetry && (
        <Button variant="secondary" size="sm" onClick={onRetry}>
          {retryLabel}
        </Button>
      )}
    </Card>
  );
}

export function SectionEmptyState({
  title,
  description,
  action,
}: {
  title: string;
  description: string;
  action?: ReactNode;
}) {
  return (
    <div className="rounded-2xl border border-dashed border-border-strong bg-surface p-8 text-center">
      <p className="font-display text-[15px] font-bold text-ink">{title}</p>
      <p className="mx-auto mt-1 max-w-sm text-[13px] leading-relaxed text-ink-muted">
        {description}
      </p>
      {action && <div className="mt-4">{action}</div>}
    </div>
  );
}

/**
 * A background refresh failed but previously loaded data is still on
 * screen. The content STAYS (a failed re-read must never blank a page
 * the user is looking at - the reported event-transition blanking); this
 * slim notice explains the numbers may be a moment old and offers Retry.
 */
export function StaleDataNotice({ onRetry }: { onRetry?: () => void }) {
  return (
    <div
      role="status"
      className="flex flex-wrap items-center justify-between gap-2 rounded-xl border border-warning/40 bg-warning-soft px-4 py-2.5"
    >
      <p className="text-[13px] font-medium text-warning-strong">
        Live refresh paused - the chain is slow to answer. Showing the last
        known state.
      </p>
      {onRetry && (
        <Button variant="secondary" size="sm" onClick={onRetry}>
          Retry
        </Button>
      )}
    </div>
  );
}

/** Map a TanStack Query error to the friendly message shown above. */
export function queryErrorMessage(error: unknown): string {
  const raw = error instanceof Error ? error.message : String(error);
  if (/abort|timed?\s*out|timeout/i.test(raw)) {
    return "The Onyx network did not answer in time. This is usually temporary - retrying normally works.";
  }
  if (/failed to fetch|network|ERR_/i.test(raw)) {
    return "The Onyx network could not be reached. Check your connection and retry.";
  }
  return raw || "Unexpected chain read error.";
}
