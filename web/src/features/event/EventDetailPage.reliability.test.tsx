import { fireEvent, render, screen } from "@testing-library/react";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { MemoryRouter, Route, Routes } from "react-router-dom";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { EventDetailPage } from "@/features/event/EventDetailPage";
import { ToastProvider } from "@/components/ui/Toast";
import { PreviewProvider } from "@/lib/preview/PreviewProvider";
import type { EventInfo } from "@/lib/types";
import { EventStatus, EventOutcome } from "@/lib/gno/constants";

/**
 * Event detail reliability: failed reads offer Retry (never an endless
 * skeleton), invalid route ids are rejected up front, the venue shows a
 * Google Maps preview + directions link, and an ended-but-unsettled
 * event is described honestly.
 */

const GUEST = "g1" + "b".repeat(38);
vi.mock("@/lib/wallet/WalletProvider", () => ({
  useApp: () => ({ wallet: { status: "connected" as const, address: GUEST } }),
}));

vi.mock("@/hooks/useMutations", () => ({
  useReserve: () => ({ isPending: false, mutate: vi.fn() }),
  useAcceptTransfer: () => ({ isPending: false, mutate: vi.fn() }),
  useOfferTransfer: () => ({ isPending: false, mutate: vi.fn() }),
  useRevokeTransferOffer: () => ({ isPending: false, mutate: vi.fn() }),
  looksLikeAddress: (a: string) => /^g1[a-z0-9]{38}$/.test(a),
}));

const NOW = Math.floor(Date.now() / 1000);
const event = (over: Partial<EventInfo>): EventInfo => ({
  id: 12,
  name: "Kano Meetup",
  description: "desc",
  organizer: "g1" + "a".repeat(38),
  eventTime: NOW + 86_400,
  location: "Bayero University Kano, Gwarzo Rd, Kano 7006, Nigeria",
  onlineDetails: "",
  depositUgnot: 5_000_000,
  capacity: 20,
  reservedCount: 5,
  attendeesCount: 0,
  reservationCutoff: NOW + 43_200,
  checkInOpen: NOW + 86_400 - 3_600,
  endTime: NOW + 90_000,
  policy: 1,
  beneficiary: "",
  bondUgnot: 0,
  status: EventStatus.Open,
  outcome: EventOutcome.None,
  locked: true,
  ...over,
});

let eventQuery: {
  data: EventInfo | undefined;
  isLoading: boolean;
  isError: boolean;
  error: Error | null;
  refetch: ReturnType<typeof vi.fn>;
};
let spots: unknown[] = [];
vi.mock("@/hooks/useEvents", () => ({
  useEvent: () => eventQuery,
  useMySpots: () => ({ pairs: spots }),
  useIncomingOffer: () => ({ data: null }),
}));

function ui(path: string) {
  return (
    <PreviewProvider>
      <ToastProvider>
        <QueryClientProvider client={new QueryClient()}>
          <MemoryRouter initialEntries={[path]}>
            <Routes>
              <Route path="/app/events/:eventId" element={<EventDetailPage />} />
            </Routes>
          </MemoryRouter>
        </QueryClientProvider>
      </ToastProvider>
    </PreviewProvider>
  );
}

beforeEach(() => {
  spots = [];
  eventQuery = {
    data: event({}),
    isLoading: false,
    isError: false,
    error: null,
    refetch: vi.fn(),
  };
});

