import { useMutation, useQueryClient } from "@tanstack/react-query";
import { useApp } from "@/lib/wallet/WalletProvider";
import {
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
  type CreateEventInput,
} from "@/lib/demo/store";

/**
 * Mutation hooks - every state-changing user action goes through here.
 *
 * Demo mode executes against the in-memory demo store (clearly labeled);
 * live mode signs the matching realm entry point with Adena and waits for
 * on-chain inclusion before the mutation is treated as successful
 * ("submitted but unconfirmed" is surfaced to the caller, never shown as
 * success). onSuccess invalidates the affected queries so the UI only
 * ever shows post-transaction state.
 */

function useInvalidate() {
  const qc = useQueryClient();
  return () => {
    void qc.invalidateQueries({ queryKey: ["events"] });
    void qc.invalidateQueries({ queryKey: ["event"] });
    void qc.invalidateQueries({ queryKey: ["my-reservations"] });
    void qc.invalidateQueries({ queryKey: ["wallet"] });
  };
}

/** Live submit + strict confirmation gate. */
async function liveTx(
  build: () => import("@/lib/gno/tx").RealmCall,
): Promise<void> {
  const { submitRealmTx } = await import("@/lib/gno/tx");
  const result = await submitRealmTx(build());
  if (!result.confirmed) {
    throw new Error(
      result.hash
        ? "Submitted, but not yet confirmed on-chain. Please refresh in a moment."
        : "Submitted to the network. Check the event again in a moment.",
    );
  }
}

/** Reserve a spot: attach exactly the deposit the realm reports. */
export function useReserve() {
  const { mode } = useApp();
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
      if (mode === "demo") {
        demoReserve(eventId);
        return;
      }
      const { txReserve } = await import("@/lib/gno/tx");
      await liveTx(() => txReserve(eventId, depositUgnot));
    },
    onSuccess: invalidate,
  });
}

export function useOfferTransfer() {
  const { mode } = useApp();
  const invalidate = useInvalidate();
  return useMutation({
    mutationFn: async ({
      eventId,
      toWallet,
    }: {
      eventId: number;
      toWallet: string;
    }) => {
      if (mode === "demo") {
        demoOfferTransfer(eventId, toWallet);
        return;
      }
      const { txOfferTransfer } = await import("@/lib/gno/tx");
      await liveTx(() => txOfferTransfer(eventId, toWallet));
    },
    onSuccess: invalidate,
  });
}

export function useRevokeTransferOffer() {
  const { mode } = useApp();
  const invalidate = useInvalidate();
  return useMutation({
    mutationFn: async (eventId: number) => {
      if (mode === "demo") {
        demoRevokeTransferOffer(eventId);
        return;
      }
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
  const { mode } = useApp();
  const invalidate = useInvalidate();
  return useMutation({
    mutationFn: async (payload: { eventId: number; secret: string }) => {
      if (mode === "demo") {
        demoCheckIn(payload.eventId, payload.secret);
        return;
      }
      const { txCheckIn } = await import("@/lib/gno/tx");
      await liveTx(() => txCheckIn(payload.eventId, payload.secret));
    },
    onSuccess: invalidate,
  });
}

export function useActivateCheckIn() {
  const { mode } = useApp();
  const invalidate = useInvalidate();
  return useMutation({
    mutationFn: async (eventId: number) => {
      if (mode === "demo") {
        demoActivateCheckIn(eventId);
        return;
      }
      const { txActivateCheckIn } = await import("@/lib/gno/tx");
      await liveTx(() => txActivateCheckIn(eventId));
    },
    onSuccess: invalidate,
  });
}

export function useRotateSecret() {
  const { mode } = useApp();
  const invalidate = useInvalidate();
  return useMutation({
    mutationFn: async ({
      eventId,
      newSecret,
    }: {
      eventId: number;
      newSecret: string;
    }) => {
      if (mode === "demo") {
        demoRotateSecret(eventId, newSecret);
        return;
      }
      const { txRotateCheckInSecret } = await import("@/lib/gno/tx");
      await liveTx(() => txRotateCheckInSecret(eventId, newSecret));
    },
    onSuccess: invalidate,
  });
}

export function useCancelEvent() {
  const { mode } = useApp();
  const invalidate = useInvalidate();
  return useMutation({
    mutationFn: async (eventId: number) => {
      if (mode === "demo") {
        demoCancelEvent(eventId);
        return;
      }
      const { txCancelEvent } = await import("@/lib/gno/tx");
      await liveTx(() => txCancelEvent(eventId));
    },
    onSuccess: invalidate,
  });
}

export function useSettleEvent() {
  const { mode } = useApp();
  const invalidate = useInvalidate();
  return useMutation({
    mutationFn: async (eventId: number) => {
      if (mode === "demo") {
        demoSettle(eventId);
        return;
      }
      const { txSettle } = await import("@/lib/gno/tx");
      await liveTx(() => txSettle(eventId));
    },
    onSuccess: invalidate,
  });
}

export function useCreateEvent() {
  const { mode } = useApp();
  const invalidate = useInvalidate();
  return useMutation({
    mutationFn: async (input: CreateEventInput): Promise<number> => {
      if (mode === "demo") {
        return demoCreateEvent(input);
      }
      const { txCreateEvent, generateCheckInSecret } = await import("@/lib/gno/tx");
      await liveTx(() =>
        txCreateEvent({ ...input, checkInSecret: generateCheckInSecret() }),
      );
      /* The created event's ID is not returned over the wallet flow - the
         caller lands on the events list instead. */
      return 0;
    },
    onSuccess: invalidate,
  });
}

export { looksLikeAddress };
