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
 * discovery outcome - initial loading, loaded (priority + pagination),
 * empty, error + retry. No path may leave an endless skeleton.
 *
 * Priority contract (Phase 3): open events beat check-in-live events
 * beat ended events; within the winning category the most recent events
 * come first; the list shows five at a time with Show More.
 *
 * Owner-approved rule (2026-12-13, refined by Phase 3): the labeled
 * sample events appear ONLY when the realm has no real events at all
 * (or they cannot be read) - any real event in the winning priority
 * category replaces them.
 */

const HOUR = 3_600;
const NOW = Math.floor(Date.now() / 1000);

/* Wallet context: disconnected is enough for the discovery states. */
vi.mock("@/lib/wallet/WalletProvider", () => ({
  useApp: () => ({ wallet: { status: "disconnected" as const } }),
}));

function makeEvent(overrides: Partial<EventInfo>): EventInfo {
  return {
    id: 1,
    name: `Event ${overrides.id ?? 1}`,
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
    ...overrides,
  };
}

const openEvent = makeEvent({ id: 1, name: "Open Meetup" });
const checkinEvent = makeEvent({
  id: 2,
  name: "Live Now Talk",
  status: EventStatus.CheckInActive,
});
const endedEvent = makeEvent({
  id: 3,
  name: "Past Picnic",
  status: EventStatus.Settled,
  outcome: EventOutcome.Completed,
  endTime: NOW - HOUR,
  eventTime: NOW - 3 * HOUR,
});

/* Eight open events to exercise the five-at-a-time pagination. */
const manyOpen = Array.from({ length: 8 }, (_, i) =>
  makeEvent({ id: 10 + i, name: `Open #${10 + i}` }),
);

type WindowState = {
  events: EventInfo[];
  totalKnown: number | null;
  complete: boolean;
  isLoading: boolean;
  isError: boolean;
  error: unknown;
  refetch: ReturnType<typeof vi.fn>;
  loadMore: ReturnType<typeof vi.fn>;
  loadingMore: boolean;
};

let window_: WindowState;

vi.mock("@/hooks/useEvents", async (importOriginal) => {
  const actual = await importOriginal<
    typeof import("@/hooks/useEvents")
  >();
  return {
    ...actual,
    /* the real useShowMoreEvents hook is kept: pagination behavior is
       under test, not mocked away */
    useDiscoveryWindow: () => window_,
    useMySpots: () => ({ pairs: [], isLoading: false, error: null }),
  };
});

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

function setWindow(events: EventInfo[], extra: Partial<WindowState> = {}) {
  window_ = {
    events,
    totalKnown: events.length,
    complete: true,
    isLoading: false,
    isError: false,
    error: null,
    refetch: vi.fn(),
    loadMore: vi.fn(async () => {}),
    loadingMore: false,
    ...extra,
  };
}

beforeEach(() => {
  setWindow([]);
  window.localStorage.removeItem("turnup:preview-mode");
});

afterEach(() => {
  window.localStorage.removeItem("turnup:preview-mode");
  delete document.documentElement.dataset.preview;
});

