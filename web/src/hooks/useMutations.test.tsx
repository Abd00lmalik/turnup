import { act, render } from "@testing-library/react";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import {
  useCreateEvent,
  useDiscoverCreatedEvent,
  useReserve,
  useCheckIn,
  useActivateCheckIn,
  describeTxError,
  RECOVERY_GRACE_MS,
} from "@/hooks/useMutations";
import { Policy } from "@/lib/gno/constants";
import type { EventInfo, MyReservationInfo } from "@/lib/types";
import { AdenaSilentError } from "@/lib/wallet/adena";

/**
 * Live-mode mutation semantics: wallet approval is not success. The
 * mutations resolve when the transaction is COMMITTED (the wallet's
 * commit evidence first, the bounded RPC hash-confirmation as fallback);
 * only after a committed CreateEvent does the bounded discovery pass run,
 * and its failure NEVER turns the committed creation into an error - it
 * resolves created-unlisted with the confirmed tx hash instead.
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
  discover: ReturnType<typeof useDiscoverCreatedEvent>;
  reserve: ReturnType<typeof useReserve>;
  checkIn: ReturnType<typeof useCheckIn>;
  activate: ReturnType<typeof useActivateCheckIn>;
};

function Probe() {
  hooks = {
    create: useCreateEvent(),
    discover: useDiscoverCreatedEvent(),
    reserve: useReserve(),
    checkIn: useCheckIn(),
    activate: useActivateCheckIn(),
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
  it("commits, discovers the new event ID and resolves ready with it", async () => {
    fetchOrganizerEventIdsLive
      .mockResolvedValueOnce([1, 2]) /* pre-submit snapshot */
      .mockResolvedValueOnce([1, 2, 7]) /* after the tx: the new event */
      .mockResolvedValue([1, 2, 7]);
    fetchEventLive.mockResolvedValue(eventView(7));

    const promise = hooks.create.mutateAsync(createInput);
    await vi.advanceTimersByTimeAsync(0);
    await expect(promise).resolves.toEqual({
      kind: "ready",
      eventId: 7,
      txHash: HASH,
    });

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
    await expect(promise).resolves.toEqual({
      kind: "ready",
      eventId: 9,
      txHash: HASH,
    });
  });

  it("keeps the committed transaction when discovery exceeds its budget (created-unlisted, never an error, never resubmitted)", async () => {
    /* The owner-reported freeze: the tx confirmed, but a degraded RPC
       could not list the event. The mutation must still RESOLVE (with the
       confirmed tx hash) so the success screen - not an endless
       "Creating on-chain..." - takes over. */
    fetchOrganizerEventIdsLive.mockResolvedValue([1, 2]);

    const promise = hooks.create.mutateAsync(createInput);
    const expectation = expect(promise).resolves.toEqual({
      kind: "created-unlisted",
      txHash: HASH,
    });
    /* the 15s discovery budget exhausts after ~7 failing reads */
    await vi.advanceTimersByTimeAsync(30_000);
    await expectation;
    /* exactly one CreateEvent transaction was ever signed */
    expect(mockCallRealm).toHaveBeenCalledTimes(1);
  });

  it("treats a failed pre-submit snapshot as UNKNOWN, not empty - and only accepts a positive match", async () => {
    /* Degraded RPC also failed the BEFORE snapshot. Old behavior: the
       empty snapshot made every older event look "fresh" and the latest
       one could be returned - showing the WRONG event's QR. Now: only an
       event that positively matches the submitted parameters is
       accepted. */
    fetchOrganizerEventIdsLive
      .mockRejectedValueOnce(new Error("timeout")) /* snapshot read fails */
      .mockResolvedValue([3, 5]); /* both older events, "fresh" now */
    fetchEventLive.mockImplementation(async (id: number) =>
      id === 5 ? eventView(5) : { ...eventView(3), name: "An older event", eventTime: 1 },
    );

    const promise = hooks.create.mutateAsync(createInput);
    await vi.advanceTimersByTimeAsync(0);
    const result = await promise;

    expect(result).toEqual({ kind: "ready", eventId: 5, txHash: HASH });
    /* the non-matching older event was checked but never accepted */
    expect(fetchEventLive).toHaveBeenCalledWith(3);
  });

  it("resolves created-unlisted when the snapshot failed and NOTHING matches yet", async () => {
    fetchOrganizerEventIdsLive
      .mockRejectedValueOnce(new Error("timeout")) /* snapshot fails */
      .mockResolvedValue([3]); /* only an older, different event */
    fetchEventLive.mockResolvedValue({ ...eventView(3), name: "An older event", eventTime: 1 });

    const promise = hooks.create.mutateAsync(createInput);
    const expectation = expect(promise).resolves.toEqual({
      kind: "created-unlisted",
      txHash: HASH,
    });
    await vi.advanceTimersByTimeAsync(30_000);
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
    fetchEventLive.mockResolvedValue(eventView(7));
    fetchOrganizerEventIdsLive
      .mockResolvedValueOnce([1, 2])
      .mockResolvedValueOnce([1, 2, 7]);

    const promise = hooks.create.mutateAsync(createInput);
    await vi.advanceTimersByTimeAsync(0);
    await expect(promise).resolves.toEqual({
      kind: "ready",
      eventId: 7,
      txHash: COMMIT_EVIDENCE.hash,
    });
    expect(mockConfirm).not.toHaveBeenCalled();
  });

  it("ends in an honest UNKNOWN outcome when the wallet never reports back", async () => {
    /* The 90s wallet bound lives inside adenaCallRealm (raced there and
       tested in adena.test.ts); here it surfaces as AdenaSilentError.
       The UNKNOWN outcome earns one read-only recovery pass (nothing
       was ever created) before the honest error surfaces. */
    const { AdenaSilentError } = await import("@/lib/wallet/adena");
    mockCallRealm.mockReset().mockRejectedValue(new AdenaSilentError());
    fetchOrganizerEventIdsLive.mockReset().mockResolvedValue([1, 2]);

    const promise = hooks.create.mutateAsync(createInput);
    const expectation = expect(promise).rejects.toThrow(/did not report back/i);
    /* the recovery pass exhausts its 8s budget without a match */
    await vi.advanceTimersByTimeAsync(10_000);
    await expectation;
    /* Nothing was resubmitted and no success was claimed. */
    expect(mockCallRealm).toHaveBeenCalledTimes(1);
    expect(fetchEventLive).not.toHaveBeenCalled();
  });

  it("rescues the created event from the chain while the wallet never reports back (owner-reported freeze)", async () => {
    /* The exact production failure: the wallet approved, broadcast and
       then never called back - event #45 IS on-chain - while the app sat
       on "Creating on-chain…". The parallel chain watchdog must resolve
       "ready" from the realm's own evidence, without ever waiting for
       (or resubmitting through) the wallet. */
    mockCallRealm.mockReset().mockReturnValue(new Promise(() => {})); /* never settles */
    fetchOrganizerEventIdsLive.mockReset()
      .mockResolvedValueOnce([1, 2]) /* pre-submit snapshot */
      .mockResolvedValue([1, 2, 45]); /* the creation landed on-chain */
    fetchEventLive.mockReset().mockResolvedValue(eventView(45));

    const promise = hooks.create.mutateAsync(createInput);
    /* the watchdog starts after its grace period and finds the event */
    await vi.advanceTimersByTimeAsync(RECOVERY_GRACE_MS + 5_000);
    await expect(promise).resolves.toEqual({
      kind: "ready",
      eventId: 45,
      txHash: "", /* the wallet never reported a hash */
    });
    /* exactly one CreateEvent transaction was ever signed */
    expect(mockCallRealm).toHaveBeenCalledTimes(1);
    expect(mockConfirm).not.toHaveBeenCalled();
  });

  it("recovers the event with a read-only pass right after the wallet reports silence", async () => {
    /* Same freeze, but the wallet DOES answer - with silence
       (AdenaSilentError after its 90s bound). The post-error recovery
       pass finds the just-created event and still shows the QR flow. */
    const { AdenaSilentError } = await import("@/lib/wallet/adena");
    mockCallRealm.mockReset().mockRejectedValue(new AdenaSilentError());
    fetchOrganizerEventIdsLive.mockReset()
      .mockResolvedValueOnce([1, 2])
      .mockResolvedValue([1, 2, 45]);
    fetchEventLive.mockReset().mockResolvedValue(eventView(45));

    const promise = hooks.create.mutateAsync(createInput);
    await vi.advanceTimersByTimeAsync(0);
    await expect(promise).resolves.toEqual({
      kind: "ready",
      eventId: 45,
      txHash: "",
    });
    expect(mockCallRealm).toHaveBeenCalledTimes(1);
  });

  it("recovers the event when the wallet returned a hash but the tx was never observed in time", async () => {
    /* Hash-only (sync) broadcast + confirmation timeout: the tx may
       still have landed. The recovery pass checks the realm, which
       already lists the event - the QR flow proceeds. */
    mockCallRealm.mockReset().mockResolvedValue(SYNC_BROADCAST);
    mockConfirm.mockReset().mockResolvedValue({ status: "pending" });
    fetchOrganizerEventIdsLive.mockReset()
      .mockResolvedValueOnce([1, 2])
      .mockResolvedValue([1, 2, 45]);
    fetchEventLive.mockReset().mockResolvedValue(eventView(45));

    const promise = hooks.create.mutateAsync(createInput);
    await vi.advanceTimersByTimeAsync(0);
    await expect(promise).resolves.toEqual({
      kind: "ready",
      eventId: 45,
      txHash: "",
    });
  });

  it("never recovers into an older identical event when the pre-submit snapshot failed", async () => {
    /* Without a snapshot a fresh event cannot be told apart from an
       older identical one (duplicate events are real on the realm),
       so BOTH recoveries stay disabled: the honest UNKNOWN error wins
       over a potentially wrong QR. */
    const { AdenaSilentError } = await import("@/lib/wallet/adena");
    mockCallRealm.mockReset().mockRejectedValue(new AdenaSilentError());
    fetchOrganizerEventIdsLive.mockReset()
      .mockRejectedValueOnce(new Error("timeout")) /* snapshot failed */
      .mockResolvedValue([1, 2, 45]); /* would match - must be ignored */
    fetchEventLive.mockReset().mockResolvedValue(eventView(45));

    const promise = hooks.create.mutateAsync(createInput);
    const expectation = expect(promise).rejects.toThrow(/did not report back/i);
    await vi.advanceTimersByTimeAsync(0);
    await expectation;
    /* the older-looking event was never even read */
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

describe("useDiscoverCreatedEvent (read-only retry)", () => {
  it("finds the confirmed event by positive match WITHOUT any transaction", async () => {
    /* The retry after a created-unlisted outcome must be READ-ONLY: no
       signing, no broadcast - otherwise a degraded RPC would duplicate the
       owner's event. */
    fetchOrganizerEventIdsLive.mockResolvedValue([1, 2, 7]);
    fetchEventLive.mockResolvedValue(eventView(7));

    await act(async () => {
      const promise = hooks.discover.mutateAsync({ organizer: ORG, input: createInput });
      await vi.advanceTimersByTimeAsync(0);
      await expect(promise).resolves.toBe(7);
    });

    expect(mockCallRealm).not.toHaveBeenCalled();
    expect(mockConfirm).not.toHaveBeenCalled();
  });

  it("rejects honestly when the chain still has not listed the event", async () => {
    fetchOrganizerEventIdsLive.mockRejectedValue(new Error("timeout"));

    await act(async () => {
      const promise = hooks.discover.mutateAsync({ organizer: ORG, input: createInput });
      const expectation = expect(promise).rejects.toThrow(/still hasn't listed/i);
      await vi.advanceTimersByTimeAsync(20_000);
      await expectation;
    });
    /* still nothing was signed */
    expect(mockCallRealm).not.toHaveBeenCalled();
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
     the success is decided by the wallet's commit evidence alone. The
     read-only rescue snapshot may fail (it simply disarms the rescue). */
    mockCallRealm.mockResolvedValue(COMMIT_EVIDENCE);
    fetchReservationLive.mockRejectedValue(new Error("timeout"));

    await act(async () => {
      const promise = hooks.reserve.mutateAsync({ eventId: 5, depositUgnot: 5_000_000 });
      await vi.advanceTimersByTimeAsync(0);
      await promise;
    });

    /* the (at most one) rescue snapshot never blocks or fails the flow,
       and no RPC confirmation is needed on commit evidence */
    expect(fetchReservationLive.mock.calls.length).toBeLessThanOrEqual(1);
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
       the display refresh is separate. The rescue machinery may have
       taken its single read-only pre-submit snapshot - that is the
       chain-as-source-of-truth arming read, never a blocker. */
    expect(fetchReservationLive.mock.calls.length).toBeLessThanOrEqual(1);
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

describe("chain-effect rescue (the silent-wallet freeze, Phase 1)", () => {
  const reservation = (state: number): MyReservationInfo => ({
    eventId: 5,
    state: state as MyReservationInfo["state"],
    depositUgnot: 5_000_000,
    holder: ORG,
    createdAt: 1,
  });

  beforeEach(() => {
    fetchReservationLive.mockReset();
    fetchEventLive.mockReset();
  });

  it("resolves Reserve as soon as the chain shows the spot while the wallet stays silent", async () => {
    /* The owner-reported freeze: the user approved, the transaction
       committed, but the wallet never called back. The chain watchdog
       proves the effect and stops the loading state. */
    mockCallRealm.mockImplementation(() => new Promise(() => {}));
    fetchReservationLive
      .mockResolvedValueOnce(null) /* pre-submit: no reservation */
      .mockResolvedValue(reservation(1)); /* the rescue probe sees it */

    const promise = hooks.reserve.mutateAsync({
      eventId: 5,
      depositUgnot: 5_000_000,
    });
    await vi.advanceTimersByTimeAsync(0);
    const expectation = expect(promise).resolves.toEqual({
      confirmed: true,
      hash: "",
      height: 0,
    });
    /* after the grace period the read-only probe pass runs */
    await vi.advanceTimersByTimeAsync(RECOVERY_GRACE_MS + 3_000);
    await expectation;
    expect(appState.refresh).toHaveBeenCalled();
  });

  it("rescues ActivateCheckIn from a silent wallet when the status flips on-chain", async () => {
    mockCallRealm.mockImplementation(() => new Promise(() => {}));
    fetchEventLive
      .mockResolvedValueOnce(eventView(5)) /* before: still open */
      .mockResolvedValue({ ...eventView(5), status: 2 }); /* probe: live */

    const promise = hooks.activate.mutateAsync(5);
    await vi.advanceTimersByTimeAsync(0);
    const expectation = expect(promise).resolves.toEqual({
      confirmed: true,
      hash: "",
      height: 0,
    });
    await vi.advanceTimersByTimeAsync(RECOVERY_GRACE_MS + 3_000);
    await expectation;
  });

  it("never rescues into a false success when the pre-submit snapshot failed (honest UNKNOWN wins)", async () => {
    /* Snapshot read failed (degraded RPC): a reservation observed later
       cannot be attributed to THIS transaction - the rescue must stay
       disarmed and the unknown outcome surfaces as-is. */
    fetchReservationLive.mockRejectedValue(new Error("rpc down"));
    mockCallRealm.mockRejectedValue(new AdenaSilentError());

    const promise = hooks.reserve.mutateAsync({
      eventId: 5,
      depositUgnot: 5_000_000,
    });
    const expectation = expect(promise).rejects.toBeInstanceOf(AdenaSilentError);
    await vi.advanceTimersByTimeAsync(0);
    await expectation;
  });

  it("never rescues when the effect already existed before the transaction", async () => {
    /* The wallet holds a reservation from an earlier session: a probe
       pass would see it immediately, but the armed snapshot disarms -
       a pre-existing effect is not this transaction's success. */
    fetchReservationLive.mockResolvedValue(reservation(1));
    mockCallRealm.mockRejectedValue(new AdenaSilentError());

    const promise = hooks.reserve.mutateAsync({
      eventId: 5,
      depositUgnot: 5_000_000,
    });
    const expectation = expect(promise).rejects.toBeInstanceOf(AdenaSilentError);
    await vi.advanceTimersByTimeAsync(0);
    await expectation;
  });

  it("rescues an UNKNOWN wallet outcome through the post-error probe pass", async () => {
    /* The wallet answered with a timeout (UNKNOWN): one read-only pass
       finds the effect and the action resolves instead of erroring. */
    fetchReservationLive
      .mockResolvedValueOnce(null) /* before: no reservation */
      .mockResolvedValue(reservation(1));
    mockCallRealm.mockRejectedValue(new AdenaSilentError());

    const promise = hooks.reserve.mutateAsync({
      eventId: 5,
      depositUgnot: 5_000_000,
    });
    const expectation = expect(promise).resolves.toEqual({
      confirmed: true,
      hash: "",
      height: 0,
    });
    await vi.advanceTimersByTimeAsync(0);
    await expectation;
  });

  it("rescues CheckIn when the reservation state flips to CheckedIn on-chain", async () => {
    mockCallRealm.mockImplementation(() => new Promise(() => {}));
    fetchReservationLive
      .mockResolvedValueOnce(reservation(1)) /* before: active */
      .mockResolvedValue(reservation(2)); /* probe: checked in */

    const promise = hooks.checkIn.mutateAsync({ eventId: 5, secret: "s3cret" });
    await vi.advanceTimersByTimeAsync(0);
    const expectation = expect(promise).resolves.toEqual({
      confirmed: true,
      hash: "",
      height: 0,
    });
    await vi.advanceTimersByTimeAsync(RECOVERY_GRACE_MS + 3_000);
    await expectation;
  });

  it("does not resubmit anything during a rescue (read-only by construction)", async () => {
    mockCallRealm.mockImplementation(() => new Promise(() => {}));
    fetchReservationLive
      .mockResolvedValueOnce(null)
      .mockResolvedValue(reservation(1));

    const promise = hooks.reserve.mutateAsync({
      eventId: 5,
      depositUgnot: 5_000_000,
    });
    await vi.advanceTimersByTimeAsync(RECOVERY_GRACE_MS + 10_000);
    await expect(promise).resolves.toEqual({
      confirmed: true,
      hash: "",
      height: 0,
    });
    /* exactly one wallet submission ever happened - the rescue never
       signs or broadcasts a second transaction */
    expect(mockCallRealm).toHaveBeenCalledTimes(1);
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
