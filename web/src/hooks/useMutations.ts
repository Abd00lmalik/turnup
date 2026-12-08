import { useMutation, useQueryClient } from "@tanstack/react-query";
import { useApp } from "@/lib/wallet/WalletProvider";
import { looksLikeAddress } from "@/lib/format";
import type { CreateEventInput } from "@/lib/types";

/**
 * Mutation hooks - every state-changing user action goes through here.
 *
 * Each action signs the matching realm entry point with Adena and then
 * follows the transaction lifecycle: wallet approval is NOT treated as
 * success. `submitRealmTx` resolves only once the transaction is
 * committed in a block AND executed successfully (failed execution and
 * confirmation timeouts throw, so the UI can never show success for a
 * failed or unconfirmed transaction). The mutations below additionally
 * verify the post-transaction on-chain state (new event discovered by
 * ID, reservation Active/CheckedIn) with bounded polling to tolerate
 * RPC nodes that briefly lag the commit, then invalidate the affected
 * React Query caches so the UI shows the post-transaction state.
 */

function useInvalidate() {
  const qc = useQueryClient();
  return () => {
    void qc.invalidateQueries({ queryKey: ["events"] });
    void qc.invalidateQueries({ queryKey: ["event"] });
    void qc.invalidateQueries({ queryKey: ["event-qr"] });
    void qc.invalidateQueries({ queryKey: ["my-reservations"] });
    void qc.invalidateQueries({ queryKey: ["wallet"] });
  };
}

/**
 * Retry an async check until it returns a non-undefined value or the
 * budget runs out (the RPC node may briefly lag the commit that just
 * confirmed). Returns the last undefined value on exhaustion.
 */
async function pollUntil<T>(
  check: () => Promise<T | undefined>,
  opts: { tries: number; intervalMs: number },
): Promise<T | undefined> {
  for (let i = 0; i < opts.tries; i++) {
    if (i > 0) await new Promise((r) => setTimeout(r, opts.intervalMs));
    try {
      const value = await check();
      if (value !== undefined) return value;
    } catch {
      /* transient read error - retry within the budget */
    }
  }
  return undefined;
}

/** Submit + strict confirmation gate (see submitRealmTx). */
async function liveTx(
  build: () => import("@/lib/gno/tx").RealmCall,
): Promise<import("@/lib/gno/tx").TxResult> {
  const { submitRealmTx } = await import("@/lib/gno/tx");
  return submitRealmTx(build());
}

/**
 * After a committed CreateEvent transaction, find the new event's ID.
 * The wallet flow does not return CreateEvent's return value, so the
 * organizer's pre-submission event IDs are diffed against the current
 * ones until exactly the new event appears (matched by name, time,
 * capacity and deposit so concurrent activity cannot confuse it).
 */
async function discoverCreatedEventId(
  organizer: string,
  knownIds: ReadonlySet<number>,
  input: CreateEventInput,
): Promise<number> {
  const { fetchOrganizerEventIdsLive, fetchEventLive } = await import("@/lib/gno/views");

  const matches = (id: number) =>
    fetchEventLive(id).then((ev) =>
      ev &&
      ev.organizer === organizer &&
      ev.name === input.name &&
      ev.eventTime === input.eventTime &&
      ev.capacity === input.capacity &&
      ev.depositUgnot === input.depositUgnot
        ? id
        : undefined,
    );

  const found = await pollUntil(async () => {
    const ids = await fetchOrganizerEventIdsLive(organizer).catch(() => []);
    const fresh = ids.filter((id) => !knownIds.has(id));
    for (const id of fresh) {
      const hit = await matches(id);
      if (hit !== undefined) return hit;
    }
    /* Identical duplicates (same wallet, same parameters): latest wins. */
    return fresh.length > 0 ? fresh[fresh.length - 1] : undefined;
  }, { tries: 12, intervalMs: 2_000 });

  if (found === undefined) {
    throw new Error(
      "The event was created on-chain, but the network was slow to list it. " +
        "Find it on your dashboard in a moment.",
    );
  }
  return found;
}

/** Reserve a spot: attach exactly the deposit the realm reports. */
export function useReserve() {
  const { wallet } = useApp();
  const invalidate = useInvalidate();
  return useMutation({
    mutationFn: async ({
      eventId,
      depositUgnot,
    }: {
      eventId: number;
      /** The deposit as read from the realm; sent as the coin envelope. */
      depositUgnot: number;
    }) => {
      const { txReserve } = await import("@/lib/gno/tx");
      await liveTx(() => txReserve(eventId, depositUgnot));
      /* The transaction committed; refresh the UI only after the
         reservation is visible on-chain (bounded - commit is the proof,
         this only smooths multi-node RPC lag). */
      const { fetchReservationLive } = await import("@/lib/gno/views");
      const { ReservationState } = await import("@/lib/gno/constants");
      await pollUntil(async () => {
        if (!wallet.address) return "done" as const;
        const res = await fetchReservationLive(eventId, wallet.address);
        return res?.state === ReservationState.Active ? ("done" as const) : undefined;
      }, { tries: 8, intervalMs: 1_500 });
    },
    onSuccess: invalidate,
  });
}

