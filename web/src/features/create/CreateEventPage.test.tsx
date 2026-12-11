import { fireEvent, render, screen, waitFor } from "@testing-library/react";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { MemoryRouter, useLocation } from "react-router-dom";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { CreateEventPage } from "@/features/create/CreateEventPage";
import { ToastProvider } from "@/components/ui/Toast";
import type { EventInfo } from "@/lib/types";

/**
 * The live creation journey: the form submits a real Adena transaction,
 * the mutation resolves only after the transaction is committed on-chain
 * AND the new event is discovered by diffing the organizer's event IDs -
 * then the success screen shows the event name and the realm-issued
 * check-in QR (save / share / copy) without any navigation. A rejected
 * wallet approval or failed execution keeps the form and surfaces the
 * wallet's / realm's message.
 */

const ORG = "g1organizeraaaaaaaaaaaaaaaaaaaaaaaaaaaaaaa";

const appState = {
  refresh: vi.fn(),
  wallet: { status: "connected" as const, address: ORG },
};
vi.mock("@/lib/wallet/WalletProvider", () => ({
  useApp: () => appState,
}));

/* Adena: submission surface mocked, error classes real. */
const adenaCallRealm = vi.fn();
const confirmTransaction = vi.fn();
vi.mock("@/lib/wallet/adena", async (importOriginal) => {
  const actual = await importOriginal<typeof import("@/lib/wallet/adena")>();
  return { ...actual, adenaCallRealm, confirmTransaction };
});

/* Realm read layer mocked at its views; the created event view is built
   from the actual CreateEvent call arguments so discovery matches
   exactly (name, time, capacity, deposit). */
const fetchOrganizerEventIdsLive = vi.fn();
const fetchEventLive = vi.fn();
const fetchEventQRLive = vi.fn();
vi.mock("@/lib/gno/views", () => ({
  fetchOrganizerEventIdsLive: (...a: unknown[]) => fetchOrganizerEventIdsLive(...a),
  fetchEventLive: (...a: unknown[]) => fetchEventLive(...a),
  fetchEventQRLive: (...a: unknown[]) => fetchEventQRLive(...a),
}));

vi.mock("qrcode", () => ({
  default: {
    toDataURL: vi.fn(
      async (payload: string) => `data:image/png;base64,${btoa(payload)}`,
    ),
  },
}));

/* The mocked wallet returns the already-normalized hex hash. */
const HASH = "7ac3017c0200ff2e2e7c0706880f8ff34ea3cc3f1b9f4383d0367e7a6f2f0e6b";
const QR_PAYLOAD = "turnup://checkin/7/tu-livedemosecr";

/** Build the event view the realm would return, from the submitted args. */
function eventViewFromCall(id: number): EventInfo {
  const call = adenaCallRealm.mock.calls.at(-1)![0] as {
    args: string[];
  };
  const a = call.args;
  return {
    id,
    name: a[0],
    description: a[1],
    organizer: ORG,
    eventTime: Number(a[2]),
    location: a[3],
    onlineDetails: a[4],
    depositUgnot: Number(a[5]),
    capacity: Number(a[6]),
    reservedCount: 0,
    attendeesCount: 0,
    reservationCutoff: Number(a[7]),
    checkInOpen: Number(a[8]),
    endTime: Number(a[9]),
    policy: Number(a[10]) as EventInfo["policy"],
    beneficiary: a[11],
    bondUgnot: 0,
    status: 0,
    outcome: 0,
    locked: false,
  };
}

function ui(withProbe = false) {
  function PathProbe() {
    path = useLocation().pathname;
    return null;
  }
  return (
    <ToastProvider>
      <QueryClientProvider client={new QueryClient()}>
        <MemoryRouter initialEntries={["/app/create"]}>
          {withProbe && <PathProbe />}
          <CreateEventPage />
        </MemoryRouter>
      </QueryClientProvider>
    </ToastProvider>
  );
}

let path = "";

/** Step through the form to the submit button and press it. */
async function fillAndSubmit() {
  /* step 1: identity */
  fireEvent.change(screen.getByLabelText(/event name/i), {
    target: { value: "Gno Builders Meetup" },
  });
  fireEvent.change(screen.getByLabelText(/^location$/i), {
    target: { value: "Lisbon" },
  });
  fireEvent.click(screen.getByRole("button", { name: "Continue" }));

  /* step 2: schedule (defaults are valid) */
  fireEvent.click(screen.getByRole("button", { name: "Continue" }));

  /* step 3: rules (defaults are valid) */
  fireEvent.click(await screen.findByRole("button", { name: /create event/i }));

  return screen.findByText(/^Event confirmed on-chain$/);
}

