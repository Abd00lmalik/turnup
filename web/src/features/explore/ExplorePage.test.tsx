import { fireEvent, render, screen } from "@testing-library/react";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { MemoryRouter } from "react-router-dom";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { ExplorePage } from "@/features/explore/ExplorePage";
import { PreviewProvider } from "@/lib/preview/PreviewProvider";
import type { EventInfo } from "@/lib/types";
import { EventStatus, EventOutcome } from "@/lib/gno/constants";

/**
 * Discovery on Explore: the three categories are computed from the
 * contract state + schedule; every section has distinct loading /
 * loaded / empty / error+retry states; no sample data ever appears in
 * live mode.
 */

const ORG = "g1" + "a".repeat(38);
const HOUR = 3_600;
const NOW = Math.floor(Date.now() / 1000);

const base = (overrides: Partial<EventInfo>): EventInfo => ({
  id: 1,
  name: "Event",
  description: "",
  organizer: ORG,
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
  ...overrides,
});

const accepting = base({ id: 1, name: "Accepting Meetup" });
const full = base({
  id: 2,
  name: "Full Sprint",
  capacity: 5,
  reservedCount: 5,
});
const cutoffClosed = base({
  id: 3,
  name: "Closed Cutoff",
  reservationCutoff: NOW - HOUR,
});
const checkinLive = base({
  id: 4,
  name: "Live Jam",
  status: EventStatus.CheckInActive,
  reservationCutoff: NOW - 2 * HOUR,
});
const awaitingSettlement = base({
  id: 5,
  name: "Awaiting Workshop",
  status: EventStatus.Open,
  endTime: NOW - HOUR,
  reservationCutoff: NOW - 3 * HOUR,
});
const settled = base({
  id: 6,
  name: "Settled Picnic",
  status: EventStatus.Settled,
  outcome: EventOutcome.Completed,
  attendeesCount: 4,
  reservedCount: 4,
  endTime: NOW - 2 * 86_400,
  reservationCutoff: NOW - 3 * 86_400,
});

/* The discovery hook is the page-facing surface; live data only. */
let discovery: {
  data: EventInfo[] | undefined;
  isLoading: boolean;
  isError: boolean;
  error: Error | null;
  refetch: ReturnType<typeof vi.fn>;
};
vi.mock("@/hooks/useEvents", () => ({
  useDiscovery: () => discovery,
}));

function ui() {
  const qc = new QueryClient({ defaultOptions: { queries: { retry: false } } });
  return (
    <PreviewProvider>
      <QueryClientProvider client={qc}>
        <MemoryRouter initialEntries={["/app/explore"]}>
          <ExplorePage />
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
});

describe("Explore discovery categories (live)", () => {
  it("shows accepting and full events under Open; past-cutoff ones are badged as closed, never presented as accepting", () => {
    discovery.data = [accepting, full, cutoffClosed, checkinLive, awaitingSettlement, settled];
    render(ui());

    expect(screen.getByText("Accepting Meetup")).toBeInTheDocument();
    expect(screen.getByText("Full Sprint")).toBeInTheDocument();
    expect(screen.getByText(/Full · transfers may still move spots/i)).toBeInTheDocument();

    /* A cutoff-passed open event stays in the open phase but is clearly
       badged - it must not read as accepting reservations. */
    expect(screen.getByText("Closed Cutoff")).toBeInTheDocument();
    expect(
      screen.getByText(/Reservations closed · awaiting the event/i),
    ).toBeInTheDocument();

    /* Other categories never leak into the Open tab. */
    expect(screen.queryByText("Live Jam")).not.toBeInTheDocument();
    expect(screen.queryByText("Awaiting Workshop")).not.toBeInTheDocument();
    expect(screen.queryByText("Settled Picnic")).not.toBeInTheDocument();
  });

  it("shows check-in-live events under Check-in live", () => {
    discovery.data = [accepting, checkinLive, settled];
    render(ui());

    fireEvent.click(screen.getByRole("button", { name: "Check-in live" }));
    expect(screen.getByText("Live Jam")).toBeInTheDocument();
    expect(screen.queryByText("Accepting Meetup")).not.toBeInTheDocument();
  });

  it("shows ended events - including awaiting settlement - under Ended, settled ones as settled", () => {
    discovery.data = [awaitingSettlement, settled, accepting];
    render(ui());

    fireEvent.click(screen.getByRole("button", { name: "Ended" }));
    expect(screen.getByText("Awaiting Workshop")).toBeInTheDocument();
    expect(screen.getByText("Settled Picnic")).toBeInTheDocument();
  });

  it("shows a proper empty state for an empty Open category (no endless skeleton)", () => {
    discovery.data = [];
    render(ui());

    expect(screen.getByText(/no open events/i)).toBeInTheDocument();
  });

  it("shows an error state with Retry when the RPC fails - never sample data", () => {
    discovery.isError = true;
    discovery.error = new Error("The request timed out");
    render(ui());

    expect(screen.getByText(/the chain could not be read/i)).toBeInTheDocument();
    const retry = screen.getByRole("button", { name: "Retry" });
    fireEvent.click(retry);
    expect(discovery.refetch).toHaveBeenCalled();
    /* sample events never leak into the live error state */
    expect(screen.queryByText(/\[Sample\]/i)).not.toBeInTheDocument();
  });
});

describe("Explore preview mode (labeled, separate)", () => {
  it("shows the sample dataset only after the user turns preview mode on", async () => {
    /* Preview mode is opt-in; turning it on (the Profile toggle) is
       simulated by the stored preference the provider reads. */
    window.localStorage.setItem("turnup:preview-mode", "1");
    const { previewEvents } = await import("@/lib/preview/previewData");
    discovery.data = previewEvents();
    render(ui());

    /* the page states it is preview data */
    expect(screen.getByText(/sample events \(preview mode\)/i)).toBeInTheDocument();

    /* every category is exercisable from the sample set */
    fireEvent.click(screen.getByRole("button", { name: "Check-in live" }));
    expect(screen.getByText(/\[Sample\] Testnet Game Jam/i)).toBeInTheDocument();
    fireEvent.click(screen.getByRole("button", { name: "Ended" }));
    expect(screen.getByText(/\[Sample\] Yesterday Workshop/i)).toBeInTheDocument();
    expect(screen.getByText(/\[Sample\] Settled Picnic/i)).toBeInTheDocument();
    window.localStorage.removeItem("turnup:preview-mode");
  });
});

describe("no demo data in live mode", () => {
  it("live data never contains sample events", () => {
    discovery.data = [accepting];
    render(ui());

    expect(screen.queryByText(/\[Sample\]/i)).not.toBeInTheDocument();
  });
});
