import { EventStatus, type EventStatusValue, type EventOutcomeValue } from "@/lib/gno/constants";
import type { EventInfo } from "@/lib/types";

/**
 * Event discovery categories.
 *
 * The classification mirrors the realm's own lifecycle
 * (r/turnup/types.gno) - the frontend never invents states:
 *
 *  - open:      contract Status == Open and the end time not reached.
 *               Availability refines it per event: "accepting" (cutoff in
 *               the future and spots left), "full", or "closed" (cutoff
 *               passed - the contract rejects Reserve after the cutoff
 *               regardless of the Status byte).
 *  - checkin:   contract Status == CheckInActive - the organizer opened
 *               the shared-QR check-in window.
 *  - ended:     Status Settled or Cancelled (terminal), OR the end time
 *               passed. An ended event that is not Settled/Cancelled is
 *               "awaiting settlement" - it must never be presented as
 *               settled; the settlement card only claims payouts once
 *               Status == Settled.
 *
 * All comparisons use unix seconds from the contract; `nowSec` is the
 * caller's clock (seconds), so callers can pass a fixed value in tests.
 * Timezones never enter the comparison - the contract stores unix time.
 */

export type EventCategory = "open" | "checkin" | "ended";
export type EventAvailability = "accepting" | "full" | "closed";
export type SettlementState = "settled" | "cancelled" | "awaiting" | "none";

export interface EventClassification {
  category: EventCategory;
  /** Within "open": whether a reservation is actually possible now. */
  availability: EventAvailability;
  /** Terminal state detail within "ended". */
  settlement: SettlementState;
}

/** Classify one event against the contract state and schedule. Pure. */
export function classifyEvent(event: EventInfo, nowSec: number): EventClassification {
  const status = event.status as EventStatusValue;
  const ended = nowSec >= event.endTime;

  if (status === EventStatus.CheckInActive && !ended) {
    return { category: "checkin", availability: "closed", settlement: ended ? "awaiting" : "none" };
  }
  if (status === EventStatus.Cancelled) {
    return { category: "ended", availability: "closed", settlement: "cancelled" };
  }
  if (status === EventStatus.Settled) {
    return { category: "ended", availability: "closed", settlement: "settled" };
  }
  if (ended) {
    /* Past the end time but not yet Settled/Cancelled on-chain: awaiting
       the permissionless Settle transaction. */
    return { category: "ended", availability: "closed", settlement: "awaiting" };
  }

  /* Status == Open (or the odd None), still before the end time. */
  const cutoffPassed = nowSec >= event.reservationCutoff;
  const full = event.reservedCount >= event.capacity;
  if (cutoffPassed) {
    return { category: "open", availability: "closed", settlement: "none" };
  }
  if (full) {
    return { category: "open", availability: "full", settlement: "none" };
  }
  return { category: "open", availability: "accepting", settlement: "none" };
}

/** Human-readable end-state text for an ended event (never claims a
    settlement that has not happened). */
export function settlementText(event: EventInfo, nowSec = Math.floor(Date.now() / 1000)): string {
  const outcome = event.outcome as EventOutcomeValue;
  switch (classifyEvent(event, nowSec).settlement) {
    case "settled":
      if (outcome === 2 /* OrganizerFailed */) {
        return "Settled · organizer failed, deposits refunded";
      }
      return event.attendeesCount > 0
        ? `Settled · ${event.attendeesCount} checked in, deposits settled on-chain`
        : "Settled · nobody attended, deposits refunded";
    case "cancelled":
      return "Cancelled · all deposits were refunded";
    case "awaiting":
      return "Ended · awaiting settlement (deposits release when it settles)";
    default:
      return "";
  }
}
