import { classifyEvent, type EventCategory } from "@/lib/events/categorize";
import type { EventInfo } from "@/lib/types";

/**
 * Event discovery priority + ordering (Phase 3).
 *
 * Every event collection in TurnUp orders by ONE rule derived from
 * authoritative on-chain state (the contract's status byte plus the
 * schedule against now - see classifyEvent):
 *
 *   1. Open events first,
 *   2. then check-in-live events,
 *   3. then ended events,
 *
 * and within each status the MOST RECENT events first (creation order:
 * sequential, never-reused event IDs - the realm exposes no creation
 * timestamp in its public views).
 *
 * Old ended events therefore never sit ahead of available open events,
 * and an event moves between categories automatically as its status or
 * time windows change - every view classifies from the same cached
 * chain data, so Home and the detail page can never disagree.
 */

/** Discovery lists paginate five events at a time. */
export const EVENT_PAGE_SIZE = 5;

/**
 * The priority categories in display order. "open" also honors the
 * contract's own availability nuance (full / cutoff-passed events stay
 * in the open category - the contract still reports Status Open - but
 * never sort ahead of events that are actually accepting reservations).
 */
export const PRIORITY_ORDER: readonly EventCategory[] = [
  "open",
  "checkin",
  "ended",
];

/** Human label for a priority category (used by section copy). */
export function categoryLabel(cat: EventCategory): string {
  switch (cat) {
    case "open":
      return "Open events";
    case "checkin":
      return "Check-in live";
    case "ended":
      return "Ended events";
  }
}

/**
 * The highest-priority category that has at least one event, or null when
 * there is nothing to show. Open beats check-in-live beats ended, so
 * ended events only surface when nothing is currently running.
 */
export function priorityCategory(
  events: readonly EventInfo[],
  nowSec: number,
): EventCategory | null {
  for (const cat of PRIORITY_ORDER) {
    if (events.some((e) => classifyEvent(e, nowSec).category === cat)) {
      return cat;
    }
  }
  return null;
}

/**
 * Order one category's events most-recent-first (creation order: the
 * realm assigns sequential IDs and never reuses them, so the highest ID
 * is the newest event). Availability (full / closed) is display info on
 * the card, never a sort criterion - the specification is strictly
 * "most recently created" within each status.
 */
export function eventsInCategory(
  events: readonly EventInfo[],
  category: EventCategory,
  nowSec: number,
): EventInfo[] {
  return events
    .filter((event) => classifyEvent(event, nowSec).category === category)
    .sort((a, b) => b.id - a.id); /* newest first */
}

/**
 * Full priority ordering for personal lists (dashboard, my spots):
 * open -> check-in-live -> ended, most recent first within each status.
 */
export function byStatusPriority(
  events: readonly EventInfo[],
  nowSec: number,
): EventInfo[] {
  return PRIORITY_ORDER.flatMap((cat) =>
    eventsInCategory(events, cat, nowSec),
  );
}
