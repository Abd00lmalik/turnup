import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import {
  getDemoEvents,
  getDemoEvent,
  getDemoReservations,
  getDemoBalance,
  getDemoEventQR,
  demoActivateCheckIn,
  demoCancelEvent,
  demoCheckIn,
  demoCreateEvent,
  demoOfferTransfer,
  demoReserve,
  demoRevokeTransferOffer,
  demoRotateSecret,
  demoSettle,
  looksLikeAddress,
} from "@/lib/demo/store";
import { EventStatus, Policy, ReservationState } from "@/lib/gno/constants";

/**
 * The demo store must mirror the realm's guard rules and status machine
 * (r/turnup/events.gno, reservations.gno, checkin.gno, settlement.gno).
 * These tests pin that behavior. Time-dependent paths use fake timers —
 * real users wait for the chain's clock instead.
 */

const FRIEND = "g1friend" + "0".repeat(32); // valid shape, distinct wallet
const ME_LEN = "g1turnupdemowallet" + "0".repeat(22);

let t0: number;

function makeEvent(overrides: Record<string, unknown> = {}) {
  const t = Math.floor(Date.now() / 1000);
  return demoCreateEvent({
    name: "Test Event",
    description: "",
    eventTime: t + 86_400,
    location: "Somewhere",
    onlineDetails: "",
    depositUgnot: 1_000_000,
    capacity: 2,
    reservationCutoff: t + 3_600,
    checkInOpen: t + 86_000,
    endTime: t + 90_000,
    policy: Policy.Attendees,
    beneficiary: "",
    bondUgnot: 0,
    ...overrides,
  });
}

/** Event whose schedule allows reserve-then-wait-then-checkin flows. */
function makeLiveWindowEvent(overrides: Record<string, unknown> = {}) {
  const t = Math.floor(Date.now() / 1000);
  return makeEvent({
    eventTime: t + 7_100,
    reservationCutoff: t + 60,
    checkInOpen: t + 61,
    endTime: t + 7_200,
    ...overrides,
  });
}

function advanceTo(unixSec: number) {
  vi.setSystemTime(unixSec * 1_000);
}

describe("looksLikeAddress (realm validAddress shape)", () => {
  it("accepts g1 + 38 lowercase alphanumerics", () => {
    expect(looksLikeAddress(ME_LEN)).toBe(true);
    expect(looksLikeAddress(FRIEND)).toBe(true);
  });
  it("rejects wrong length, prefix and characters", () => {
    expect(looksLikeAddress("g1short")).toBe(false);
    expect(looksLikeAddress("x1" + "a".repeat(38))).toBe(false);
    expect(looksLikeAddress("g1TURNUP" + "0".repeat(31))).toBe(false);
  });
});

describe("demoCreateEvent mirrors CreateEvent guards", () => {
  it("creates an open event", () => {
    const id = makeEvent();
    const ev = getDemoEvent(id)!;
    expect(ev.status).toBe(EventStatus.Open);
    expect(ev.locked).toBe(false);
    expect(ev.reservedCount).toBe(0);
  });

  it("rejects a cutoff in the past", () => {
    const t = Math.floor(Date.now() / 1000);
    expect(() => makeEvent({ reservationCutoff: t - 10 })).toThrow(
      /cutoff must be in the future/,
    );
  });

  it("rejects a cutoff after the check-in opening", () => {
    const t = Math.floor(Date.now() / 1000);
    expect(() =>
      makeEvent({
        eventTime: t + 3_000,
        reservationCutoff: t + 7_200,
        checkInOpen: t + 3_600,
        endTime: t + 9_000,
      }),
    ).toThrow(/must not be after the check-in opening/);
  });

  it("rejects an end before the check-in opening", () => {
    const t = Math.floor(Date.now() / 1000);
    expect(() =>
      makeEvent({
        eventTime: t + 40_000,
        checkInOpen: t + 86_000,
        endTime: t + 80_000,
      }),
    ).toThrow(/must open before it closes/);
  });

  it("rejects an event time after the end time", () => {
    const t = Math.floor(Date.now() / 1000);
    expect(() =>
      makeEvent({ eventTime: t + 95_000, endTime: t + 90_000 }),
    ).toThrow(/event time must be positive and not after the end time/);
  });

  it("rejects a beneficiary policy without a valid beneficiary", () => {
    expect(() => makeEvent({ policy: Policy.Beneficiary, beneficiary: "nope" })).toThrow(
      /beneficiary policy requires a valid/,
    );
  });

  it("rejects a beneficiary on non-beneficiary policies", () => {
    expect(() =>
      makeEvent({ policy: Policy.Attendees, beneficiary: ME_LEN }),
    ).toThrow(/may only be set for the beneficiary policy/);
  });
});

describe("demoReserve mirrors Reserve guards", () => {
  it("locks financial parameters with the first reservation", () => {
    const id = makeEvent();
    demoReserve(id);
    const ev = getDemoEvent(id)!;
    expect(ev.reservedCount).toBe(1);
    expect(ev.locked).toBe(true);
  });

  it("rejects a second reservation per wallet per event", () => {
    const id = makeEvent();
    demoReserve(id);
    expect(() => demoReserve(id)).toThrow(/one reservation per wallet/);
  });

  it("rejects reserving a full event", () => {
    const id = makeEvent({ capacity: 1 });
    demoReserve(id);
    expect(() => demoReserve(id)).toThrow(/event is full/);
  });

  it("rejects reserving without balance", () => {
    const id = makeEvent({ depositUgnot: 10_000_000_000 });
    expect(() => demoReserve(id)).toThrow(/insufficient balance/);
  });
});

