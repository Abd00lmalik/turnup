import { fireEvent, render, screen, waitFor } from "@testing-library/react";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { MemoryRouter } from "react-router-dom";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { CreateEventPage } from "@/features/create/CreateEventPage";
import { ToastProvider } from "@/components/ui/Toast";

/**
 * The Google Maps location journey in the create form: the organizer
 * types a venue, Google suggestions appear, selecting one populates the
 * complete formatted address, and the SAVED event carries that address.
 * Manual entry remains available as the fallback when the API is not
 * configured or fails.
 */

const ORG = "g1" + "a".repeat(38);
const appState = { refresh: vi.fn(),
  wallet: { status: "connected" as const, address: ORG } };
vi.mock("@/lib/wallet/WalletProvider", () => ({ useApp: () => appState }));

const adenaCallRealm = vi.fn();
const confirmTransaction = vi.fn();
vi.mock("@/lib/wallet/adena", async (importOriginal) => {
  const actual = await importOriginal<typeof import("@/lib/wallet/adena")>();
  return { ...actual, adenaCallRealm, confirmTransaction };
});

const fetchOrganizerEventIdsLive = vi.fn();
const fetchEventLive = vi.fn();
const fetchEventQRLive = vi.fn();
vi.mock("@/lib/gno/views", () => ({
  fetchOrganizerEventIdsLive: (...a: unknown[]) => fetchOrganizerEventIdsLive(...a),
  fetchEventLive: (...a: unknown[]) => fetchEventLive(...a),
  fetchEventQRLive: (...a: unknown[]) => fetchEventQRLive(...a),
}));

/* Google Places surface: configured with one Kano venue by default. */
const fetchPlaceSuggestions = vi.fn();
const resolveSelectedPlace = vi.fn();
vi.mock("@/lib/places/googlePlaces", async (importOriginal) => {
  const actual = await importOriginal<typeof import("@/lib/places/googlePlaces")>();
  return {
    ...actual,
    placesConfigured: () => true,
    fetchPlaceSuggestions: (...a: unknown[]) => fetchPlaceSuggestions(...a),
    resolveSelectedPlace: (...a: unknown[]) => resolveSelectedPlace(...a),
  };
});

vi.mock("qrcode", () => ({
  default: {
    toDataURL: vi.fn(async (payload: string) => `data:image/png;base64,${btoa(payload)}`),
  },
}));

const HASH = "esMAwCAP7y4bKdgYgjyMFAF5URAsp1USOc/MXYKPMm4=";
const FULL_ADDRESS = "Bayero University Kano, Gwarzo Rd, Kano 7006, Nigeria";

function ui() {
  return (
    <ToastProvider>
      <QueryClientProvider client={new QueryClient()}>
        <MemoryRouter initialEntries={["/app/create"]}>
          <CreateEventPage />
        </MemoryRouter>
      </QueryClientProvider>
    </ToastProvider>
  );
}

beforeEach(() => {
  adenaCallRealm.mockReset().mockResolvedValue({ hash: "7ac3017c0200ff2e2e7c0706880f8ff34ea3cc3f1b9f4383d0367e7a6f2f0e6b", height: 0, broadcast: "sync" as const });
  confirmTransaction.mockReset().mockResolvedValue({ status: "committed", height: 1_700_000 });
  fetchOrganizerEventIdsLive
    .mockResolvedValueOnce([1, 2])
    .mockResolvedValue([1, 2, 7]);
  fetchEventLive.mockReset().mockImplementation(async (id: number) =>
    id === 7
      ? {
          id: 7,
          name: "Gno Builders Meetup",
          description: "",
          organizer: ORG,
          eventTime: 1_900_000_000,
          location: FULL_ADDRESS,
          onlineDetails: "",
          depositUgnot: 5_000_000,
          capacity: 20,
          reservedCount: 0,
          attendeesCount: 0,
          reservationCutoff: 1_899_900_000,
          checkInOpen: 1_899_990_000,
          endTime: 1_900_005_000,
          policy: 1,
          beneficiary: "",
          bondUgnot: 0,
          status: 1,
          outcome: 0,
          locked: false,
        }
      : undefined,
  );
  fetchEventQRLive.mockReset().mockResolvedValue("turnup://checkin/7/tu-places1");
  fetchPlaceSuggestions.mockReset().mockResolvedValue([
    {
      text: "Bayero University Kano, Gwarzo Rd",
      mainText: "Bayero University Kano",
      secondaryText: "Gwarzo Rd, Kano 7006, Nigeria",
      placeId: "place-buk",
    },
  ]);
  resolveSelectedPlace.mockReset().mockResolvedValue({
    name: "Bayero University Kano",
    formattedAddress: "Gwarzo Rd, Kano 7006, Nigeria",
    placeId: "place-buk",
    lat: 11.9784,
    lng: 8.4761,
  });
});

