import { Link } from "react-router-dom";
import { Card } from "@/components/ui/Card";
import { EventStatusBadge } from "@/components/ui/StatusBadge";
import { Badge } from "@/components/ui/Badge";
import { formatGnot, formatDateTime } from "@/lib/format";
import { Policy } from "@/lib/gno/constants";
import type { EventInfo } from "@/lib/types";
import { cn } from "@/lib/cn";

/* Inline mini-icons (stroke style, currentColor). */

function IconCalendar({ className }: { className?: string }) {
  return (
    <svg
      viewBox="0 0 16 16"
      width="14"
      height="14"
      className={className}
      aria-hidden="true"
    >
      <rect
        x="1.5"
        y="2.5"
        width="13"
        height="12"
        rx="2.5"
        fill="none"
        stroke="currentColor"
        strokeWidth="1.4"
      />
      <path
        d="M1.5 6h13M5 1.5v3M11 1.5v3"
        stroke="currentColor"
        strokeWidth="1.4"
        strokeLinecap="round"
      />
    </svg>
  );
}

function IconPin({ className }: { className?: string }) {
  return (
    <svg
      viewBox="0 0 16 16"
      width="14"
      height="14"
      className={className}
      aria-hidden="true"
    >
      <path
        d="M8 1.75c2.9 0 5.25 2.3 5.25 5.15 0 3.5-3.5 7.35-5.25 7.35S2.75 10.4 2.75 6.9C2.75 4.05 5.1 1.75 8 1.75Z"
        fill="none"
        stroke="currentColor"
        strokeWidth="1.4"
      />
      <circle cx="8" cy="6.75" r="1.6" fill="currentColor" />
    </svg>
  );
}

function IconGlobe({ className }: { className?: string }) {
  return (
    <svg
      viewBox="0 0 16 16"
      width="14"
      height="14"
      className={className}
      aria-hidden="true"
    >
      <circle cx="8" cy="8" r="6.4" fill="none" stroke="currentColor" strokeWidth="1.4" />
      <path
        d="M1.6 8h12.8M8 1.6c-2.1 2-2.1 10.8 0 12.8M8 1.6c2.1 2 2.1 10.8 0 12.8"
        fill="none"
        stroke="currentColor"
        strokeWidth="1.2"
      />
    </svg>
  );
}

export interface EventCardProps {
  event: EventInfo;
  /** Render as a link into the app (default) or a plain visual card. */
  interactive?: boolean;
  className?: string;
}

/**
 * EventCard — the single way an event is summarized anywhere in the app
 * (home, explore, dashboards, landing preview).
 */
export function EventCard({ event, interactive = true, className }: EventCardProps) {
  const spotsLeft = Math.max(0, event.capacity - event.reservedCount);
  const full = spotsLeft === 0;
  const fill = event.capacity > 0 ? event.reservedCount / event.capacity : 0;

  const body = (
    <>
      <div className="flex items-start justify-between gap-3">
        <h3 className="font-display text-[17px] font-bold leading-snug text-ink">
          {event.name}
        </h3>
        <EventStatusBadge status={event.status} outcome={event.outcome} className="shrink-0" />
      </div>

      <div className="mt-2.5 flex flex-wrap items-center gap-x-4 gap-y-1 text-[13px] text-ink-muted">
        <span className="num inline-flex items-center gap-1.5">
          <IconCalendar />
          {formatDateTime(event.eventTime)}
        </span>
        {event.location ? (
          <span className="inline-flex items-center gap-1.5">
            <IconPin />
            {event.location}
          </span>
        ) : (
          <span className="inline-flex items-center gap-1.5">
            <IconGlobe />
            Online
          </span>
        )}
      </div>

      <div className="mt-4 flex items-end justify-between gap-3">
        <div>
          <p className="text-[11px] font-semibold uppercase tracking-wider text-ink-muted">
            Refundable deposit
          </p>
          <p className="num mt-0.5 font-display text-xl font-extrabold text-accent-deep">
            {formatGnot(event.depositUgnot)}
            <span className="ml-1 text-sm font-bold">GNOT</span>
          </p>
        </div>
        <div className="text-right">
          {full ? (
            <Badge tone="neutral">Full</Badge>
          ) : (
            <p className="num text-[13px] font-semibold text-ink">
              {spotsLeft} {spotsLeft === 1 ? "spot" : "spots"} left
              <span className="text-ink-muted"> of {event.capacity}</span>
            </p>
          )}
          {event.policy === Policy.Attendees && !full && (
            <p className="mt-0.5 text-[11px] text-ink-muted">
              no-shows split among attendees
            </p>
          )}
        </div>
      </div>

      {/* Capacity meter */}
      <div
        className="mt-3 h-1.5 w-full overflow-hidden rounded-full bg-cream"
        role="img"
        aria-label={`${event.reservedCount} of ${event.capacity} spots reserved`}
      >
        <div
          className={cn(
            "h-full rounded-full transition-[width] duration-500",
            full ? "bg-ink-muted" : "bg-accent",
          )}
          style={{ width: `${Math.min(100, Math.round(fill * 100))}%` }}
        />
      </div>
    </>
  );

  if (!interactive) {
    return (
      <Card className={cn("block p-4 sm:p-5", className)}>
        {body}
      </Card>
    );
  }

  return (
    <Card
      interactive
      className={cn("block p-4 transition-shadow sm:p-5", className)}
    >
      <Link
        to={`/app/events/${event.id}`}
        className="focus:outline-none"
        aria-label={`Open event: ${event.name}`}
      >
        {body}
      </Link>
    </Card>
  );
}
