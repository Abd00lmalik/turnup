import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import {
  keepPreviousData,
  useQuery,
  useQueryClient,
} from "@tanstack/react-query";
import { useApp } from "@/lib/wallet/WalletProvider";
import { usePreviewMode } from "@/lib/preview/PreviewProvider";
import { EVENT_PAGE_SIZE } from "@/lib/events/prioritize";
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

/* ------------------------------------------------------------------ */
/* Windowed discovery + Show More pagination (Phase 3)                 */
/* ------------------------------------------------------------------ */

/** How many of the newest events the first discovery window reads
 * (3 batched requests). Enough to fill the first pages of Home and
 * Explore without touching deep history. */
export const EVENT_WINDOW_INITIAL = 24;
/** How much deeper each Show More-driven window growth reads. */
export const EVENT_WINDOW_STEP = 24;

export interface DiscoveryWindow {
  /** The newest loaded events, newest first (creation order). */
  events: EventInfo[];
  /** Total events on the realm (from the AllEventIDs discovery view). */
  totalKnown: number | null;
  /** True when the loaded window covers the whole history. */
  complete: boolean;
  /** First-load states (a failed background refresh keeps `events`). */
  isLoading: boolean;
  isError: boolean;
  error: unknown;
  refetch: () => void;
  /** Grow the window by EVENT_WINDOW_STEP (fetch + swap); resolves when
   * the deeper window is loaded. Safe to call repeatedly. */
  loadMore: () => Promise<void>;
  /** True while a Show More-triggered deeper window is being fetched. */
  loadingMore: boolean;
}

/**
 * The live backing of DiscoveryWindow (see useDiscoveryWindow).
 * `initialCount` is the window size; growing it refetches the (still
 * bounded) newest slice through the shared ["events-window", n] cache,
 * so back-navigation between window sizes is instant. A failed refresh
 * keeps the previous window on screen (keepPreviousData + stale-while-
 * error); only the very first failed load surfaces as isError.
 */
function useLiveDiscoveryWindow(initialCount: number): DiscoveryWindow {
  const qc = useQueryClient();
  const [windowCount, setWindowCount] = useState(initialCount);
  const [loadingMore, setLoadingMore] = useState(false);

  const query = useQuery<import("@/lib/gno/views").RecentEvents>({
    queryKey: ["events-window", windowCount],
    queryFn: async () => (await views()).fetchRecentEventsLive(windowCount),
    staleTime: 15_000,
    refetchInterval: LIVE_REFETCH_INTERVAL_MS,
    placeholderData: keepPreviousData,
  });

  const totalKnown = query.data?.totalKnown ?? null;
  const complete =
    totalKnown === null ? false : windowCount >= totalKnown;

  const loadMore = useCallback(async () => {
    if (loadingMore) return;
    const next = windowCount + EVENT_WINDOW_STEP;
    if (totalKnown !== null && windowCount >= totalKnown) return;
    setLoadingMore(true);
    try {
      /* Prime the next window's cache entry first so the swap below is
         instant; a failure here leaves the current window untouched. */
      await qc.fetchQuery({
        queryKey: ["events-window", next],
        queryFn: async () => (await views()).fetchRecentEventsLive(next),
        staleTime: 15_000,
      });
      setWindowCount(next);
    } catch {
      /* The deeper window could not be read; keep what is loaded - the
         next Show More click (or the 20s poll) retries. */
    } finally {
      setLoadingMore(false);
    }
  }, [qc, windowCount, loadingMore, totalKnown]);

  return {
    events: query.data?.events ?? [],
    totalKnown,
    complete,
    isLoading: query.isLoading,
    isError: query.isError && !query.data,
    error: query.error,
    refetch: () => void query.refetch(),
    loadMore,
    loadingMore,
  };
}

/** Preview-mode backing of DiscoveryWindow: the small labeled sample
 * dataset is served whole (it already fits one screen) and Show More
 * never needs to grow anything. */
function usePreviewDiscoveryWindow(): DiscoveryWindow {
  const query = useQuery<EventInfo[]>({
    queryKey: ["preview-events"],
    queryFn: async () => {
      const { previewEvents } = await import("@/lib/preview/previewData");
      return previewEvents();
    },
    staleTime: 30_000,
  });
  const events = query.data ?? [];
  return {
    events: [...events].sort((a, b) => b.id - a.id),
    totalKnown: events.length,
    complete: true,
    isLoading: query.isLoading,
    isError: query.isError,
    error: query.error,
    refetch: () => void query.refetch(),
    loadMore: async () => {},
    loadingMore: false,
  };
}

/**
 * Preview-aware windowed discovery for Home and Explore: the newest
 * slice of the realm's events with on-demand window growth (efficient
 * pagination - the entire history is never fetched up front), or the
 * labeled sample dataset when Preview mode is on.
 */
export function useDiscoveryWindow(
  initialCount = EVENT_WINDOW_INITIAL,
): DiscoveryWindow {
  const { preview } = usePreviewMode();
  const live = useLiveDiscoveryWindow(initialCount);
  const previewWin = usePreviewDiscoveryWindow();
  return preview ? previewWin : live;
}

/**
 * Five-at-a-time Show More pagination over one filtered event list.
 *
 * - starts at EVENT_PAGE_SIZE (5) shown,
 * - each showMore() reveals the next 5, never repeating an event
 *   (it slices a stable, deduplicated list),
 * - `hasMore` is true while the filtered list has undisplayed events
 *   OR deeper history could still match (window not complete),
 * - `grow()` fetches the deeper discovery window when the filtered
 *   list is exhausted but the history is not fully loaded - Show More
 *   shows its loading state while that runs,
 * - `resetKey` resets the position when the filter or search changes
 *   (a deliberate user action - the position is never reset by
 *   background refetches or window growth).
 */
export function useShowMoreEvents(
  filtered: readonly EventInfo[],
  window: Pick<DiscoveryWindow, "complete" | "loadMore" | "loadingMore">,
  resetKey?: string | number,
) {
  const [shownCount, setShownCount] = useState(EVENT_PAGE_SIZE);
  const lastReset = useRef(resetKey);
  if (resetKey !== undefined && lastReset.current !== resetKey) {
    lastReset.current = resetKey;
    setShownCount(EVENT_PAGE_SIZE);
  }

  const list = useMemo(
    () =>
      Array.from(
        new Map(filtered.map((e) => [e.id, e])).values(),
      ).slice(0, shownCount),
    [filtered, shownCount],
  );

  const exhaustedInWindow =
    filtered.length === 0 || filtered.length <= shownCount;

  const showMore = useCallback(async () => {
    if (!exhaustedInWindow) {
      /* More matches already loaded: reveal the next five. */
      setShownCount((c) => c + EVENT_PAGE_SIZE);
      return;
    }
    if (!window.complete) {
      /* Filtered list exhausted but history may hold more matches:
         grow the discovery window first (with a loading state), then
         reveal five. */
      await window.loadMore();
      setShownCount((c) => c + EVENT_PAGE_SIZE);
    }
  }, [exhaustedInWindow, window]);

  const hasMore = !exhaustedInWindow || !window.complete;

  return {
    shown: list,
    shownCount,
    hasMore,
    showMore,
    loadingMore: window.loadingMore,
  };
}
