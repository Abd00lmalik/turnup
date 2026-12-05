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
 * Mutation hooks — every state-changing user action goes through here.
 *
 * Demo mode executes against the in-memory demo store (clearly labeled);
 * the live-mode Adena signing path is wired in Phase 4E behind the same
 * signatures. onSuccess invalidates the affected queries so the UI only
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

/** Reserve a spot: attach the exact deposit. */
export function useReserve() {
  const { mode } = useApp();
  const invalidate = useInvalidate();
  return useMutation({
    mutationFn: async (eventId: number) => {
      if (mode === "demo") return demoReserve(eventId);
      throw new Error("Live transactions are wired in the next build (Stage 4E).");
    },
    onSuccess: invalidate,
  });
}

export function useOfferTransfer() {
  const { mode } = useApp();
  const invalidate = useInvalidate();
  return useMutation({
    mutationFn: async ({ eventId, toWallet }: { eventId: number; toWallet: string }) => {
      if (mode === "demo") return demoOfferTransfer(eventId, toWallet);
      throw new Error("Live transactions are wired in the next build (Stage 4E).");
    },
    onSuccess: invalidate,
  });
}

export function useRevokeTransferOffer() {
  const { mode } = useApp();
  const invalidate = useInvalidate();
  return useMutation({
    mutationFn: async (eventId: number) => {
      if (mode === "demo") return demoRevokeTransferOffer(eventId);
      throw new Error("Live transactions are wired in the next build (Stage 4E).");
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
      if (mode === "demo") return demoCheckIn(payload.eventId, payload.secret);
      throw new Error("Live transactions are wired in the next build (Stage 4E).");
    },
    onSuccess: invalidate,
  });
}

export function useActivateCheckIn() {
  const { mode } = useApp();
  const invalidate = useInvalidate();
  return useMutation({
    mutationFn: async (eventId: number) => {
      if (mode === "demo") return demoActivateCheckIn(eventId);
      throw new Error("Live transactions are wired in the next build (Stage 4E).");
    },
    onSuccess: invalidate,
  });
}

export function useRotateSecret() {
  const { mode } = useApp();
  const invalidate = useInvalidate();
  return useMutation({
    mutationFn: async ({ eventId, newSecret }: { eventId: number; newSecret: string }) => {
      if (mode === "demo") return demoRotateSecret(eventId, newSecret);
      throw new Error("Live transactions are wired in the next build (Stage 4E).");
    },
    onSuccess: invalidate,
  });
}

export function useCancelEvent() {
  const { mode } = useApp();
  const invalidate = useInvalidate();
  return useMutation({
    mutationFn: async (eventId: number) => {
      if (mode === "demo") return demoCancelEvent(eventId);
      throw new Error("Live transactions are wired in the next build (Stage 4E).");
    },
    onSuccess: invalidate,
  });
}

export function useSettleEvent() {
  const { mode } = useApp();
  const invalidate = useInvalidate();
  return useMutation({
    mutationFn: async (eventId: number) => {
      if (mode === "demo") return demoSettle(eventId);
      throw new Error("Live transactions are wired in the next build (Stage 4E).");
    },
    onSuccess: invalidate,
  });
}

export function useCreateEvent() {
  const { mode } = useApp();
  const invalidate = useInvalidate();
  return useMutation({
    mutationFn: async (input: CreateEventInput): Promise<number> => {
      if (mode === "demo") return demoCreateEvent(input);
      throw new Error("Live transactions are wired in the next build (Stage 4E).");
    },
    onSuccess: invalidate,
  });
}

export { looksLikeAddress };
