import { act, render } from "@testing-library/react";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import {
  useCreateEvent,
  useReserve,
  useCheckIn,
  describeTxError,
} from "@/hooks/useMutations";
import { Policy } from "@/lib/gno/constants";
import type { EventInfo } from "@/lib/types";

/**
 * Live-mode mutation semantics: wallet approval is not success. The
 * mutations resolve when the transaction is COMMITTED (the wallet's
 * commit evidence first, the bounded RPC hash-confirmation as fallback)
 * and the post-transaction state read is a short bounded smoothing pass.
 * Failed execution and confirmation timeouts surface as errors so the
 * UI can never show success for a failed transaction.
 */

const ORG = "g1organizeraaaaaaaaaaaaaaaaaaaaaaaaaaaaaaa";

/* wallet context under test */
const appState = {
  wallet: { status: "connected" as const, address: ORG },
  refresh: vi.fn(),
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

/** The hex form of the tx hash Adena reports (it returns base64/hex). */
const HASH = "7ac3017c0200ff2e2e7c0706880f8ff34ea3cc3f1b9f4383d0367e7a6f2f0e6b";

/** A wallet response that waited for the commit (Adena's real shape). */
const COMMIT_EVIDENCE = {
  hash: HASH,
  height: 1_700_123,
  checkTx: {},
  deliverTx: { ResponseBase: { Error: null, Log: "msg:0,success:true" } },
  broadcast: "commit" as const,
};

/** A wallet response that only relayed the transaction (hash only). */
const SYNC_BROADCAST = { hash: HASH, height: 0, broadcast: "sync" as const };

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
  /* Default: the wallet only relayed the tx (hash-only), so the flows
     exercise the bounded RPC confirmation fallback. */
  mockCallRealm.mockResolvedValue(SYNC_BROADCAST);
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

  it("confirms from the wallet's commit evidence without any RPC round-trip", async () => {
    /* Adena waited for the block: hash + height + deliverTx. No RPC
       confirmation is needed (degraded-RPC reliability). */
    mockCallRealm.mockResolvedValue(COMMIT_EVIDENCE);
    fetchOrganizerEventIdsLive.mockResolvedValue([1, 2]);
    fetchEventLive.mockResolvedValue(eventView(7));
    fetchOrganizerEventIdsLive
      .mockResolvedValueOnce([1, 2])
      .mockResolvedValueOnce([1, 2, 7]);

    const promise = hooks.create.mutateAsync(createInput);
    await vi.advanceTimersByTimeAsync(0);
    await expect(promise).resolves.toBe(7);
    expect(mockConfirm).not.toHaveBeenCalled();
  });

  it("ends in an honest UNKNOWN outcome when the wallet never reports back", async () => {
    /* The 90s wallet bound lives inside adenaCallRealm (raced there and
       tested in adena.test.ts); here it surfaces as AdenaSilentError. */
    const { AdenaSilentError } = await import("@/lib/wallet/adena");
    mockCallRealm.mockRejectedValue(new AdenaSilentError());

    const promise = hooks.create.mutateAsync(createInput);
    const expectation = expect(promise).rejects.toThrow(/did not report back/i);
    await vi.advanceTimersByTimeAsync(0);
    await expectation;
    /* Nothing was resubmitted and no success was claimed. */
    expect(mockCallRealm).toHaveBeenCalledTimes(1);
    expect(fetchEventLive).not.toHaveBeenCalled();
  });

  it("surfaces a committed-but-failed deliverTx from the wallet evidence", async () => {
    mockCallRealm.mockResolvedValue({
      ...COMMIT_EVIDENCE,
      deliverTx: {
        ResponseBase: {
          Error: { "@type": "/abci.StringError", value: "turnup: the event is full" },
          Log: "",
        },
      },
    });

    const promise = hooks.create.mutateAsync(createInput);
    const expectation = expect(promise).rejects.toThrow("turnup: the event is full");
    await vi.advanceTimersByTimeAsync(0);
    await expectation;
  });
});

describe("useReserve (live)", () => {
  it("commits and resolves immediately with the correct realm call shape", async () => {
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
  });

  it("resolves immediately on commit evidence even while chain reads fail (the display catches up later)", async () => {
    /* A degraded RPC must never delay or fail a committed transaction:
     the success is decided by the wallet's commit evidence alone. */
    mockCallRealm.mockResolvedValue(COMMIT_EVIDENCE);
    fetchReservationLive.mockRejectedValue(new Error("timeout"));

    await act(async () => {
      const promise = hooks.reserve.mutateAsync({ eventId: 5, depositUgnot: 5_000_000 });
      await vi.advanceTimersByTimeAsync(0);
      await promise;
    });

    /* no state-read pass in the critical path, and no RPC confirmation */
    expect(fetchReservationLive).not.toHaveBeenCalled();
    expect(mockConfirm).not.toHaveBeenCalled();
    expect(appState.refresh).toHaveBeenCalled();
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
  it("commits and resolves immediately once the wallet reports the commit", async () => {
    await act(async () => {
      const promise = hooks.checkIn.mutateAsync({ eventId: 5, secret: "s3cret" });
      await vi.advanceTimersByTimeAsync(0);
      await promise;
    });

    expect(mockCallRealm).toHaveBeenCalledWith(
      expect.objectContaining({ func: "CheckIn", args: ["5", "s3cret"] }),
    );
    /* the deposit refund happened in the committed transaction itself;
       the display refresh is a separate, non-blocking step */
    expect(fetchReservationLive).not.toHaveBeenCalled();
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

describe("describeTxError (shared outcome copy)", () => {
  it("never phrases a pending transaction as a failure", () => {
    const { TxPendingError } = { TxPendingError: class extends Error {
      constructor(m?: string) { super(m); this.name = "TxPendingError"; }
    } };
    const outcome = describeTxError(new TxPendingError());
    expect(outcome.tone).not.toBe("error");
    expect(outcome.title).toMatch(/confirming/i);
  });

  it("never phrases a silent wallet as a failure", async () => {
    const { AdenaSilentError } = await import("@/lib/wallet/adena");
    const outcome = describeTxError(new AdenaSilentError());
    expect(outcome.tone).toBe("warning");
    expect(outcome.description).toMatch(/do not repeat/i);
  });

  it("surfaces an on-chain execution failure as an error with the realm message", async () => {
    const { TxExecutionError } = await import("@/lib/wallet/adena");
    const outcome = describeTxError(new TxExecutionError("turnup: the event is full"));
    expect(outcome.tone).toBe("error");
    expect(outcome.description).toBe("turnup: the event is full");
  });

  it("maps a wallet network timeout to a warning, not a failure", () => {
    const outcome = describeTxError(new Error("The wallet network timed out"));
    expect(outcome.tone).toBe("warning");
    expect(outcome.description).toMatch(/check the event page/i);
  });

  it("falls back to a generic error for unknown failures", () => {
    const outcome = describeTxError(new Error("boom"));
    expect(outcome.tone).toBe("error");
    expect(outcome.description).toBe("boom");
  });
});
