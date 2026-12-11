import { describe, expect, it } from "vitest";
import { classifyEvent, settlementText } from "./categorize";
import type { EventInfo } from "@/lib/types";
import { EventStatus, EventOutcome } from "@/lib/gno/constants";

/**
 * Discovery categorization: contract state + schedule timestamps decide
 * the three categories. The classification must never present an
 * ended-but-unsettled event as settled, and never present a
 * cutoff-passed event as accepting reservations.
 */

const NOW = 1_800_000_000; /* fixed clock: everything is relative to this */

function ev(overrides: Partial<EventInfo>): EventInfo {
  return {
    id: 1,
    name: "E",
    description: "",
    organizer: "g1organizeraaaaaaaaaaaaaaaaaaaaaaaaaaaaaaa",
    eventTime: NOW + 3_600,
    location: "Lisbon",
    onlineDetails: "",
    depositUgnot: 5_000_000,
    capacity: 10,
    reservedCount: 1,
    attendeesCount: 0,
    reservationCutoff: NOW + 1_800,
    checkInOpen: NOW + 3_000,
    endTime: NOW + 7_200,
    policy: 1,
    beneficiary: "",
    bondUgnot: 0,
    status: EventStatus.Open,
    outcome: EventOutcome.None,
    locked: true,
    ...overrides,
  };
}

describe("classifyEvent", () => {
  it("classifies an open event with future cutoff and free spots as accepting", () => {
    const cls = classifyEvent(ev({}), NOW);
    expect(cls).toEqual({
      category: "open",
      availability: "accepting",
      settlement: "none",
    });
  });

  it("classifies a full open event as full (still open phase, not reservable)", () => {
    const cls = classifyEvent(ev({ reservedCount: 10 }), NOW);
    expect(cls.category).toBe("open");
    expect(cls.availability).toBe("full");
  });

  it("classifies a cutoff-passed open event as closed - never accepting", () => {
    const cls = classifyEvent(
      ev({ reservationCutoff: NOW - 1 }),
      NOW,
    );
    expect(cls.category).toBe("open");
    expect(cls.availability).toBe("closed");
  });

  it("classifies CheckInActive as the check-in-live category", () => {
    const cls = classifyEvent(
      ev({ status: EventStatus.CheckInActive }),
      NOW,
    );
    expect(cls.category).toBe("checkin");
  });

  it("classifies a settled event as ended with settlement settled", () => {
    const cls = classifyEvent(
      ev({ status: EventStatus.Settled, outcome: EventOutcome.Completed, attendeesCount: 3 }),
      NOW,
    );
    expect(cls).toEqual({
      category: "ended",
      availability: "closed",
      settlement: "settled",
    });
  });

  it("classifies a cancelled event as ended with settlement cancelled", () => {
    const cls = classifyEvent(
      ev({ status: EventStatus.Cancelled, outcome: EventOutcome.Cancelled }),
      NOW,
    );
    expect(cls.category).toBe("ended");
    expect(cls.settlement).toBe("cancelled");
  });

  it("classifies a past-end event with no terminal status as ended + awaiting settlement", () => {
    /* THE key distinction: ended on the clock, not settled on-chain. */
    const cls = classifyEvent(
      ev({ endTime: NOW - 1, status: EventStatus.Open }),
      NOW,
    );
    expect(cls).toEqual({
      category: "ended",
      availability: "closed",
      settlement: "awaiting",
    });
  });

  it("classifies a past-end CheckInActive event as ended + awaiting (not live, not settled)", () => {
    const cls = classifyEvent(
      ev({ status: EventStatus.CheckInActive, endTime: NOW - 1 }),
      NOW,
    );
    expect(cls.category).toBe("ended");
    expect(cls.settlement).toBe("awaiting");
  });

  it("uses the caller clock only, so no timezone enters the comparison", () => {
    /* endTime exactly at now counts as ended (>= semantics). */
    expect(classifyEvent(ev({ endTime: NOW }), NOW).category).toBe("ended");
    expect(classifyEvent(ev({ endTime: NOW + 1 }), NOW).category).toBe("open");
  });
});

describe("settlementText", () => {
  it("never claims settlement for an awaiting event", () => {
    const text = settlementText(
      ev({ status: EventStatus.Open, endTime: NOW - 10 }),
      NOW,
    );
    expect(text).toContain("awaiting settlement");
    expect(text).not.toMatch(/settled(?!.*awaiting)/i);
  });

  it("describes a settled event with attendees", () => {
    const text = settlementText(
      ev({
        status: EventStatus.Settled,
        outcome: EventOutcome.Completed,
        attendeesCount: 3,
        endTime: NOW - 10,
      }),
      NOW,
    );
    expect(text).toContain("Settled");
    expect(text).toContain("3 checked in");
  });

  it("describes an organizer-failure settlement honestly", () => {
    const text = settlementText(
      ev({
        status: EventStatus.Settled,
        outcome: EventOutcome.OrganizerFailed,
        endTime: NOW - 10,
      }),
      NOW,
    );
    expect(text).toContain("organizer failed");
  });

  it("describes a cancelled event with the refund outcome", () => {
    const text = settlementText(
      ev({ status: EventStatus.Cancelled, endTime: NOW - 10 }),
      NOW,
    );
    expect(text).toContain("Cancelled");
    expect(text).toContain("refunded");
  });
});
