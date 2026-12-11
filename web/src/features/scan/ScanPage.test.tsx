import { fireEvent, render, screen } from "@testing-library/react";
import { MemoryRouter, Route, Routes } from "react-router-dom";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { ScanPage } from "@/features/scan/ScanPage";
import { ToastProvider } from "@/components/ui/Toast";

/**
 * The attendee check-in journey (manual entry, no camera in jsdom):
 * entering the organizer's QR payload submits the CheckIn transaction
 * with the exact event ID and secret, and the outcome banner reflects
 * the transaction result - refund on success, realm message on failure.
 */

const GUEST = "g1guestaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaa";

const appState = {
  wallet: { status: "connected" as const, address: GUEST },
};
vi.mock("@/lib/wallet/WalletProvider", () => ({ useApp: () => appState }));

const checkInMutate = vi.fn();
vi.mock("@/hooks/useMutations", async (importOriginal) => {
  const actual = await importOriginal<typeof import("@/hooks/useMutations")>();
  return {
    ...actual,
    useCheckIn: () => ({ mutate: checkInMutate, isPending: false }),
  };
});

beforeEach(() => {
  checkInMutate.mockClear();
});

/* jsdom exposes no camera: the manual fallback is the testable path. */
vi.mock("jsqr", () => ({ default: vi.fn() }));

function ui() {
  return (
    <ToastProvider>
      <MemoryRouter initialEntries={["/app/scan"]}>
        <Routes>
          <Route path="/app/scan" element={<ScanPage />} />
          <Route path="/app/my-spots" element={<div>my spots page</div>} />
        </Routes>
      </MemoryRouter>
    </ToastProvider>
  );
}

function submitCode(code: string) {
  fireEvent.change(screen.getByLabelText(/check-in code/i), {
    target: { value: code },
  });
  fireEvent.click(screen.getByRole("button", { name: "Check in" }));
}

describe("ScanPage check-in (manual entry)", () => {
  it("submits the check-in with the parsed event ID and secret", () => {
    render(ui());

    submitCode("turnup://checkin/7/tu-secret123");

    expect(checkInMutate).toHaveBeenCalledTimes(1);
    expect(checkInMutate.mock.calls[0][0]).toEqual({
      eventId: 7,
      secret: "tu-secret123",
    });
  });

  it("shows the deposit-refunded success banner on confirmation", async () => {
    render(ui());

    submitCode("turnup://checkin/7/tu-secret123");
    const onSuccess = checkInMutate.mock.calls.at(-1)![1].onSuccess as () => void;
    onSuccess();

    expect(
      await screen.findByText("Checked in: deposit refunded"),
    ).toBeInTheDocument();
    /* the QR alone proves nothing - the contract verified the holder */
    expect(screen.getByText(/View my spots/i)).toBeInTheDocument();
  });

  it("surfaces the realm's rejection (invalid secret) and stays scannable", async () => {
    render(ui());

    submitCode("turnup://checkin/7/tu-secret123");
    const onError = checkInMutate.mock.calls.at(-1)![1].onError as (
      e: Error,
    ) => void;
    onError(new Error("turnup: invalid check-in authorization"));

    expect(await screen.findByText(/check-in failed/i)).toBeInTheDocument();
    expect(
      screen.getByText(/turnup: invalid check-in authorization/i),
    ).toBeInTheDocument();

    /* the failed payload can be re-entered after correction */
    const input = screen.getByLabelText(/check-in code/i) as HTMLInputElement;
    expect(input.value).toBe("turnup://checkin/7/tu-secret123");
    submitCode("turnup://checkin/7/tu-secret999");
    expect(checkInMutate).toHaveBeenCalledTimes(2);
    expect(checkInMutate.mock.calls[1][0]).toEqual({
      eventId: 7,
      secret: "tu-secret999",
    });
  });

  it("rejects malformed codes before any transaction", () => {
    render(ui());

    expect(screen.getByRole("button", { name: "Check in" })).toBeDisabled();
    fireEvent.change(screen.getByLabelText(/check-in code/i), {
      target: { value: "https://random.example/qr" },
    });
    expect(screen.getByRole("button", { name: "Check in" })).toBeDisabled();
    expect(checkInMutate).not.toHaveBeenCalled();
  });
});