describe("transfers mirror OfferTransfer / Revoke rules", () => {
  it("offers and revokes", () => {
    const id = makeEvent();
    demoReserve(id);
    demoOfferTransfer(id, FRIEND);
    expect(getDemoReservations().find((r) => r.eventId === id)?.offeredTo).toBe(FRIEND);
    demoRevokeTransferOffer(id);
    expect(
      getDemoReservations().find((r) => r.eventId === id)?.offeredTo,
    ).toBeUndefined();
  });

  it("rejects offering to yourself", () => {
    const id = makeEvent();
    demoReserve(id);
    const me = getDemoReservations().find((r) => r.eventId === id)!.holder;
    expect(() => demoOfferTransfer(id, me)).toThrow(/yourself/);
  });

  it("rejects an invalid address", () => {
    const id = makeEvent();
    demoReserve(id);
    expect(() => demoOfferTransfer(id, "g1bad")).toThrow(/invalid wallet address/);
  });
});

describe("check-in mirrors CheckIn rules (fake clock)", () => {
  beforeEach(() => {
    vi.useFakeTimers();
    t0 = Math.floor(Date.now() / 1000);
  });
  afterEach(() => vi.useRealTimers());

  it("rejects check-in before activation", () => {
    const id = makeLiveWindowEvent();
    demoReserve(id);
    const secret = getDemoEventQR(id).split("/").pop()!;
    expect(() => demoCheckIn(id, secret)).toThrow(/check-in is not active/);
  });

  it("rejects activation before the window opens", () => {
    const id = makeLiveWindowEvent();
    expect(() => demoActivateCheckIn(id)).toThrow(/opening time has not been reached/);
  });

  it("refunds at check-in (CheckedIn state)", () => {
    const id = makeLiveWindowEvent();
    demoReserve(id);
    const before = getDemoBalance();
    advanceTo(t0 + 61); /* window open */
    demoActivateCheckIn(id);
    expect(getDemoEvent(id)!.status).toBe(EventStatus.CheckInActive);

    const secret = getDemoEventQR(id).split("/").pop()!;
    demoCheckIn(id, secret);
    const res = getDemoReservations().find((r) => r.eventId === id)!;
    expect(res.state).toBe(ReservationState.CheckedIn);
    expect(res.checkedInAt).toBeGreaterThan(0);
    expect(getDemoBalance()).toBe(before + 1_000_000);
  });

  it("rejects a wrong secret", () => {
    const id = makeLiveWindowEvent();
    demoReserve(id);
    advanceTo(t0 + 61);
    demoActivateCheckIn(id);
    expect(() => demoCheckIn(id, "wrong-secret")).toThrow(
      /invalid check-in authorization/,
    );
  });

  it("rotates the secret only while check-in is active", () => {
    const id = makeLiveWindowEvent();
    expect(() => demoRotateSecret(id, "new-secret-1")).toThrow(
      /only be rotated while check-in is active/,
    );
    advanceTo(t0 + 61);
    demoActivateCheckIn(id);
    expect(() => demoRotateSecret(id, "short")).toThrow(/at least 8 characters/);
    demoRotateSecret(id, "new-secret-1");
    expect(getDemoEventQR(id)).toContain("new-secret-1");
  });
});

describe("settlement mirrors Settle outcomes (fake clock)", () => {
  beforeEach(() => {
    vi.useFakeTimers();
    t0 = Math.floor(Date.now() / 1000);
  });
  afterEach(() => vi.useRealTimers());

  it("refunds everyone when check-in was never activated (organizer failure)", () => {
    const id = makeLiveWindowEvent();
    demoReserve(id);
    const before = getDemoBalance();
    advanceTo(t0 + 7_201); /* event ended */
    demoSettle(id);
    const res = getDemoReservations().find((r) => r.eventId === id)!;
    expect(res.state).toBe(ReservationState.Refunded);
    expect(getDemoBalance()).toBe(before + 1_000_000);
    expect(getDemoEvent(id)!.status).toBe(EventStatus.Settled);
  });

  it("forfeits no-shows when check-in was activated and others attended", () => {
    const id = makeLiveWindowEvent();
    demoReserve(id);
    advanceTo(t0 + 61);
    demoActivateCheckIn(id);
    /* Other guests check in (simulate their attendance count). */
    const ev = getDemoEvents().find((e) => e.id === id)!;
    (ev as { attendeesCount: number }).attendeesCount = 3;
    const before = getDemoBalance();
    advanceTo(t0 + 7_201);
    demoSettle(id);
    const res = getDemoReservations().find((r) => r.eventId === id)!;
    expect(res.state).toBe(ReservationState.Forfeited);
    expect(getDemoBalance()).toBe(before);
  });

  it("rejects settling an event that has not ended", () => {
    const id = makeEvent();
    expect(() => demoSettle(id)).toThrow(/has not ended/);
  });
});

describe("cancellation mirrors CancelEvent", () => {
  it("refunds outstanding reservations and marks the event cancelled", () => {
    const id = makeEvent();
    demoReserve(id);
    const before = getDemoBalance();
    demoCancelEvent(id);
    const res = getDemoReservations().find((r) => r.eventId === id)!;
    expect(res.state).toBe(ReservationState.Refunded);
    expect(getDemoBalance()).toBe(before + 1_000_000);
    expect(getDemoEvent(id)!.status).toBe(EventStatus.Cancelled);
  });

  it("cannot cancel twice", () => {
    const id = makeEvent();
    demoCancelEvent(id);
    expect(() => demoCancelEvent(id)).toThrow(/cannot be cancelled/);
  });
});
