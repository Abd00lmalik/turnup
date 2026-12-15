import { describe, expect, it } from "vitest";
import {
  EVENT_PAGE_SIZE,
  PRIORITY_ORDER,
  byStatusPriority,
  eventsInCategory,
  priorityCategory,
} from "@/lib/events/prioritize";
import { classifyEvent } from "@/lib/events/categorize";
import type { EventInfo } from "@/lib/types";
import { EventStatus, EventOutcome } from "@/lib/gno/constants";

/**
 * Phase 3 selection rules, tested purely:
 *  - open events beat check-in-live events beat ended events,
 *  - within each status the most recent (highest ID = newest) come
 *    first, and old ended events never lead available open events.
 */

const NOW = Math.floor(Date.now() / 1000);
const HOUR = 3_600;

function event(overrides: Partial<EventInfo>): EventInfo {
  return {
    id: 1,
    name: `Event ${overrides.id ?? 1}`,
    description: "",
    organizer: "g1" + "a".repeat(38),
    eventTime: NOW + 7 * 86_400,
    location: "Kano",
    onlineDetails: "",
    depositUgnot: 5_000_000,
    capacity: 10,
    reservedCount: 1,
    attendeesCount: 0,
    reservationCutoff: NOW + 5 * 86_400,
    checkInOpen: NOW + 7 * 86_400 - HOUR,
    endTime: NOW + 7 * 86_400 + 4 * HOUR,
    policy: 1,
    beneficiary: "",
    bondUgnot: 0,
    status: EventStatus.Open,
    outcome: EventOutcome.None,
    locked: true,
    ...overrides,
  };
}

describe("priorityCategory", () => {
  it("prefers open over check-in-live over ended", () => {
    const open = event({ id: 1 });
    const live = event({ id: 2, status: EventStatus.CheckInActive });
    const ended = event({ id: 3, status: EventStatus.Settled, endTime: NOW - HOUR });

    expect(priorityCategory([ended, live, open], NOW)).toBe("open");
    expect(priorityCategory([ended, live], NOW)).toBe("checkin");
    expect(priorityCategory([ended], NOW)).toBe("ended");
    expect(priorityCategory([], NOW)).toBeNull();
  });

  it("returns null when the loaded set is empty", () => {
    expect(priorityCategory([], NOW)).toBeNull();
  });

  it("keeps the documented order", () => {
    expect(PRIORITY_ORDER).toEqual(["open", "checkin", "ended"]);
  });
});

describe("eventsInCategory", () => {
  it("orders the category most recent first (highest ID = newest)", () => {
    const older = event({ id: 2, name: "Older" });
    const newer = event({ id: 9, name: "Newer" });
    expect(
      eventsInCategory([older, newer], "open", NOW).map((e) => e.id),
    ).toEqual([9, 2]);
  });

  it("never places an old ended event ahead of a newer open event", () => {
    const open = event({ id: 5, name: "Open" });
    const endedOld = event({
      id: 1,
      name: "Ended",
      status: EventStatus.Settled,
      endTime: NOW - HOUR,
    });
    const all = byStatusPriority([endedOld, open], NOW);
    expect(all[0].name).toBe("Open");
    expect(all[1].name).toBe("Ended");
  });

  it("full and cutoff-passed events stay in the open category (badged, not hidden)", () => {
    const full = event({ id: 1, capacity: 2, reservedCount: 2 });
    const closed = event({ id: 2, reservationCutoff: NOW - HOUR });
    const ids = eventsInCategory([full, closed], "open", NOW).map((e) => e.id);
    expect(ids).toContain(1);
    expect(ids).toContain(2);
    /* they are open but never "accepting" */
    expect(classifyEvent(full, NOW).availability).not.toBe("accepting");
    expect(classifyEvent(closed, NOW).availability).not.toBe("accepting");
  });

  it("ended includes both settled and awaiting-settlement events", () => {
    const settled = event({
      id: 1,
      status: EventStatus.Settled,
      outcome: EventOutcome.Completed,
      endTime: NOW - 2 * HOUR,
    });
    const awaiting = event({ id: 2, endTime: NOW - HOUR });
    expect(eventsInCategory([settled, awaiting], "ended", NOW)).toHaveLength(2);
  });
});

describe("byStatusPriority (personal lists)", () => {
  it("groups open first, then live, then ended - newest within each", () => {
    const openNew = event({ id: 11, name: "openNew" });
    const openOld = event({ id: 4, name: "openOld" });
    const live = event({ id: 7, name: "live", status: EventStatus.CheckInActive });
    const endedNew = event({
      id: 12,
      name: "endedNew",
      status: EventStatus.Cancelled,
      outcome: EventOutcome.Cancelled,
      endTime: NOW - HOUR,
    });
    const endedOld = event({
      id: 3,
      name: "endedOld",
      status: EventStatus.Settled,
      outcome: EventOutcome.Completed,
      endTime: NOW - 2 * HOUR,
    });

    expect(
      byStatusPriority([endedOld, openOld, endedNew, live, openNew], NOW).map(
        (e) => e.name,
      ),
    ).toEqual(["openNew", "openOld", "live", "endedNew", "endedOld"]);
  });
});

describe("EVENT_PAGE_SIZE", () => {
  it("is five, per the discovery specification", () => {
    expect(EVENT_PAGE_SIZE).toBe(5);
  });
});
