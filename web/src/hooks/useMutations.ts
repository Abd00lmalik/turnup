import { useMutation, useQueryClient } from "@tanstack/react-query";
import { useApp } from "@/lib/wallet/WalletProvider";
import { looksLikeAddress } from "@/lib/format";
import type { CreateEventInput } from "@/lib/types";

/**
 * Mutation hooks - every state-changing user action goes through here.
 *
 * Each action signs the matching realm entry point with Adena and then
 * follows the shared transaction lifecycle (see submitRealmTx): the
 * wallet's commit evidence (Adena broadcasts and waits for the block)
 * confirms the transaction immediately; a hash-only wallet response falls
 * back to the bounded RPC confirmation. Failed execution and confirmation
 * timeouts throw, so the UI can never show success for a failed or
 * unconfirmed transaction.
 *
 * A committed transaction and the data refresh that follows are separate
 * steps: after a commit the caches are invalidated and the wallet balance
 * is re-read; if a read lags, the UI keeps the last known state and the
 * next poll catches up - a committed transaction is never reported as
 * failed because the display refresh was slow.
 */

export interface TxOutcomeToast {
  tone: "error" | "warning" | "info";
  title: string;
  description: string;
}

/**
 * Classify a transaction error into the exact toast copy shown to the
 * user. Unknown outcomes (pending, silent wallet, network timeout) are
 * NEVER phrased as failures - the transaction may still land, and
 * repeating the action before checking could double-book a spot.
 */
export function describeTxError(err: unknown): TxOutcomeToast {
  const name = err instanceof Error ? err.name : "";
  const message = err instanceof Error ? err.message : String(err);
  if (name === "TxPendingError") {
    return {
      tone: "warning",
      title: "Still confirming on-chain",
      description:
        message ||
        "The transaction was submitted but has not been observed in a block yet. " +
          "Check the event page in a moment before retrying.",
    };
  }
  if (name === "AdenaSilentError") {
    return {
      tone: "warning",
      title: "The wallet did not report back",
      description:
        "The approval may still be processing on-chain. Check the event page " +
        "in a moment - do not repeat the action until you know it landed.",
    };
  }
  if (name === "TxExecutionError") {
    return {
      tone: "error",
      title: "The transaction failed on-chain",
      description: message || "The realm rejected the operation.",
    };
  }
  if (/network time|did not answer in time/i.test(message)) {
    return {
      tone: "warning",
      title: "The network was too slow",
      description:
        "The transaction may still go through. Check the event page in a " +
        "moment before retrying, so a spot is not booked twice.",
    };
  }
  return {
    tone: "error",
    title: "Request failed",
    description: message || "Something went wrong.",
  };
}

function useInvalidate() {
  const qc = useQueryClient();
  const { refresh } = useApp();
  return () => {
    void qc.invalidateQueries({ queryKey: ["events"] });
    void qc.invalidateQueries({ queryKey: ["event"] });
    void qc.invalidateQueries({ queryKey: ["event-qr"] });
    void qc.invalidateQueries({ queryKey: ["my-reservations"] });
    void qc.invalidateQueries({ queryKey: ["incoming-offer"] });
    /* The wallet balance moves with every committed transaction. */
    refresh();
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
      /* Commit evidence (or the bounded RPC confirmation) decides the
         outcome; the success feedback is immediate. The UI refresh is a
         separate step (invalidate + periodic refetch) - a slow read can
         never delay or fail a committed transaction. */
      await liveTx(() => txReserve(eventId, depositUgnot));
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
  const invalidate = useInvalidate();
  return useMutation({
    mutationFn: async (payload: { eventId: number; secret: string }) => {
      const { txCheckIn } = await import("@/lib/gno/tx");
      /* Commit evidence decides the outcome; the deposit refund happened
         in that committed transaction. The UI refresh follows separately
         (invalidate + periodic refetch) - a slow read never delays the
         check-in success feedback. */
      await liveTx(() => txCheckIn(payload.eventId, payload.secret));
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
