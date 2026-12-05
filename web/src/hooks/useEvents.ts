import { useQuery } from "@tanstack/react-query";
import { useApp } from "@/lib/wallet/WalletProvider";
import {
  getDemoEvent,
  getDemoEventQR,
  getDemoEvents,
  getDemoReservations,
} from "@/lib/demo/store";
import type { EventInfo, MyReservationInfo } from "@/lib/types";

/**
 * Data hooks.
 *
 * Query functions branch on the app mode. In demo mode they resolve the
 * in-memory demo store; the live-mode realm read layer is wired in
 * Phase 4E behind the same signatures, so no consumer changes.
 */

export function useEvents() {
  const { mode } = useApp();
  return useQuery<EventInfo[]>({
    queryKey: ["events", mode],
    queryFn: async () => {
      if (mode === "demo") return getDemoEvents();
      const { fetchEventsLive } = await import("@/lib/gno/views");
      return fetchEventsLive();
    },
    staleTime: mode === "demo" ? 0 : 15_000,
  });
}

export function useEvent(eventId: number) {
  const { mode } = useApp();
  return useQuery<EventInfo | undefined>({
    queryKey: ["event", mode, eventId],
    queryFn: async () => {
      if (mode === "demo") return getDemoEvent(eventId);
      const { fetchEventLive } = await import("@/lib/gno/views");
      return fetchEventLive(eventId);
    },
    staleTime: mode === "demo" ? 0 : 15_000,
  });
}

/** The connected wallet's reservations across all events. */
export function useMyReservations() {
  const { mode, wallet } = useApp();
  return useQuery<MyReservationInfo[]>({
    queryKey: ["my-reservations", mode, wallet.address],
    queryFn: async () => {
      if (!wallet.address) return [];
      if (mode === "demo") return getDemoReservations();
      const { fetchMyReservationsLive } = await import("@/lib/gno/views");
      return fetchMyReservationsLive(wallet.address);
    },
    enabled: Boolean(wallet.address),
    staleTime: mode === "demo" ? 0 : 15_000,
  });
}

/** Reservation + event pairs for list views. */
export function useMySpots() {
  const reservations = useMyReservations();
  const events = useEvents();

  const pairs =
    reservations.data && events.data
      ? reservations.data
          .map((r) => {
            const event = events.data.find((e) => e.id === r.eventId);
            /* Display enrichment (not business logic): historical states
               report no outstanding deposit — show the event's locked amount. */
            const depositUgnot =
              r.depositUgnot > 0 || !event ? r.depositUgnot : event.depositUgnot;
            return { reservation: { ...r, depositUgnot }, event };
          })
          .filter((p): p is { reservation: MyReservationInfo; event: EventInfo } =>
            Boolean(p.event),
          )
      : undefined;

  return {
    pairs,
    isLoading: reservations.isLoading || events.isLoading,
    error: reservations.error ?? events.error,
  };
}

/**
 * The event's shared check-in QR payload.
 * Demo: the demo store; live: the realm's public GetEventQR view.
 */
export function useEventQR(eventId: number, enabled = true) {
  const { mode } = useApp();
  return useQuery<string>({
    queryKey: ["event-qr", mode, eventId],
    queryFn: async () => {
      if (mode === "demo") return getDemoEventQR(eventId);
      const { fetchEventQRLive } = await import("@/lib/gno/views");
      return fetchEventQRLive(eventId);
    },
    enabled,
    staleTime: mode === "demo" ? 0 : 15_000,
  });
}

/**
 * A reservation another holder offered TO the connected wallet
 * (the transfer-accept flow). Demo mode has no incoming offers.
 */
export function useIncomingOffer(eventId: number) {
  const { mode, wallet } = useApp();
  return useQuery<string | null>({
    queryKey: ["incoming-offer", mode, eventId, wallet.address],
    queryFn: async () => {
      if (!wallet.address) return null;
      if (mode === "demo") return null;
      const { fetchIncomingOfferLive } = await import("@/lib/gno/views");
      return fetchIncomingOfferLive(eventId, wallet.address);
    },
    enabled: Boolean(wallet.address),
    staleTime: mode === "demo" ? 0 : 15_000,
  });
}