beforeEach(() => {
  adenaCallRealm.mockReset().mockResolvedValue({ hash: "7ac3017c0200ff2e2e7c0706880f8ff34ea3cc3f1b9f4383d0367e7a6f2f0e6b", height: 0, broadcast: "sync" as const });
  confirmTransaction.mockReset().mockResolvedValue({ status: "committed", height: 1_700_000 });
  fetchOrganizerEventIdsLive
    .mockResolvedValueOnce([1, 2]) /* pre-submit snapshot */
    .mockResolvedValue([1, 2, 7]); /* after the tx: the new event */
  fetchEventLive.mockReset().mockImplementation(async (id: number) =>
    id === 7 ? eventViewFromCall(7) : undefined,
  );
  fetchEventQRLive.mockReset().mockResolvedValue(QR_PAYLOAD);
});

afterEach(() => {
  delete (navigator as { share?: unknown }).share;
});

describe("CreateEventPage success screen (live journey)", () => {
  it("shows the created event with its organizer check-in QR immediately", async () => {
    render(ui());

    const banner = await fillAndSubmit();
    expect(banner).toBeInTheDocument();

    /* the transaction was confirmed before any success was shown */
    expect(confirmTransaction).toHaveBeenCalledWith(HASH);

    /* the event name is shown on the success screen */
    expect(screen.getByText("Gno Builders Meetup")).toBeInTheDocument();

    /* the realm-issued QR payload is rendered with its actions */
    expect(await screen.findByText(QR_PAYLOAD)).toBeInTheDocument();
    expect(screen.getByRole("button", { name: "Save QR" })).toBeInTheDocument();
    expect(screen.getByRole("button", { name: "Share code" })).toBeInTheDocument();
    expect(screen.getByRole("button", { name: "Copy code" })).toBeInTheDocument();
    expect(
      screen.getByRole("img", { name: /check-in qr code/i }),
    ).toBeInTheDocument();

    /* the QR notes when it activates */
    expect(
      screen.getByText(/activates for guests once you start check-in/i),
    ).toBeInTheDocument();
  });

  it("links to the newly created event's page", async () => {
    render(ui(true));

    await fillAndSubmit();

    /* the new event's ID comes from on-chain discovery, not the form */
    const payload = await screen.findByText(QR_PAYLOAD);
    expect(payload).toBeInTheDocument();
    expect(fetchEventLive).toHaveBeenCalledWith(7);

    fireEvent.click(screen.getByRole("button", { name: /view event page/i }));
    await waitFor(() => expect(path).toBe("/app/events/7"));
  });

  it("resets to a blank form for another event", async () => {
    render(ui());

    await fillAndSubmit();

    fireEvent.click(screen.getByRole("button", { name: /create another/i }));
    await waitFor(() =>
      expect(screen.getByLabelText(/event name/i)).toHaveValue(""),
    );
    expect(screen.getByText("Create an event")).toBeInTheDocument();
  });
});

describe("CreateEventPage failures stay honest (live)", () => {
  it("keeps the form and surfaces the wallet's rejection message", async () => {
    const { AdenaError } = await import("@/lib/wallet/adena");
    adenaCallRealm.mockRejectedValue(
      new AdenaError({
        code: 4000,
        status: "error",
        type: "REQUEST_REJECTED",
        message: "rejected",
      }),
    );

    render(ui());

    fireEvent.change(screen.getByLabelText(/event name/i), {
      target: { value: "Live Event" },
    });
    fireEvent.change(screen.getByLabelText(/^location$/i), {
      target: { value: "Lisbon" },
    });
    fireEvent.click(screen.getByRole("button", { name: "Continue" }));
    fireEvent.click(screen.getByRole("button", { name: "Continue" }));
    fireEvent.click(await screen.findByRole("button", { name: /create event/i }));

    await waitFor(() =>
      expect(screen.getByText(/rejected in your wallet/i)).toBeInTheDocument(),
    );
    /* the form is still there - no success screen */
    expect(
      screen.queryByText(/organizer check-in qr - one shared code/i),
    ).not.toBeInTheDocument();
    expect(screen.getByText("Create an event")).toBeInTheDocument();
  });

  it("keeps the form and surfaces the realm's panic when execution fails", async () => {
    confirmTransaction.mockResolvedValue({
      status: "failed",
      message: "turnup: the check-in open time must be before the end time",
    });

    render(ui());

    fireEvent.change(screen.getByLabelText(/event name/i), {
      target: { value: "Live Event" },
    });
    fireEvent.change(screen.getByLabelText(/^location$/i), {
      target: { value: "Lisbon" },
    });
    fireEvent.click(screen.getByRole("button", { name: "Continue" }));
    fireEvent.click(screen.getByRole("button", { name: "Continue" }));
    fireEvent.click(await screen.findByRole("button", { name: /create event/i }));

    await waitFor(() =>
      expect(
        screen.getByText(/the check-in open time must be before the end time/i),
      ).toBeInTheDocument(),
    );
    expect(
      screen.queryByText(/^Event confirmed on-chain$/),
    ).not.toBeInTheDocument();
    /* no success screen appeared and no QR was ever claimed */
    expect(fetchEventLive).not.toHaveBeenCalled();
  });
});
