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

describe("event lifecycle transitions (issue: blank at scheduled time)", () => {
  /* The transition matrix the UI walks through as the clock and the
     contract move. The frontend never invents a transition: only the
     contract's Status byte flips an event into check-in or terminal
     states; time alone only ends it. */

  it("event start time alone does NOT open check-in - only the contract's CheckInActive does", () => {
    /* eventTime has arrived, checkInOpen has arrived, but the organizer
       has not called ActivateCheckIn: the contract still says Open, so
       the event stays an open event (closed availability once the
       cutoff passed), never a fake check-in state. */
    const started = ev({
      eventTime: NOW - 600,
      checkInOpen: NOW - 60,
      reservationCutoff: NOW - 300,
      status: EventStatus.Open,
    });
    const cls = classifyEvent(started, NOW);
    expect(cls.category).toBe("open");
    expect(cls.availability).toBe("closed");
    expect(cls.settlement).toBe("none");
  });

  it("a checkInOpen in the future never blocks an already-active check-in window (contract state wins)", () => {
    /* The organizer activated the QR early: the contract byte is the
       authority, not the local clock reading of checkInOpen. */
    const cls = classifyEvent(
      ev({ status: EventStatus.CheckInActive, checkInOpen: NOW + 5_000 }),
      NOW,
    );
    expect(cls.category).toBe("checkin");
  });

  it("walks the full lifecycle: open -> check-in live -> ended (awaiting) -> settled", () => {
    const base = ev({});

    /* 1. upcoming/open before any timestamp */
    expect(classifyEvent(base, NOW).category).toBe("open");

    /* 2. organizer activated check-in on-chain */
    expect(
      classifyEvent({ ...base, status: EventStatus.CheckInActive }, NOW).category,
    ).toBe("checkin");

    /* 3. the end time passes without settlement: ended, AWAITING */
    const ended = { ...base, status: EventStatus.CheckInActive, endTime: NOW - 1 };
    const endedCls = classifyEvent(ended, NOW);
    expect(endedCls.category).toBe("ended");
    expect(endedCls.settlement).toBe("awaiting");

    /* 4. the permissionless Settle lands: settled, with the outcome */
    const settled = {
      ...ended,
      status: EventStatus.Settled,
      outcome: EventOutcome.Completed,
    };
    expect(classifyEvent(settled, NOW)).toEqual({
      category: "ended",
      availability: "closed",
      settlement: "settled",
    });
  });

  it("treats timestamps as SECONDS - a seconds value is never misread as milliseconds", () => {
    /* A ms-magnitude endTime (NOW*1000) would be ~57,000 years in the
       future when correctly read as seconds - the event must NOT appear
       ended. This pins the seconds convention end-to-end. */
    const msConfused = ev({ endTime: (NOW + 7_200) * 1_000 });
    expect(classifyEvent(msConfused, NOW).category).toBe("open");

    /* And a seconds endTime already passed ends the event immediately. */
    expect(classifyEvent(ev({ endTime: NOW - 1 }), NOW).category).toBe("ended");
  });

  it("boundary: exactly at checkInOpen / exactly at endTime", () => {
    /* endTime boundary uses >= (the moment endTime arrives, ended). */
    expect(classifyEvent(ev({ endTime: NOW }), NOW).category).toBe("ended");
    expect(
      classifyEvent(ev({ endTime: NOW + 1 }), NOW).category,
    ).toBe("open");

    /* cutoff boundary: at exactly the cutoff the contract stops taking
       reservations (>= semantics, availability closed). */
    expect(classifyEvent(ev({ reservationCutoff: NOW }), NOW).availability).toBe(
      "closed",
    );
    expect(
      classifyEvent(ev({ reservationCutoff: NOW + 1 }), NOW).availability,
    ).toBe("accepting");
  });
});
