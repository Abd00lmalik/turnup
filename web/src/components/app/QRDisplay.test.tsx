import { fireEvent, render, screen, waitFor } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { QRDisplay } from "@/components/app/QRDisplay";
import { ToastProvider } from "@/components/ui/Toast";

/**
 * The organizer QR: renders the realm-issued payload locally and lets
 * the organizer save it as a PNG, share the code, or copy it - all
 * offline, no scanner or camera involved.
 */

const PAYLOAD = "turnup://checkin/7/tu-secret123";

vi.mock("qrcode", () => ({
  default: {
    toDataURL: vi.fn(async (payload: string) => `data:image/png;base64,${btoa(payload)}`),
  },
}));

const copyText = vi.hoisted(() => vi.fn(async () => true));
vi.mock("@/lib/format", async (importOriginal) => {
  const actual = await importOriginal<typeof import("@/lib/format")>();
  return { ...actual, copyText };
});

beforeEach(async () => {
  copyText.mockClear();
  const { default: QRCode } = (await import("qrcode")) as unknown as {
    default: { toDataURL: ReturnType<typeof vi.fn> };
  };
  QRCode.toDataURL.mockReset();
  QRCode.toDataURL.mockImplementation(
    async (payload: string) => `data:image/png;base64,${btoa(payload)}`,
  );
});

afterEach(() => {
  /* navigator.share may have been defined by a test: remove it so
     other tests exercise the fallback path */
  delete (navigator as { share?: unknown }).share;
});

describe("QRDisplay", () => {
  it("renders the QR image with the payload as its alt text", async () => {
    render(
      <ToastProvider>
        <QRDisplay payload={PAYLOAD} eventId={7} caption="Organizer check-in QR" />
      </ToastProvider>,
    );

    const img = await screen.findByRole("img");
    expect(img.getAttribute("src")).toContain("data:image/png;base64,");
    expect(img.getAttribute("alt")).toContain(PAYLOAD);
    /* the payload is also visible for manual entry */
    expect(screen.getByText(PAYLOAD)).toBeInTheDocument();
    expect(screen.getByText("Organizer check-in QR")).toBeInTheDocument();
  });

  it("downloads the QR as a named PNG when Save QR is clicked", async () => {
    let clicked: HTMLAnchorElement | null = null;
    const anchorClick = vi
      .spyOn(HTMLAnchorElement.prototype, "click")
      .mockImplementation(function (this: HTMLAnchorElement) {
        clicked = this;
      });

    render(
      <ToastProvider>
        <QRDisplay payload={PAYLOAD} eventId={7} />
      </ToastProvider>,
    );

    const save = await screen.findByRole("button", { name: "Save QR" });
    await waitFor(() => expect(save).toBeEnabled());
    fireEvent.click(save);

    /* the handler created an <a download> with the QR data URL and
       clicked it (jsdom would otherwise ignore the navigation). */
    expect(anchorClick).toHaveBeenCalled();
    expect(clicked).not.toBeNull();
    expect(clicked!.getAttribute("download")).toBe("turnup-checkin-qr-7.png");
    expect(clicked!.getAttribute("href")).toContain("data:image/png;base64,");
    anchorClick.mockRestore();
  });

  it("shares the code via navigator.share when available", async () => {
    const share = vi.fn(async () => {});
    Object.defineProperty(navigator, "share", { value: share, configurable: true });

    render(
      <ToastProvider>
        <QRDisplay payload={PAYLOAD} eventId={7} />
      </ToastProvider>,
    );

    fireEvent.click(await screen.findByRole("button", { name: "Share code" }));
    await waitFor(() => expect(share).toHaveBeenCalled());
    expect(share).toHaveBeenCalledWith({
      title: "TurnUp check-in code",
      text: PAYLOAD,
    });
    /* the share path does not silently copy anything */
    expect(copyText).not.toHaveBeenCalled();
  });

  it("falls back to copying the code when sharing is unavailable", async () => {
    render(
      <ToastProvider>
        <QRDisplay payload={PAYLOAD} eventId={7} />
      </ToastProvider>,
    );

    fireEvent.click(await screen.findByRole("button", { name: "Share code" }));
    expect(copyText).toHaveBeenCalledWith(PAYLOAD);
    await waitFor(() =>
      expect(screen.getByText("Code copied")).toBeInTheDocument(),
    );
  });

  it("copies the code on demand", async () => {
    render(
      <ToastProvider>
        <QRDisplay payload={PAYLOAD} eventId={7} />
      </ToastProvider>,
    );

    fireEvent.click(await screen.findByRole("button", { name: "Copy code" }));
    await waitFor(() => expect(copyText).toHaveBeenCalledWith(PAYLOAD));
  });

  it("shows the manual-code fallback when QR generation fails", async () => {
    const { default: QRCode } = (await import("qrcode")) as unknown as {
      default: { toDataURL: ReturnType<typeof vi.fn> };
    };
    QRCode.toDataURL.mockRejectedValueOnce(new Error("no canvas"));

    render(
      <ToastProvider>
        <QRDisplay payload={PAYLOAD} eventId={7} />
      </ToastProvider>,
    );

    await waitFor(() =>
      expect(screen.getByText(/could not be generated/i)).toBeInTheDocument(),
    );
    /* Save QR stays disabled without a rendered image */
    expect(screen.getByRole("button", { name: "Save QR" })).toBeDisabled();
  });
});
