import { act, fireEvent, render, screen } from "@testing-library/react";
import { MemoryRouter, Route, Routes, useLocation } from "react-router-dom";
import { afterEach, describe, expect, it, vi } from "vitest";
import { EventPreview } from "@/features/landing/sections/EventPreview";

/**
 * The landing "What's on TurnUp" section is a STATIC showcase (owner-
 * approved rule change, 2026-12-13): it renders curated sample events
 * and NEVER reads the chain, so an Onyx outage can never affect the
 * marketing page. Rendering WITHOUT a QueryClientProvider is the
 * regression guard: any reintroduced useQuery would throw immediately.
 *
 * The section also rotates the full showcase in small carousel pages
 * (intro line "Hosted by people like you", arrows + dots, slow
 * auto-rotation that is disabled for reduced-motion users).
 */

function WhereAmI() {
  const loc = useLocation();
  return <p data-testid="where">AT {loc.pathname}</p>;
}

function ui() {
  /* Deliberately NO QueryClientProvider: the section must be
     provider-free and query-free. */
  return (
    <MemoryRouter initialEntries={["/"]}>
      <Routes>
        <Route path="/" element={<EventPreview />} />
        <Route path="/app/explore" element={<WhereAmI />} />
      </Routes>
    </MemoryRouter>
  );
}

afterEach(() => {
  vi.useRealTimers();
});

describe("landing EventPreview (static showcase)", () => {
  it("renders the sample events immediately - no loading, no chain error", () => {
    render(ui());

    /* Realistic sample events are on screen at first paint. */
    expect(
      screen.getByText(/Kano Developers Meetup - Building on Gno/i),
    ).toBeInTheDocument();
    expect(screen.getByText(/Lagos Founders Breakfast/i)).toBeInTheDocument();
    expect(
      screen.getByText(/Abuja Crypto Payments 101 Workshop/i),
    ).toBeInTheDocument();

    /* The section is plainly labeled as samples. */
    expect(screen.getByText(/sample events/i)).toBeInTheDocument();

    /* The old chain-read states are gone entirely. */
    expect(
      screen.queryByText(/Onyx is unreachable/i),
    ).not.toBeInTheDocument();
    expect(
      screen.queryByText(/Live · Onyx testnet/i),
    ).not.toBeInTheDocument();
  });

  it("carries the 'Hosted by people like you' intro line", () => {
    render(ui());
    expect(
      screen.getByText(/hosted by people like you/i),
    ).toBeInTheDocument();
    expect(screen.getByText(/actually showed up/i)).toBeInTheDocument();
  });

  it("never links the sample cards to an event page", () => {
    render(ui());
    /* Non-interactive visual cards: no anchors into /app/events/. */
    expect(
      document.querySelector('a[href^="/app/events/"]'),
    ).toBeNull();
  });

  it("sends 'Browse all events' to the app's real Explore page", () => {
    render(ui());
    fireEvent.click(screen.getByRole("button", { name: /browse all events/i }));
    expect(screen.getByTestId("where")).toHaveTextContent("AT /app/explore");
  });

  it("rotates to the remaining showcase events with the Next button", () => {
    render(ui());

    /* Page 1 of the rotation is on screen. */
    expect(
      screen.getByText(/Kano Developers Meetup - Building on Gno/i),
    ).toBeInTheDocument();

    fireEvent.click(
      screen.getByRole("button", { name: /next sample events/i }),
    );

    /* Page 2: the remaining three showcase events. */
    expect(
      screen.getByText(/Kano Board Game & Chess Night/i),
    ).toBeInTheDocument();
    expect(
      screen.getByText(/Port Harcourt Weekend Photowalk/i),
    ).toBeInTheDocument();
    expect(
      screen.getByText(/Ibadan Afrobeats Dance Class/i),
    ).toBeInTheDocument();

    /* Page 1 left the screen. */
    expect(
      screen.queryByText(/Kano Developers Meetup - Building on Gno/i),
    ).not.toBeInTheDocument();

    /* And back to page 1 via Previous (wraps around). */
    fireEvent.click(
      screen.getByRole("button", { name: /previous sample events/i }),
    );
    fireEvent.click(
      screen.getByRole("button", { name: /previous sample events/i }),
    );
    expect(
      screen.getByText(/Kano Board Game & Chess Night/i),
    ).toBeInTheDocument();
  });

  it("exposes one dot per carousel page with the current one marked", () => {
    render(ui());

    const dot1 = screen.getByRole("button", {
      name: /show sample events, page 1/i,
    });
    const dot2 = screen.getByRole("button", {
      name: /show sample events, page 2/i,
    });
    expect(dot1).toHaveAttribute("aria-current", "true");
    expect(dot2).not.toHaveAttribute("aria-current");

    fireEvent.click(dot2);
    expect(
      screen.getByText(/Kano Board Game & Chess Night/i),
    ).toBeInTheDocument();
    expect(dot2).toHaveAttribute("aria-current", "true");
    expect(dot1).not.toHaveAttribute("aria-current");
  });

  it("auto-rotates slowly without any interaction", () => {
    vi.useFakeTimers();
    render(ui());

    /* First page visible... */
    expect(
      screen.getByText(/Kano Developers Meetup - Building on Gno/i),
    ).toBeInTheDocument();

    /* ...and after the rotation interval the next page is shown. */
    act(() => {
      vi.advanceTimersByTime(6_000);
    });
    expect(
      screen.getByText(/Kano Board Game & Chess Night/i),
    ).toBeInTheDocument();
    expect(
      screen.queryByText(/Kano Developers Meetup - Building on Gno/i),
    ).not.toBeInTheDocument();
  });

  it("showcase events stay in the 900 id-range, open-phase, and upcoming", async () => {
    const { showcaseEvents } = await import(
      "@/features/landing/sections/showcaseEvents"
    );
    const all = showcaseEvents();
    expect(all.length).toBeGreaterThanOrEqual(6);
    for (const e of all) {
      expect(e.id).toBeGreaterThanOrEqual(900);
      expect(e.status).toBe(1); /* EventStatus.Open */
      /* Dates always in the future: the showcase never looks stale. */
      expect(e.eventTime).toBeGreaterThan(Math.floor(Date.now() / 1000));
      expect(e.endTime).toBeGreaterThan(e.eventTime);
      expect(e.reservationCutoff).toBeLessThan(e.eventTime);
      expect(e.location.length).toBeGreaterThan(0);
    }
  });
});
