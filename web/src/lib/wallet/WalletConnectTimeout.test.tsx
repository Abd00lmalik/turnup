import { act, render, screen, waitFor } from "@testing-library/react";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { describe, expect, it, vi } from "vitest";
import { AppProvider, CONNECT_TIMEOUT_MS } from "@/lib/wallet/WalletProvider";
/* Pre-load the adapter module so the provider's dynamic import resolves
   immediately (the timeout race must be set up at t=0 under fake timers). */
import "@/lib/wallet/adena";

/**
 * The wallet connect flow is BOUNDED: a hung Adena prompt (locked
 * wallet, restarted extension) can no longer leave the button stuck at
 * "Connecting" forever - the state returns to disconnected with an
 * actionable message.
 */

function Shell() {
  /* AppProvider consumes the query client, so the probe renders inside a
     QueryClientProvider (the app nests it the same way). */
  const qc = new QueryClient({
    defaultOptions: { queries: { retry: false }, mutations: { retry: false } },
  });
  return (
    <QueryClientProvider client={qc}>
      <AppProvider>
        <ConnectProbe />
      </AppProvider>
    </QueryClientProvider>
  );
}

import { useApp } from "@/lib/wallet/WalletProvider";
function ConnectProbe() {
  const { wallet, connect } = useApp();
  return (
    <div>
      <p data-testid="status">{wallet.status}</p>
      <p data-testid="error">{wallet.error ?? ""}</p>
      <button type="button" onClick={() => void connect()}>
        connect
      </button>
    </div>
  );
}

describe("WalletProvider connect timeout", () => {
  it("returns to disconnected with a message when Adena never answers", async () => {
    vi.useFakeTimers();
    try {
      /* Adena injected but AddEstablish never resolves. */
      window.adena = {
        AddEstablish: () => new Promise(() => {}),
        GetAccount: () => new Promise(() => {}),
        DoContract: () => new Promise(() => {}),
      };

      render(<Shell />);
      act(() => {
        screen.getByRole("button", { name: "connect" }).click();
      });

      /* while waiting, the status is connecting */
      expect(screen.getByTestId("status").textContent).toBe("connecting");

      /* after the bound (CONNECT_TIMEOUT_MS) the flow gives up honestly */
      await act(async () => {
        await vi.advanceTimersByTimeAsync(CONNECT_TIMEOUT_MS + 1_000);
      });

      expect(screen.getByTestId("status").textContent).toBe("disconnected");
      expect(screen.getByTestId("error").textContent).toMatch(/did not answer in time/i);
    } finally {
      vi.useRealTimers();
      delete window.adena;
    }
  });

  it("still connects normally when Adena answers (no regression)", async () => {
    window.adena = {
      AddEstablish: async () => ({ code: 0, status: "success", type: "", message: "" }),
      GetAccount: async () => ({
        code: 0,
        status: "success",
        type: "",
        message: "",
        data: {
          address: "g1" + "b".repeat(38),
          coins: "123.456ugnot",
          chainId: "onyx-1",
        },
      }),
      DoContract: async () => ({ code: 0, status: "success", type: "", message: "" }),
    };

    render(<Shell />);
    act(() => {
      screen.getByRole("button", { name: "connect" }).click();
    });

    await waitFor(() =>
      expect(screen.getByTestId("status").textContent).toBe("connected"),
    );
    delete window.adena;
  });
});
