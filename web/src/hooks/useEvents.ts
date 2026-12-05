import { useQuery } from "@tanstack/react-query";
import { useApp } from "@/lib/wallet/WalletProvider";
import {
  getDemoEvent,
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
      /* live — Phase 4E */
      throw new Error("Live data source not wired in this build yet.");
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
      throw new Error("Live data source not wired in this build yet.");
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
      throw new Error("Live data source not wired in this build yet.");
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
          .map((r) => ({
            reservation: r,
            event: events.data.find((e) => e.id === r.eventId),
          }))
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
