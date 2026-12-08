import { useQuery } from "@tanstack/react-query";
import { useApp } from "@/lib/wallet/WalletProvider";
import type { EventInfo, MyReservationInfo } from "@/lib/types";

/**
 * Data hooks. Every read goes straight to the realm on Onyx via the
 * RPC read layer (`@/lib/gno/views`); nothing is simulated or cached
 * from any local dataset.
 */

/**
 * Single shared, lazily-started import of the realm read layer (one
 * module instance for every hook; the import starts on first use and
 * the in-flight promise is reused).
 */
let viewsPromise: Promise<typeof import("@/lib/gno/views")> | null = null;
function views(): Promise<typeof import("@/lib/gno/views")> {
  viewsPromise ??= import("@/lib/gno/views");
  return viewsPromise;
}

export function useEvents() {
  return useQuery<EventInfo[]>({
    queryKey: ["events"],
    queryFn: async () => (await views()).fetchEventsLive(),
    staleTime: 15_000,
  });
}

export function useEvent(eventId: number) {
  return useQuery<EventInfo | undefined>({
    queryKey: ["event", eventId],
    queryFn: async () => (await views()).fetchEventLive(eventId),
    staleTime: 15_000,
  });
}

/** The connected wallet's reservations across all events. */
export function useMyReservations() {
  const { wallet } = useApp();
  return useQuery<MyReservationInfo[]>({
    queryKey: ["my-reservations", wallet.address],
    queryFn: async () => {
      if (!wallet.address) return [];
      return (await views()).fetchMyReservationsLive(wallet.address);
    },
    enabled: Boolean(wallet.address),
    staleTime: 15_000,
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
               report no outstanding deposit - show the event's locked amount. */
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
 * The event's shared check-in QR payload, as issued by the realm's
 * public GetEventQR view.
 */
export function useEventQR(eventId: number, enabled = true) {
  return useQuery<string>({
    queryKey: ["event-qr", eventId],
    queryFn: async () => (await views()).fetchEventQRLive(eventId),
    enabled,
    staleTime: 15_000,
  });
}

/**
 * A reservation another holder offered TO the connected wallet
 * (the transfer-accept flow).
 */
export function useIncomingOffer(eventId: number) {
  const { wallet } = useApp();
  return useQuery<string | null>({
    queryKey: ["incoming-offer", eventId, wallet.address],
    queryFn: async () => {
      if (!wallet.address) return null;
      return (await views()).fetchIncomingOfferLive(eventId, wallet.address);
    },
    enabled: Boolean(wallet.address),
    staleTime: 15_000,
  });
}
