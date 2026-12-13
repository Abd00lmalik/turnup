import { fireEvent, render, screen, waitFor } from "@testing-library/react";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { MemoryRouter, useLocation } from "react-router-dom";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { CreateEventPage } from "@/features/create/CreateEventPage";
import { ToastProvider } from "@/components/ui/Toast";
import type { EventInfo } from "@/lib/types";

/**
 * The live creation journey: the form submits a real Adena transaction,
 * the mutation resolves once the transaction is committed on-chain
 * (the wallet's commit evidence first, the bounded RPC confirmation as
 * fallback) and the new event is discovered by a positive match - then
 * the success screen shows the event name and the realm-issued check-in
 * QR (save / share / copy) without any navigation. A rejected wallet
 * approval or failed execution keeps the form and surfaces the wallet's
 * / realm's message. A committed-but-unlisted event keeps the confirmed
 * result with a read-only retry - never a failure and never a second
 * transaction.
 */

const ORG = "g1organizeraaaaaaaaaaaaaaaaaaaaaaaaaaaaaaa";

const appState = {
  refresh: vi.fn(),
  wallet: { status: "connected" as const, address: ORG },
};
vi.mock("@/lib/wallet/WalletProvider", () => ({
  useApp: () => appState,
}));

/* Adena: submission surface mocked, error classes real. Hoisted because
   useMutations imports the wallet module statically, so the mock
   factory runs before the test body - the fns must exist by then. */
const { adenaCallRealm, confirmTransaction } = vi.hoisted(() => ({
  adenaCallRealm: vi.fn(),
  confirmTransaction: vi.fn(),
}));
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
      <QueryClientProvider
        client={
          new QueryClient({ defaultOptions: { queries: { retry: 1 } } })
        }
      >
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

  /* The confirmed screen appears either immediately (ready) or after the
     bounded discovery budget (~15s with failing reads, created-unlisted). */
  return screen.findByText(/^Event confirmed on-chain$/, undefined, { timeout: 22_000 });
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

describe("CreateEventPage when the chain is slow to list the confirmed event (created-unlisted)", () => {
  /* The owner-reported freeze: the CreateEvent transaction committed, but
     the degraded RPC could not list the event afterwards. The confirmed
     transaction must be preserved - success screen with a READ-ONLY retry
     - and no second transaction may ever be signed. */
  it("keeps the confirmed result, shows the tx hash and a read-only Find-my-event retry", async () => {
    /* every organizer read times out during the outage */
    fetchOrganizerEventIdsLive.mockReset().mockRejectedValue(new Error("timeout"));
    fetchEventLive.mockReset().mockResolvedValue(undefined);
    fetchEventQRLive.mockReset().mockRejectedValue(new Error("timeout"));

    render(ui());

    await fillAndSubmit();

    /* the confirmed screen (NOT an endless "Creating on-chain...") */
    expect(screen.getByText("Gno Builders Meetup")).toBeInTheDocument();
    expect(screen.getByText(/network is just slow to list it/i)).toBeInTheDocument();
    expect(screen.getByText(/do not need to create it again/i)).toBeInTheDocument();
    /* the committed transaction hash is shown for transparency */
    expect(screen.getByText(HASH)).toBeInTheDocument();
    expect(
      screen.getByRole("button", { name: /find my event/i }),
    ).toBeInTheDocument();
    expect(
      screen.getByRole("button", { name: /go to dashboard/i }),
    ).toBeInTheDocument();
    /* no QR is claimed while the event is unlisted */
    expect(screen.queryByText(QR_PAYLOAD)).not.toBeInTheDocument();
  }, 20_000);

  it("Find my event resolves the ID and shows the QR - without a second transaction", async () => {
    fetchOrganizerEventIdsLive.mockReset().mockRejectedValue(new Error("timeout"));
    fetchEventLive.mockReset().mockResolvedValue(undefined);
    fetchEventQRLive.mockReset().mockRejectedValue(new Error("timeout"));

    render(ui());

    await fillAndSubmit();

    /* the outage lifts: reads work again */
    fetchOrganizerEventIdsLive.mockReset().mockResolvedValue([1, 2, 7]);
    fetchEventLive.mockImplementation(async (id: number) =>
      id === 7 ? eventViewFromCall(7) : undefined,
    );
    fetchEventQRLive.mockReset().mockResolvedValue(QR_PAYLOAD);

    fireEvent.click(screen.getByRole("button", { name: /find my event/i }));

    /* the full QR screen takes over */
    expect(await screen.findByText(QR_PAYLOAD, undefined, { timeout: 4000 })).toBeInTheDocument();
    expect(
      screen.getByRole("button", { name: "Save QR" }),
    ).toBeInTheDocument();
    expect(screen.getByText(/save it or share it with attendees/i)).toBeInTheDocument();

    /* exactly ONE CreateEvent transaction was ever signed - the retry is
       read-only and cannot duplicate the owner's event */
    expect(adenaCallRealm).toHaveBeenCalledTimes(1);
    expect(adenaCallRealm).toHaveBeenCalledWith(
      expect.objectContaining({ func: "CreateEvent" }),
    );
  }, 25_000);

  it("surfaces an honest still-not-listed notice when the outage persists", async () => {
    fetchOrganizerEventIdsLive.mockReset().mockRejectedValue(new Error("timeout"));
    fetchEventLive.mockReset().mockResolvedValue(undefined);
    fetchEventQRLive.mockReset().mockRejectedValue(new Error("timeout"));

    render(ui());

    await fillAndSubmit();

    fireEvent.click(screen.getByRole("button", { name: /find my event/i }));

    await waitFor(
      () => expect(screen.getByText(/still catching up/i)).toBeInTheDocument(),
      { timeout: 12_000 },
    );
    /* the confirmed screen is still there - retryable, never a failure */
    expect(screen.getByText(HASH)).toBeInTheDocument();
    expect(adenaCallRealm).toHaveBeenCalledTimes(1);
  }, 30_000);
});

