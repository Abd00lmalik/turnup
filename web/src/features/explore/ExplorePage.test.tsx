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
 * live mode. Phase 3: the list pages FIVE events at a time with Show
 * More (filters and search always compose with the pagination), and
 * within a category the most recent events come first.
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

/* Eight open events for the pagination behaviors. */
const manyOpen = Array.from({ length: 8 }, (_, i) =>
  base({ id: 10 + i, name: `Open #${10 + i}` }),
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

let win: WindowState;

vi.mock("@/hooks/useEvents", async (importOriginal) => {
  const actual = await importOriginal<
    typeof import("@/hooks/useEvents")
  >();
  return {
    ...actual,
    /* the real useShowMoreEvents hook is kept: the five-at-a-time
       pagination is under test, not mocked away */
    useDiscoveryWindow: () => win,
  };
});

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

function setWindow(events: EventInfo[], extra: Partial<WindowState> = {}) {
  win = {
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

describe("Explore discovery categories (live)", () => {
  it("shows accepting and full events under Open; past-cutoff ones are badged as closed, never presented as accepting", () => {
    setWindow([accepting, full, cutoffClosed, checkinLive, awaitingSettlement, settled]);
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
    setWindow([accepting, checkinLive, settled]);
    render(ui());

    fireEvent.click(screen.getByRole("button", { name: "Check-in live" }));
    expect(screen.getByText("Live Jam")).toBeInTheDocument();
    expect(screen.queryByText("Accepting Meetup")).not.toBeInTheDocument();
  });

  it("shows ended events - including awaiting settlement - under Ended, settled ones as settled", () => {
    setWindow([awaitingSettlement, settled, accepting]);
    render(ui());

    fireEvent.click(screen.getByRole("button", { name: "Ended" }));
    expect(screen.getByText("Awaiting Workshop")).toBeInTheDocument();
    expect(screen.getByText("Settled Picnic")).toBeInTheDocument();
  });

  it("shows a proper empty state for an empty Open category (no endless skeleton)", () => {
    setWindow([]);
    render(ui());

    expect(screen.getByText(/no open events/i)).toBeInTheDocument();
  });

  it("shows an error state with Retry when the RPC fails - never sample data", () => {
    setWindow([], { isError: true, error: new Error("The request timed out") });
    render(ui());

    expect(screen.getByText(/the chain could not be read/i)).toBeInTheDocument();
    const retry = screen.getByRole("button", { name: "Retry" });
    fireEvent.click(retry);
    expect(win.refetch).toHaveBeenCalled();
    expect(screen.queryByText(/\[Sample\]/i)).not.toBeInTheDocument();
  });
});

describe("Explore pagination (five at a time, filters + search compose)", () => {
  /** Match a <p> whose full textContent matches (spans break the
   * default direct-text-node matcher). */
  const countLine = (re: RegExp) =>
    screen.getByText(
      (_, el) =>
        el instanceof HTMLElement &&
        el.tagName === "P" &&
        re.test(el.textContent ?? ""),
    );

  it("shows only the five most recent open events initially, newest first", () => {
    setWindow(manyOpen);
    render(ui());

    /* Newest first: Open #17 leads; the three oldest are not shown. */
    for (const id of [13, 14, 15, 16, 17]) {
      expect(screen.getByText(`Open #${id}`)).toBeInTheDocument();
    }
    expect(screen.queryByText("Open #12")).not.toBeInTheDocument();
    expect(screen.queryByText("Open #10")).not.toBeInTheDocument();

    expect(countLine(/showing 5 of 8/i)).toBeInTheDocument();
  });

  it("Show More reveals the next five without repeats, then hides when exhausted", () => {
    setWindow(manyOpen);
    render(ui());

    fireEvent.click(screen.getByRole("button", { name: /show more/i }));
    /* all eight visible now, each exactly once */
    for (const e of manyOpen) {
      expect(screen.getAllByText(e.name).length).toBe(1);
    }
    /* history fully loaded and everything shown: the button hides */
    expect(
      screen.queryByRole("button", { name: /show more/i }),
    ).not.toBeInTheDocument();
  });

  it("grows the discovery window when the filtered list is exhausted but history is deeper", async () => {
    const deeper = vi.fn(async () => {});
    setWindow(manyOpen.slice(0, 5), {
      totalKnown: 8,
      complete: false,
      loadMore: deeper,
    });
    render(ui());

    /* five matches loaded, more history may hold more matches */
    fireEvent.click(screen.getByRole("button", { name: /show more/i }));
    await vi.waitFor(() => expect(deeper).toHaveBeenCalledTimes(1));
  });

  it("resets the position when the filter changes, not on new data", () => {
    setWindow([accepting, checkinLive]);
    render(ui());

    fireEvent.click(screen.getByRole("button", { name: "Check-in live" }));
    expect(screen.getByText("Live Jam")).toBeInTheDocument();
    /* the count line reflects the fresh filter, not a leftover position */
    expect(countLine(/showing 1 of 1/i)).toBeInTheDocument();
  });

  it("search composes with the filter and pagination", () => {
    setWindow(manyOpen);
    render(ui());

    const search = screen.getByLabelText(/search events/i);
    fireEvent.change(search, { target: { value: "Open #17" } });

    /* exactly the matching event, no Show More needed */
    expect(screen.getByText("Open #17")).toBeInTheDocument();
    expect(screen.queryByText("Open #16")).not.toBeInTheDocument();
    expect(
      screen.queryByRole("button", { name: /show more/i }),
    ).not.toBeInTheDocument();
  });
});

describe("Explore preview mode (labeled, separate)", () => {
  it("shows the sample dataset only after the user turns preview mode on", async () => {
    window.localStorage.setItem("turnup:preview-mode", "1");
    const { previewEvents } = await import("@/lib/preview/previewData");
    setWindow(previewEvents());
    render(ui());

    expect(screen.getByText(/sample events \(preview mode\)/i)).toBeInTheDocument();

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
    setWindow([accepting]);
    render(ui());

    expect(screen.queryByText(/\[Sample\]/i)).not.toBeInTheDocument();
  });
});
