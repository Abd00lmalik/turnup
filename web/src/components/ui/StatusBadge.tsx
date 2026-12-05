import {
  EventOutcome,
  EventStatus,
  ReservationState,
} from "@/lib/gno/constants";
import { Badge, type BadgeTone } from "@/components/ui/Badge";
import { cn } from "@/lib/cn";

/*
 * StatusBadge renders domain states exactly as the contract records them.
 * Labels are presentation-only; the numeric values come from the realm.
 */

export function EventStatusBadge({
  status,
  outcome,
  className,
}: {
  status: number;
  outcome?: number;
  className?: string;
}) {
  let tone: BadgeTone = "neutral";
  let label = "Unknown";

  switch (status) {
    case EventStatus.Open:
      tone = "success";
      label = "Open";
      break;
    case EventStatus.CheckInActive:
      tone = "accent";
      label = "Check-in live";
      break;
    case EventStatus.Cancelled:
      tone = "error";
      label = "Cancelled";
      break;
    case EventStatus.Settled:
      if (outcome === EventOutcome.Completed) {
        tone = "neutral";
        label = "Completed";
      } else if (outcome === EventOutcome.OrganizerFailed) {
        tone = "warning";
        label = "Organizer no-show";
      } else {
        tone = "error";
        label = "Cancelled";
      }
      break;
    default:
      break;
  }

  return (
    <Badge tone={tone} dot className={className}>
      {label}
    </Badge>
  );
}

export function ReservationStatusBadge({
  state,
  className,
}: {
  state: number;
  className?: string;
}) {
  let tone: BadgeTone = "neutral";
  let label = "No reservation";

  switch (state) {
    case ReservationState.Active:
      tone = "accent";
      label = "Reserved · deposit locked";
      break;
    case ReservationState.CheckedIn:
      tone = "success";
      label = "Checked in · refunded";
      break;
    case ReservationState.Refunded:
      tone = "neutral";
      label = "Refunded";
      break;
    case ReservationState.Forfeited:
      tone = "error";
      label = "Forfeited (no-show)";
      break;
    default:
      break;
  }

  return (
    <Badge tone={tone} dot className={className}>
      {label}
    </Badge>
  );
}

export function EventStatusPill({
  status,
  className,
}: {
  status: number;
  className?: string;
}) {
  /* Larger pill used on event pages (text label, no dot). */
  return (
    <EventStatusBadge status={status} className={cn("text-sm", className)} />
  );
}
