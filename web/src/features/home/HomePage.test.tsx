import { fireEvent, render, screen } from "@testing-library/react";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { MemoryRouter, Route, Routes, useParams } from "react-router-dom";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { HomePage } from "@/features/home/HomePage";
import { PreviewProvider } from "@/lib/preview/PreviewProvider";
import type { EventInfo } from "@/lib/types";
import { EventStatus, EventOutcome } from "@/lib/gno/constants";

/**
 * Home reliability: "What's on" renders a DISTINCT state for every
 * discovery outcome - initial loading, loaded, empty, error + retry.
 * No path may leave an endless skeleton.
 *
 * Owner-approved rule change (2026-12-13): the LANDING "What's on"
 * section shows the clearly-labeled sample events when there are no
 * real open events - both when the realm lists none and when Onyx is
 * unreachable. The samples are always labeled ("[Sample]" names plus
 * the "not on the blockchain" line), the honest error/empty state is
 * still shown beside them, and they never appear when real open
 * events exist.
 */

const HOUR = 3_600;
const NOW = Math.floor(Date.now() / 1000);

/* Wallet context: disconnected is enough for the discovery states. */
vi.mock("@/lib/wallet/WalletProvider", () => ({
  useApp: () => ({ wallet: { status: "disconnected" as const } }),
}));

const openEvent: EventInfo = {
  id: 1,
  name: "Open Meetup",
  description: "",
  organizer: "g1" + "a".repeat(38),
  eventTime: NOW + 7 * 86_400,
  location: "Kano",
  onlineDetails: "",
  depositUgnot: 5_000_000,
  capacity: 10,
  reservedCount: 1,
  attendeesCount: 0,
  reservationCutoff: NOW + 5 * 86_400,
  checkInOpen: NOW + 7 * 86_400 - HOUR,
  endTime: NOW + 7 * 86_400 + 4 * HOUR,
  policy: 1,
  beneficiary: "",
  bondUgnot: 0,
  status: EventStatus.Open,
  outcome: EventOutcome.None,
  locked: true,
};

let discovery: {
  data: EventInfo[] | undefined;
  isLoading: boolean;
  isError: boolean;
  error: Error | null;
  refetch: ReturnType<typeof vi.fn>;
};
vi.mock("@/hooks/useEvents", () => ({
  useDiscovery: () => discovery,
  useMySpots: () => ({ pairs: [], isLoading: false, error: null }),
}));

/** Marker component for the sample-detail route (navigation target). */
function EventDetailMarker() {
  const { eventId } = useParams();
  return <p>EVENT DETAIL {eventId}</p>;
}

function ui() {
  const qc = new QueryClient({ defaultOptions: { queries: { retry: false } } });
  return (
    <PreviewProvider>
      <QueryClientProvider client={qc}>
        <MemoryRouter initialEntries={["/app/home"]}>
          <Routes>
            <Route path="/app/home" element={<HomePage />} />
            <Route path="/app/events/:eventId" element={<EventDetailMarker />} />
          </Routes>
        </MemoryRouter>
      </QueryClientProvider>
    </PreviewProvider>
  );
}

beforeEach(() => {
  discovery = {
    data: undefined,
    isLoading: false,
    isError: false,
    error: null,
    refetch: vi.fn(),
  };
  window.localStorage.removeItem("turnup:preview-mode");
});

afterEach(() => {
  window.localStorage.removeItem("turnup:preview-mode");
  delete document.documentElement.dataset.preview;
});

describe("HomePage What's on states", () => {
  it("shows the loading skeleton only while genuinely loading", () => {
    discovery.isLoading = true;
    render(ui());
    /* the skeleton section is present, and no content/empty/error text */
    expect(screen.getByText("What's on")).toBeInTheDocument();
    expect(screen.queryByText(/no open events/i)).not.toBeInTheDocument();
  });

  it("shows loaded events with the accepting count - and never samples", () => {
    discovery.data = [openEvent];
    render(ui());
    expect(screen.getByText("Open Meetup")).toBeInTheDocument();
    /* the accepting count line (number + text in separate spans) */
    expect(
      screen.getByText(/accepting reservations right now/i),
    ).toBeInTheDocument();
    /* real open events exist: the sample grid must NOT appear */
    expect(screen.queryByText(/\[Sample\]/i)).not.toBeInTheDocument();
    expect(
      screen.queryByText(/not on the/i),
    ).not.toBeInTheDocument();
  });

  it("shows the labeled sample events when nothing is open (never a dead landing)", () => {
    discovery.data = [];
    render(ui());

    /* honest empty state + the clearly labeled sample grid */
    expect(screen.getByText(/no open events right now/i)).toBeInTheDocument();
    expect(
      screen.getByText(/\[Sample\] Gno Builders Meetup/i),
    ).toBeInTheDocument();
    expect(
      screen.getByText(/sample events - not on the blockchain/i),
    ).toBeInTheDocument();
    /* only the open/check-in samples - no ended/settled/cancelled ones */
    expect(
      screen.queryByText(/\[Sample\] Settled Picnic/i),
    ).not.toBeInTheDocument();
    expect(
      screen.queryByText(/\[Sample\] Cancelled Talk/i),
    ).not.toBeInTheDocument();
  });

  it("keeps the honest error card with Retry when the chain read fails - plus labeled samples", () => {
    discovery.isError = true;
    discovery.error = new Error("aborted: The request timed out");
    render(ui());

    expect(
      screen.getByText(/could not reach the chain/i),
    ).toBeInTheDocument();
    expect(
      screen.getByText(/did not answer in time/i),
    ).toBeInTheDocument();
    /* the auto-retry reassurance line */
    expect(
      screen.getByText(/keeps retrying every 20 seconds/i),
    ).toBeInTheDocument();
    /* the samples are shown beside the error, clearly labeled */
    expect(
      screen.getByText(/\[Sample\] Gno Builders Meetup/i),
    ).toBeInTheDocument();
    expect(
      screen.getByText(/sample events - not on the blockchain/i),
    ).toBeInTheDocument();

    /* the retry button re-runs the discovery read */
    fireEvent.click(screen.getByRole("button", { name: "Retry" }));
    expect(discovery.refetch).toHaveBeenCalledTimes(1);
  });

  it("opens a sample in Preview mode when its card is tapped", () => {
    discovery.data = [];
    render(ui());

    expect(document.documentElement.dataset.preview).toBeUndefined();

    fireEvent.click(
      screen.getByRole("button", {
        name: /open sample event: \[sample\] gno builders meetup/i,
      }),
    );

    /* Preview mode turned on (storage + html flag) and navigation
       happened to the sample's detail page. */
    expect(window.localStorage.getItem("turnup:preview-mode")).toBe("1");
    expect(document.documentElement.dataset.preview).toBe("1");
    expect(screen.getByText(/event detail 901/i)).toBeInTheDocument();
  });
});