export function useOfferTransfer() {
  const invalidate = useInvalidate();
  return useMutation({
    mutationFn: async ({
      eventId,
      toWallet,
    }: {
      eventId: number;
      toWallet: string;
    }) => {
      const { txOfferTransfer } = await import("@/lib/gno/tx");
      await liveTx(() => txOfferTransfer(eventId, toWallet));
    },
    onSuccess: invalidate,
  });
}

export function useRevokeTransferOffer() {
  const invalidate = useInvalidate();
  return useMutation({
    mutationFn: async (eventId: number) => {
      const { txRevokeTransferOffer } = await import("@/lib/gno/tx");
      await liveTx(() => txRevokeTransferOffer(eventId));
    },
    onSuccess: invalidate,
  });
}

/** Accept a reservation offered to the connected wallet. */
export function useAcceptTransfer() {
  const invalidate = useInvalidate();
  return useMutation({
    mutationFn: async (eventId: number) => {
      const { txAcceptTransfer } = await import("@/lib/gno/tx");
      await liveTx(() => txAcceptTransfer(eventId));
    },
    onSuccess: invalidate,
  });
}

/** Guest check-in: payload = turnup://checkin/<eventID>/<secret> or raw secret. */
export function useCheckIn() {
  const { wallet } = useApp();
  const invalidate = useInvalidate();
  return useMutation({
    mutationFn: async (payload: { eventId: number; secret: string }) => {
      const { txCheckIn } = await import("@/lib/gno/tx");
      await liveTx(() => txCheckIn(payload.eventId, payload.secret));
      /* Committed check-in = deposit refunded in the same transaction.
         Wait (bounded) until the checked-in state is readable so the
         refreshed UI is immediate. */
      const { fetchReservationLive } = await import("@/lib/gno/views");
      const { ReservationState } = await import("@/lib/gno/constants");
      await pollUntil(async () => {
        if (!wallet.address) return "done" as const;
        const res = await fetchReservationLive(payload.eventId, wallet.address);
        return res?.state === ReservationState.CheckedIn ? ("done" as const) : undefined;
      }, { tries: 8, intervalMs: 1_500 });
    },
    onSuccess: invalidate,
  });
}

export function useActivateCheckIn() {
  const invalidate = useInvalidate();
  return useMutation({
    mutationFn: async (eventId: number) => {
      const { txActivateCheckIn } = await import("@/lib/gno/tx");
      await liveTx(() => txActivateCheckIn(eventId));
    },
    onSuccess: invalidate,
  });
}

export function useRotateSecret() {
  const invalidate = useInvalidate();
  return useMutation({
    mutationFn: async ({
      eventId,
      newSecret,
    }: {
      eventId: number;
      newSecret: string;
    }) => {
      const { txRotateCheckInSecret } = await import("@/lib/gno/tx");
      await liveTx(() => txRotateCheckInSecret(eventId, newSecret));
    },
    onSuccess: invalidate,
  });
}

export function useCancelEvent() {
  const invalidate = useInvalidate();
  return useMutation({
    mutationFn: async (eventId: number) => {
      const { txCancelEvent } = await import("@/lib/gno/tx");
      await liveTx(() => txCancelEvent(eventId));
    },
    onSuccess: invalidate,
  });
}

export function useSettleEvent() {
  const invalidate = useInvalidate();
  return useMutation({
    mutationFn: async (eventId: number) => {
      const { txSettle } = await import("@/lib/gno/tx");
      await liveTx(() => txSettle(eventId));
    },
    onSuccess: invalidate,
  });
}

export function useCreateEvent() {
  const { wallet } = useApp();
  const invalidate = useInvalidate();
  return useMutation({
    mutationFn: async (input: CreateEventInput): Promise<number> => {
      const { txCreateEvent, generateCheckInSecret } = await import("@/lib/gno/tx");
      const { fetchOrganizerEventIdsLive } = await import("@/lib/gno/views");
      /* Snapshot this organizer's event IDs before the transaction so
         the new event can be identified afterwards. */
      const before = wallet.address
        ? await fetchOrganizerEventIdsLive(wallet.address).catch(() => [] as number[])
        : [];
      await liveTx(() =>
        txCreateEvent({ ...input, checkInSecret: generateCheckInSecret() }),
      );
      return discoverCreatedEventId(wallet.address!, new Set(before), input);
    },
    onSuccess: invalidate,
  });
}

export { looksLikeAddress };
