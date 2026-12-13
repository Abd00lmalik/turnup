import { fireEvent, render, screen } from "@testing-library/react";
import { MemoryRouter, Route, Routes, useLocation } from "react-router-dom";
import { describe, expect, it } from "vitest";
import { EventPreview } from "@/features/landing/sections/EventPreview";

/**
 * The landing "What's on TurnUp" section is a STATIC showcase (owner-
 * approved rule change, 2026-12-13): it renders curated sample events
 * and NEVER reads the chain, so an Onyx outage can never affect the
 * marketing page. Rendering WITHOUT a QueryClientProvider is the
 * regression guard: any reintroduced useQuery would throw immediately.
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

  it("showcase events stay in the 900 id-range and are open-phase", async () => {
    const { showcaseEvents } = await import(
      "@/features/landing/sections/showcaseEvents"
    );
    const all = showcaseEvents();
    expect(all.length).toBeGreaterThanOrEqual(3);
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