describe("CreateEventPage QR loading resilience", () => {
  it("recovers the check-in QR with the Retry button when its read fails", async () => {
    fetchEventQRLive.mockReset().mockRejectedValue(new Error("timeout"));

    render(ui());

    await fillAndSubmit();

    /* the QR read failed into its recoverable error state (after React
       Query's single retry) */
    expect(
      await screen.findByText(/could not be loaded here/i, undefined, { timeout: 4000 }),
    ).toBeInTheDocument();
    expect(
      screen.getByRole("button", { name: "Retry" }),
    ).toBeInTheDocument();

    /* the read recovers on the explicit retry */
    fetchEventQRLive.mockReset().mockResolvedValue(QR_PAYLOAD);
    fireEvent.click(screen.getByRole("button", { name: "Retry" }));

    expect(await screen.findByText(QR_PAYLOAD, undefined, { timeout: 4000 })).toBeInTheDocument();
  }, 15_000);
});

describe("CreateEventPage when the wallet approves but never reports back (owner-reported freeze)", () => {
  /* Production evidence (Dec 13): the wallet approved and broadcast -
     event #45 exists on-chain with the exact submitted parameters - but
     its bridge never resolved the page's request, so the app sat on
     "Creating on-chain…" and the organizer QR never appeared. The chain
     watchdog must find the event read-only and reach the QR screen
     without any resubmission. */
  it("shows the waiting hint, then checks the chain itself and reaches the check-in QR", async () => {
    adenaCallRealm.mockReset().mockReturnValue(new Promise(() => {})); /* never settles */
    fetchOrganizerEventIdsLive.mockReset()
      .mockResolvedValueOnce([1, 2]) /* pre-submit snapshot */
      .mockResolvedValue([1, 2, 45]); /* the creation landed on-chain */
    fetchEventLive.mockReset().mockImplementation(async (id: number) =>
      id === 45 ? eventViewFromCall(45) : undefined,
    );
    fetchEventQRLive.mockReset().mockResolvedValue(QR_PAYLOAD);

    render(ui());

    fireEvent.change(screen.getByLabelText(/event name/i), {
      target: { value: "DevFest" },
    });
    fireEvent.change(screen.getByLabelText(/^location$/i), {
      target: { value: "Kano" },
    });
    fireEvent.click(screen.getByRole("button", { name: "Continue" }));
    fireEvent.click(screen.getByRole("button", { name: "Continue" }));
    fireEvent.click(await screen.findByRole("button", { name: /create event/i }));

    /* the reassurance hint replaces the bare spinner while the
       watchdog rescue is in flight */
    expect(
      await screen.findByText(/taking longer than usual/i, undefined, {
        timeout: 20_000,
      }),
    ).toBeInTheDocument();
    expect(
      screen.getByText(/do not create the event again/i),
    ).toBeInTheDocument();

    /* the watchdog resolves "ready" from the chain and the full QR
       screen takes over - no endless "Creating on-chain…" */
    expect(
      await screen.findByText(QR_PAYLOAD, undefined, { timeout: 15_000 }),
    ).toBeInTheDocument();
    expect(screen.getByText("DevFest")).toBeInTheDocument();
    expect(
      screen.queryByText(/taking longer than usual/i),
    ).not.toBeInTheDocument();

    /* exactly ONE CreateEvent transaction was ever signed - the rescue
       is read-only and cannot duplicate the owner's event */
    expect(adenaCallRealm).toHaveBeenCalledTimes(1);
    expect(adenaCallRealm).toHaveBeenCalledWith(
      expect.objectContaining({ func: "CreateEvent" }),
    );
  }, 60_000);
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