describe("EventDetailPage reliability", () => {
  it("offers Retry when the event read fails - never an endless skeleton", () => {
    eventQuery.data = undefined;
    eventQuery.isError = true;
    eventQuery.error = new Error("aborted: The operation was aborted");

    render(ui("/app/events/12"));

    expect(screen.getByText(/this event could not be loaded/i)).toBeInTheDocument();
    const retry = screen.getByRole("button", { name: "Retry" });
    fireEvent.click(retry);
    expect(eventQuery.refetch).toHaveBeenCalledTimes(1);
  });

  it("rejects an invalid event id up front (no undefined route fetch)", () => {
    render(ui("/app/events/NaN"));
    expect(screen.getByText(/invalid event address/i)).toBeInTheDocument();
  });

  it("shows a not-found state for an unknown-but-valid id", () => {
    eventQuery.data = undefined;
    eventQuery.isError = false;
    render(ui("/app/events/999"));
    expect(screen.getByText(/event not found/i)).toBeInTheDocument();
  });

  it("renders a Google Maps preview and a directions link for the venue", () => {
    render(ui("/app/events/12"));

    const map = screen.getByTitle(/map preview: bayero university/i);
    expect(map).toHaveAttribute(
      "src",
      `https://maps.google.com/maps?q=${encodeURIComponent(
        "Bayero University Kano, Gwarzo Rd, Kano 7006, Nigeria",
      )}&output=embed`,
    );

    const directions = screen.getByRole("link", { name: /get directions/i });
    expect(directions).toHaveAttribute(
      "href",
      `https://www.google.com/maps/search/?api=1&query=${encodeURIComponent(
        "Bayero University Kano, Gwarzo Rd, Kano 7006, Nigeria",
      )}`,
    );
  });

  it("describes an ended-but-unsettled event as awaiting settlement, never settled", () => {
    eventQuery.data = event({
      status: EventStatus.Open,
      endTime: NOW - 3_600,
      reservationCutoff: NOW - 86_400,
    });
    render(ui("/app/events/12"));

    expect(screen.getByText(/awaiting settlement/i)).toBeInTheDocument();
    expect(screen.queryByText(/^settled/i)).not.toBeInTheDocument();
  });

  it("shows the settlement outcome for a settled event", () => {
    eventQuery.data = event({
      status: EventStatus.Settled,
      outcome: EventOutcome.Completed,
      attendeesCount: 3,
      endTime: NOW - 86_400,
      reservationCutoff: NOW - 172_800,
    });
    render(ui("/app/events/12"));

    expect(screen.getByText(/settled · 3 checked in/i)).toBeInTheDocument();
  });
});

describe("EventDetailPage during lifecycle transitions (no blanking)", () => {
  it("keeps the loaded event on screen when a background refresh fails - only a notice, never a blank page", () => {
    /* The reported bug: the event page went blank exactly when its
       scheduled time arrived (a focus/interval refetch hit a degraded
       RPC). Loaded data must survive the failed refetch. */
    eventQuery.data = event({ status: EventStatus.CheckInActive });
    eventQuery.isError = true;
    eventQuery.error = new Error("The operation was aborted due to timeout");

    render(ui("/app/events/12"));

    /* the content is still there... */
    expect(screen.getByText("Kano Meetup")).toBeInTheDocument();
    expect(screen.getByText(/check-in is live/i)).toBeInTheDocument();
    /* ...with the honest stale notice, */
    expect(screen.getByText(/live refresh paused/i)).toBeInTheDocument();
    const retry = screen.getByRole("button", { name: "Retry" });
    fireEvent.click(retry);
    expect(eventQuery.refetch).toHaveBeenCalled();
  });

  it("shows the check-in interface for an active reservation once the contract activates check-in", () => {
    eventQuery.data = event({ status: EventStatus.CheckInActive });
    spots = [
      {
        reservation: {
          eventId: 12,
          state: 1 /* ReservationState.Active */,
          depositUgnot: 5_000_000,
          holder: GUEST,
          createdAt: 1,
        },
        event: event({ status: EventStatus.CheckInActive }),
      },
    ];
    render(ui("/app/events/12"));

    expect(screen.getByText(/check-in is live/i)).toBeInTheDocument();
    expect(screen.getByText(/scan the event qr/i)).toBeInTheDocument();
    expect(
      screen.getByRole("button", { name: /scan to check in/i }),
    ).toBeInTheDocument();
  });
});
