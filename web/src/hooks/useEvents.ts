import { useEffect } from "react";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { useApp } from "@/lib/wallet/WalletProvider";
import { usePreviewMode } from "@/lib/preview/PreviewProvider";
import type { EventInfo, MyReservationInfo } from "@/lib/types";

/**
 * Data hooks. Live reads go straight to the realm on Onyx via the RPC
 * read layer (`@/lib/gno/views`); nothing is simulated or cached from
 * any local dataset. The preview dataset is a separate, explicitly
 * opt-in experience (`@/lib/preview`) and is NEVER served by these
 * hooks unless the user turned Preview mode on - a failed RPC read
 * surfaces an error, never sample data.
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

/**
 * Prime every per-event cache entry from a successful list read, so a
 * detail page opened right after discovery (or right after creating an
 * event) renders instantly instead of refetching.
 */
export function usePrimeEventCache(events: EventInfo[] | undefined) {
  const qc = useQueryClient();
  useEffect(() => {
    if (!events) return;
    for (const event of events) {
      const existing = qc.getQueryData<EventInfo>(["event", event.id]);
      /* Never overwrite fresher single reads; a stale preview entry is
         fine, React Query refetches when the entry is older than
         staleTime. */
      if (!existing) {
        qc.setQueryData(["event", event.id], event);
      }
    }
  }, [events, qc]);
}

/**
 * How often live chain data re-reads in the background. Event lifecycle
 * transitions (Open -> CheckInActive -> Settled, cutoffs passing) and
 * capacity changes must appear on screen without a manual refresh -
 * 20s keeps every page current while staying a single request per query
 * (React Query pauses interval refetches while the tab is hidden).
 */
export const LIVE_REFETCH_INTERVAL_MS = 20_000;

/** LIVE discovery: every event on the realm (never preview data). */
export function useEvents() {
  const query = useQuery<EventInfo[]>({
    queryKey: ["events"],
    queryFn: async () => (await views()).fetchEventsLive(),
    staleTime: 15_000,
    refetchInterval: LIVE_REFETCH_INTERVAL_MS,
  });
  usePrimeEventCache(query.data);
  return query;
}

/**
 * Preview-aware discovery used by Home/Explore/Event detail: when
 * Preview mode is on the labeled sample dataset is served (with its own
 * cache key); when off - the default - this is exactly useEvents().
 */
export function useDiscovery() {
  const { preview } = usePreviewMode();

  const live = useQuery<EventInfo[]>({
    queryKey: ["events"],
    queryFn: async () => (await views()).fetchEventsLive(),
    staleTime: 15_000,
    refetchInterval: LIVE_REFETCH_INTERVAL_MS,
    enabled: !preview,
  });

  const previewQuery = useQuery<EventInfo[]>({
    queryKey: ["preview-events"],
    queryFn: async () => {
      const { previewEvents } = await import("@/lib/preview/previewData");
      return previewEvents();
    },
    staleTime: 30_000,
    enabled: preview,
  });

  return preview ? previewQuery : live;
}

export function useEvent(eventId: number) {
  const { preview } = usePreviewMode();

  const live = useQuery<EventInfo | undefined>({
    queryKey: ["event", eventId],
    queryFn: async () => (await views()).fetchEventLive(eventId),
    staleTime: 15_000,
    refetchInterval: LIVE_REFETCH_INTERVAL_MS,
    enabled: !preview,
  });

  const previewQuery = useQuery<EventInfo | undefined>({
    queryKey: ["preview-event", eventId],
    queryFn: async () => {
      const { previewEvents } = await import("@/lib/preview/previewData");
      return previewEvents().find((e) => e.id === eventId);
    },
    staleTime: 30_000,
    enabled: preview,
  });

  return preview ? previewQuery : live;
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
    refetchInterval: LIVE_REFETCH_INTERVAL_MS,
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
    refetchInterval: LIVE_REFETCH_INTERVAL_MS,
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
    refetchInterval: LIVE_REFETCH_INTERVAL_MS,
  });
}