/** Step 1 with a Google-selected location, then continue to review. */
async function selectGoogleLocation() {
  fireEvent.change(screen.getByLabelText(/event name/i), {
    target: { value: "Gno Builders Meetup" },
  });

  const location = screen.getByLabelText(/^location$/i);
  fireEvent.change(location, { target: { value: "Bayero Uni" } });
  /* the suggestion appears after the debounce */
  const suggestion = await screen.findByText(
    "Bayero University Kano",
    {},
    { timeout: 3000 },
  );
  fireEvent.click(suggestion);

  /* the field now holds the complete formatted address */
  await waitFor(() =>
    expect(screen.getByLabelText(/^location$/i)).toHaveValue(FULL_ADDRESS),
  );

  fireEvent.click(screen.getByRole("button", { name: "Continue" }));
  fireEvent.click(screen.getByRole("button", { name: "Continue" }));
}

describe("CreateEventPage Google Maps location journey", () => {
  it("shows Google suggestions and populates the complete formatted address on selection", async () => {
    render(ui());
    await selectGoogleLocation();

    /* the review summary shows the selected address + the maps link */
    expect(screen.getByText(FULL_ADDRESS)).toBeInTheDocument();
    const mapsLink = screen.getByRole("link", { name: /open in google maps/i });
    expect(mapsLink).toHaveAttribute(
      "href",
      `https://www.google.com/maps/search/?api=1&query=${encodeURIComponent(
        "Gwarzo Rd, Kano 7006, Nigeria",
      )}`,
    );
  });

  it("saves the complete formatted address with the event (the CreateEvent realm call)", async () => {
    render(ui());
    await selectGoogleLocation();

    fireEvent.click(await screen.findByRole("button", { name: /create event/i }));
    await screen.findByText(/^Event confirmed on-chain$/, {}, { timeout: 4000 });

    const call = adenaCallRealm.mock.calls.at(-1)![0] as { args: string[] };
    expect(call.args[3]).toBe(FULL_ADDRESS);
  });

  it("keeps manual location entry working when the Google API fails", async () => {
    fetchPlaceSuggestions.mockRejectedValue(new Error("api down"));
    render(ui());

    fireEvent.change(screen.getByLabelText(/event name/i), {
      target: { value: "Manual Meetup" },
    });
    fireEvent.change(screen.getByLabelText(/^location$/i), {
      target: { value: "My own venue street 5" },
    });

    /* the field degrades gracefully - the manual value is kept */
    expect(screen.getByLabelText(/^location$/i)).toHaveValue("My own venue street 5");

    fireEvent.click(screen.getByRole("button", { name: "Continue" }));
    fireEvent.click(screen.getByRole("button", { name: "Continue" }));
    fireEvent.click(await screen.findByRole("button", { name: /create event/i }));
    await screen.findByText(/^Event confirmed on-chain$/, {}, { timeout: 4000 });

    const call = adenaCallRealm.mock.calls.at(-1)![0] as { args: string[] };
    expect(call.args[3]).toBe("My own venue street 5");
  });
});
