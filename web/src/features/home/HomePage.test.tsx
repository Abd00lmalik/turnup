import { fireEvent, render, screen } from "@testing-library/react";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { MemoryRouter } from "react-router-dom";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { HomePage } from "@/features/home/HomePage";
import { PreviewProvider } from "@/lib/preview/PreviewProvider";
import type { EventInfo } from "@/lib/types";
import { EventStatus, EventOutcome } from "@/lib/gno/constants";

/**
 * Home reliability: "What's on" renders a DISTINCT state for every
 * discovery outcome - initial loading, loaded, empty, error + retry.
 * No path may leave an endless skeleton, and a failed read never shows
 * sample data.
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

function ui() {
  const qc = new QueryClient({ defaultOptions: { queries: { retry: false } } });
  return (
    <PreviewProvider>
      <QueryClientProvider client={qc}>
        <MemoryRouter initialEntries={["/app/home"]}>
          <HomePage />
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

describe("HomePage What's on states", () => {
  it("shows the loading skeleton only while genuinely loading", () => {
    discovery.isLoading = true;
    render(ui());
    /* the skeleton section is present, and no content/empty/error text */
    expect(screen.getByText("What's on")).toBeInTheDocument();
    expect(screen.queryByText(/no open events/i)).not.toBeInTheDocument();
  });

  it("shows loaded events with the accepting count", () => {
    discovery.data = [openEvent];
    render(ui());
    expect(screen.getByText("Open Meetup")).toBeInTheDocument();
    /* the accepting count line (number + text in separate spans) */
    expect(
      screen.getByText(/accepting reservations right now/i),
    ).toBeInTheDocument();
  });

  it("shows a proper empty state when nothing is on (never an endless skeleton)", () => {
    discovery.data = [];
    render(ui());
    expect(screen.getByText(/no open events right now/i)).toBeInTheDocument();
  });

  it("shows an error state with Retry when the chain read fails - and recovers", () => {
    discovery.isError = true;
    discovery.error = new Error("aborted: The request timed out");
    render(ui());

    expect(
      screen.getByText(/could not reach the chain/i),
    ).toBeInTheDocument();
    expect(
      screen.getByText(/did not answer in time/i),
    ).toBeInTheDocument();

    /* the retry button re-runs the discovery read */
    fireEvent.click(screen.getByRole("button", { name: "Retry" }));
    expect(discovery.refetch).toHaveBeenCalledTimes(1);

    /* sample data never leaks into the live error state */
    expect(screen.queryByText(/\[Sample\]/i)).not.toBeInTheDocument();
  });
});