describe("HomePage What's on states", () => {
  it("shows the loading skeleton only while genuinely loading", () => {
    setWindow([], { isLoading: true, totalKnown: null });
    render(ui());
    expect(screen.getByText("What's on")).toBeInTheDocument();
    expect(screen.queryByText(/no events yet/i)).not.toBeInTheDocument();
  });

  it("shows loaded open events with the accepting count - and never samples", () => {
    setWindow([openEvent]);
    render(ui());
    expect(screen.getByText("Open Meetup")).toBeInTheDocument();
    expect(
      screen.getByText(/accepting reservations right now/i),
    ).toBeInTheDocument();
    expect(screen.queryByText(/\[Sample\]/i)).not.toBeInTheDocument();
    expect(screen.queryByText(/not on the/i)).not.toBeInTheDocument();
  });

  it("prioritizes open events over ended ones (old ended events never lead)", () => {
    /* Newest by ID: ended id 3 would beat open id 1 on recency - but the
       open event wins on category priority. */
    setWindow([endedEvent, openEvent]);
    render(ui());

    expect(screen.getByText("Open Meetup")).toBeInTheDocument();
    expect(screen.queryByText("Past Picnic")).not.toBeInTheDocument();
    expect(screen.getByText(/open events, newest first/i)).toBeInTheDocument();
  });

  it("falls back to check-in-live events when nothing is open", () => {
    setWindow([endedEvent, checkinEvent]);
    render(ui());

    expect(screen.getByText("Live Now Talk")).toBeInTheDocument();
    expect(screen.queryByText("Past Picnic")).not.toBeInTheDocument();
    expect(
      screen.getByText(/check-in is live at these events/i),
    ).toBeInTheDocument();
  });

  it("falls back to the most recent ended events when nothing is open or live", () => {
    setWindow([endedEvent]);
    render(ui());

    expect(screen.getByText("Past Picnic")).toBeInTheDocument();
    expect(
      screen.getByText(/the most recent events - all in the past/i),
    ).toBeInTheDocument();
  });

  it("pages five events at a time via Show More without repeats", async () => {
    setWindow(manyOpen);
    render(ui());

    /* Five newest of the eight, newest first */
    const names = manyOpen
      .slice()
      .reverse()
      .slice(0, 5)
      .map((e) => e.name);
    for (const name of names) {
      expect(screen.getByText(name)).toBeInTheDocument();
    }
    expect(screen.queryByText("Open #10")).not.toBeInTheDocument();
    expect(
      screen.getByRole("button", { name: /show more/i }),
    ).toBeInTheDocument();

    fireEvent.click(screen.getByRole("button", { name: /show more/i }));

    /* Ten total now (all eight) - every event appears exactly once */
    for (const e of manyOpen) {
      const occurrences = screen
        .getAllByText(e.name)
        .filter((el) => el.tagName !== "SCRIPT");
      expect(occurrences.length).toBe(1);
    }
    /* everything is displayed: the button hides */
    expect(
      screen.queryByRole("button", { name: /show more/i }),
    ).not.toBeInTheDocument();
  });

  it("grows the discovery window when Show More needs deeper history", async () => {
    /* Five matches loaded, history not yet fully loaded: Show More must
       grow the window (with its loading state) and then reveal five. */
    const loaded = manyOpen.slice(0, 5);
    setWindow(loaded, {
      totalKnown: 8,
      complete: false,
      loadMore: vi.fn(async () => {}),
    });
    render(ui());

    const button = screen.getByRole("button", { name: /show more/i });
    fireEvent.click(button);
    await vi.waitFor(() => {
      expect(window_.loadMore).toHaveBeenCalledTimes(1);
    });
  });

  it("shows the labeled sample events when the realm has nothing (never a dead landing)", () => {
    setWindow([], { totalKnown: 0 });
    render(ui());

    expect(screen.getByText(/no events yet/i)).toBeInTheDocument();
    expect(
      screen.getByText(/\[Sample\] Gno Builders Meetup/i),
    ).toBeInTheDocument();
    expect(
      screen.getByText(/sample events - not on the blockchain/i),
    ).toBeInTheDocument();
    expect(
      screen.queryByText(/\[Sample\] Settled Picnic/i),
    ).not.toBeInTheDocument();
  });

  it("keeps the honest error card with Retry when the chain read fails - plus labeled samples", () => {
    setWindow([], {
      isError: true,
      error: new Error("aborted: The request timed out"),
      totalKnown: null,
    });
    render(ui());

    expect(
      screen.getByText(/could not reach the chain/i),
    ).toBeInTheDocument();
    expect(
      screen.getByText(/did not answer in time/i),
    ).toBeInTheDocument();
    expect(
      screen.getByText(/keeps retrying every 20 seconds/i),
    ).toBeInTheDocument();
    expect(
      screen.getByText(/\[Sample\] Gno Builders Meetup/i),
    ).toBeInTheDocument();
    expect(
      screen.getByText(/sample events - not on the blockchain/i),
    ).toBeInTheDocument();

    fireEvent.click(screen.getByRole("button", { name: "Retry" }));
    expect(window_.refetch).toHaveBeenCalledTimes(1);
  });

  it("opens a sample in Preview mode when its card is tapped", () => {
    setWindow([], { totalKnown: 0 });
    render(ui());

    expect(document.documentElement.dataset.preview).toBeUndefined();

    fireEvent.click(
      screen.getByRole("button", {
        name: /open sample event: \[sample\] gno builders meetup/i,
      }),
    );

    expect(window.localStorage.getItem("turnup:preview-mode")).toBe("1");
    expect(document.documentElement.dataset.preview).toBe("1");
    expect(screen.getByText(/event detail 901/i)).toBeInTheDocument();
  });
});
