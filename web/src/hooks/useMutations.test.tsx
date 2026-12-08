import { act, render } from "@testing-library/react";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { useCreateEvent, useReserve, useCheckIn } from "@/hooks/useMutations";
import { Policy, ReservationState } from "@/lib/gno/constants";
import type { EventInfo } from "@/lib/types";

/**
 * Live-mode mutation semantics: wallet approval is not success. The
 * mutations resolve only when the transaction is committed AND the
 * post-transaction state is verified (new event discovered / reservation
 * active / checked-in), with bounded polling for RPC nodes that lag the
 * commit. Failed execution and confirmation timeouts surface as errors
 * so the UI can never show success for a failed transaction.
 */

const ORG = "g1organizeraaaaaaaaaaaaaaaaaaaaaaaaaaaaaaa";

/* wallet context under test */
const appState = {
  wallet: { status: "connected" as const, address: ORG },
};
vi.mock("@/lib/wallet/WalletProvider", () => ({
  useApp: () => appState,
}));

/* Adena: submission surface mocked, error classes real */
vi.mock("@/lib/wallet/adena", async (importOriginal) => {
  const actual = await importOriginal<typeof import("@/lib/wallet/adena")>();
  return {
    ...actual,
    adenaCallRealm: vi.fn(),
    confirmTransaction: vi.fn(),
  };
});

/* Realm read layer mocked at its three views */
const fetchOrganizerEventIdsLive = vi.fn();
const fetchEventLive = vi.fn();
const fetchReservationLive = vi.fn();
vi.mock("@/lib/gno/views", () => ({
  fetchOrganizerEventIdsLive: (...a: unknown[]) => fetchOrganizerEventIdsLive(...a),
  fetchEventLive: (...a: unknown[]) => fetchEventLive(...a),
  fetchReservationLive: (...a: unknown[]) => fetchReservationLive(...a),
}));

import { adenaCallRealm, confirmTransaction } from "@/lib/wallet/adena";

const mockCallRealm = vi.mocked(adenaCallRealm);
const mockConfirm = vi.mocked(confirmTransaction);

const HASH = "esMAwCAP7y4bKdgYgjyMFAF5URAsp1USOc/MXYKPMm4=";

const createInput = {
  name: "Gno Builders Meetup",
  description: "",
  eventTime: 1_900_000_000,
  location: "Lisbon",
  onlineDetails: "",
  depositUgnot: 5_000_000,
  capacity: 20,
  reservationCutoff: 1_899_900_000,
  checkInOpen: 1_899_999_000,
  endTime: 1_900_005_000,
  policy: Policy.Attendees,
  beneficiary: "",
  bondUgnot: 0,
} as const;

function eventView(id: number): EventInfo {
  return {
    id,
    name: createInput.name,
    description: "",
    organizer: ORG,
    eventTime: createInput.eventTime,
    location: createInput.location,
    onlineDetails: "",
    depositUgnot: createInput.depositUgnot,
    capacity: createInput.capacity,
    reservedCount: 0,
    attendeesCount: 0,
    reservationCutoff: createInput.reservationCutoff,
    checkInOpen: createInput.checkInOpen,
    endTime: createInput.endTime,
    policy: Policy.Attendees,
    beneficiary: "",
    bondUgnot: 0,
    status: 1,
    outcome: 0,
    locked: false,
  };
}

let hooks: {
  create: ReturnType<typeof useCreateEvent>;
  reserve: ReturnType<typeof useReserve>;
  checkIn: ReturnType<typeof useCheckIn>;
};

function Probe() {
  hooks = {
    create: useCreateEvent(),
    reserve: useReserve(),
    checkIn: useCheckIn(),
  };
  return null;
}

beforeEach(() => {
  vi.useFakeTimers();
  vi.clearAllMocks();
  mockCallRealm.mockResolvedValue(HASH);
  mockConfirm.mockResolvedValue({ status: "committed", height: 1_700_000 });
  render(
    <QueryClientProvider client={new QueryClient()}>
      <Probe />
    </QueryClientProvider>,
  );
});

afterEach(() => {
  vi.useRealTimers();
});

describe("useCreateEvent (live)", () => {
  it("commits, discovers the new event ID and resolves with it", async () => {
    fetchOrganizerEventIdsLive
      .mockResolvedValueOnce([1, 2]) /* pre-submit snapshot */
      .mockResolvedValueOnce([1, 2, 7]) /* after the tx: the new event */
      .mockResolvedValue([1, 2, 7]);
    fetchEventLive.mockResolvedValue(eventView(7));

    const promise = hooks.create.mutateAsync(createInput);
    await vi.advanceTimersByTimeAsync(0);
    await expect(promise).resolves.toBe(7);

    /* the submit used the correct realm call shape */
    expect(mockCallRealm).toHaveBeenCalledWith(
      expect.objectContaining({ func: "CreateEvent" }),
    );
    expect(fetchEventLive).toHaveBeenCalledWith(7);
  });

  it("tolerates delayed RPC state visibility with bounded polling", async () => {
    fetchOrganizerEventIdsLive
      .mockResolvedValueOnce([1]) /* snapshot */
      .mockResolvedValueOnce([1]) /* first poll: not indexed yet */
      .mockResolvedValueOnce([1]) /* second poll: still not there */
      .mockResolvedValue([1, 9]);
    fetchEventLive.mockResolvedValue(eventView(9));

    const promise = hooks.create.mutateAsync(createInput);
    /* advance through two 2s retry intervals */
    await vi.advanceTimersByTimeAsync(4_000);
    await expect(promise).resolves.toBe(9);
  });

  it("rejects with an honest error when discovery exceeds its budget", async () => {
    fetchOrganizerEventIdsLive.mockResolvedValue([1, 2]);

    const promise = hooks.create.mutateAsync(createInput);
    const expectation = expect(promise).rejects.toThrow(/created on-chain/i);
    /* 12 tries with 2s between them exhausts after 22s of waits */
    await vi.advanceTimersByTimeAsync(60_000);
    await expectation;
  });

  it("rejects when the wallet approval is rejected, without any chain reads", async () => {
    const { AdenaError } = await import("@/lib/wallet/adena");
    mockCallRealm.mockRejectedValue(
      new AdenaError({
        code: 4000,
        status: "error",
        type: "REQUEST_REJECTED",
        message: "rejected",
      }),
    );

    const promise = hooks.create.mutateAsync(createInput);
    const expectation = expect(promise).rejects.toThrow(/rejected in your wallet/i);
    await vi.advanceTimersByTimeAsync(0);
    await expectation;
    /* only the pre-submit snapshot read happened - no confirmation,
       no event discovery, nothing after the rejection */
    expect(fetchOrganizerEventIdsLive).toHaveBeenCalledTimes(1);
    expect(mockConfirm).not.toHaveBeenCalled();
    expect(fetchEventLive).not.toHaveBeenCalled();
  });

  it("rejects when the transaction commits but execution failed", async () => {
    mockConfirm.mockResolvedValue({
      status: "failed",
      message: "turnup: the reservation cutoff must be in the future",
    });

    const promise = hooks.create.mutateAsync(createInput);
    const expectation = expect(promise).rejects.toThrow(
      "turnup: the reservation cutoff must be in the future",
    );
    await vi.advanceTimersByTimeAsync(0);
    await expectation;
  });
});

describe("useReserve (live)", () => {
  it("commits, verifies the reservation is Active on-chain, then refreshes", async () => {
    fetchReservationLive.mockResolvedValue({
      eventId: 5,
      state: ReservationState.Active,
      depositUgnot: 5_000_000,
      holder: ORG,
      createdAt: 1,
    });

    await act(async () => {
      const promise = hooks.reserve.mutateAsync({ eventId: 5, depositUgnot: 5_000_000 });
      await vi.advanceTimersByTimeAsync(0);
      await promise;
    });

    expect(mockCallRealm).toHaveBeenCalledWith(
      expect.objectContaining({
        func: "Reserve",
        send: "5000000ugnot",
      }),
    );
    expect(fetchReservationLive).toHaveBeenCalledWith(5, ORG);
  });

  it("still resolves (tx committed) when the state read lags the commit", async () => {
    /* every read misses the budget - the commit is the proof of success */
    fetchReservationLive.mockResolvedValue(null);

    await act(async () => {
      const promise = hooks.reserve.mutateAsync({ eventId: 5, depositUgnot: 5_000_000 });
      await vi.advanceTimersByTimeAsync(60_000);
      await promise;
    });

    expect(fetchReservationLive.mock.calls.length).toBeLessThanOrEqual(9);
  });

  it("rejects when execution failed (e.g. full event) and surfaces the realm message", async () => {
    mockConfirm.mockResolvedValue({
      status: "failed",
      message: "turnup: the event is full",
    });

    const promise = hooks.reserve.mutateAsync({ eventId: 5, depositUgnot: 5_000_000 });
    const expectation = expect(promise).rejects.toThrow("turnup: the event is full");
    await vi.advanceTimersByTimeAsync(0);
    await expectation;
  });
});

describe("useCheckIn (live)", () => {
  it("commits, verifies the checked-in state, then refreshes", async () => {
    fetchReservationLive
      .mockResolvedValueOnce(null) /* state not visible yet */
      .mockResolvedValueOnce({
        eventId: 5,
        state: ReservationState.CheckedIn,
        depositUgnot: 0,
        holder: ORG,
        createdAt: 1,
        checkedInAt: 2,
      });

    await act(async () => {
      const promise = hooks.checkIn.mutateAsync({ eventId: 5, secret: "s3cret" });
      await vi.advanceTimersByTimeAsync(2_000);
      await promise;
    });

    expect(mockCallRealm).toHaveBeenCalledWith(
      expect.objectContaining({ func: "CheckIn", args: ["5", "s3cret"] }),
    );
    expect(fetchReservationLive).toHaveBeenCalledWith(5, ORG);
  });

  it("rejects when the realm rejects the check-in (duplicate/invalid secret)", async () => {
    mockConfirm.mockResolvedValue({
      status: "failed",
      message: "turnup: invalid check-in authorization",
    });

    const promise = hooks.checkIn.mutateAsync({ eventId: 5, secret: "wrong" });
    const expectation = expect(promise).rejects.toThrow(
      "turnup: invalid check-in authorization",
    );
    await vi.advanceTimersByTimeAsync(0);
    await expectation;
  });
});
