import { act, render } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import {
  ACCOUNT_POLL_MS,
  AppProvider,
  useApp,
  type AppContextApi,
} from "@/lib/wallet/WalletProvider";

/**
 * The wallet connection is Adena-only:
 *  - when Adena is unavailable the app NEVER connects anything in its
 *    place (no demo wallet, no fabricated address) and reports a clear
 *    install message;
 *  - when Adena is present the connection uses the actual account after
 *    the explicit approval prompt;
 *  - rejected prompts, locked wallets, missing accounts, network
 *    mismatches and account changes are all handled;
 *  - the simulated preview dataset stays a data preview, never a wallet.
 *
 * `window.adena` is mocked at the exact documented injection surface the
 * adapter reads (`AddEstablish` / `GetAccount`).
 */

/* --------------------------------------------------------------- */
/* Adena extension mock                                             */
/* --------------------------------------------------------------- */

interface MockResponse {
  code: number;
  status: string;
  type: string;
  message: string;
  data?: unknown;
}

const ok = (data: unknown = {}): MockResponse => ({
  code: 0,
  status: "success",
  type: "",
  message: "",
  data,
});

const err = (code: number, type: string): MockResponse => ({
  code,
  status: "error",
  type,
  message: "",
  data: undefined,
});

const ADDR_A = "g1aaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaa";
const ADDR_B = "g1bbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbb";

function installAdena(
  overrides: Partial<{
    AddEstablish: () => MockResponse;
    GetAccount: () => MockResponse;
  }> = {},
) {
  window.adena = {
    AddEstablish: vi.fn(overrides.AddEstablish ?? (() => ok())),
    GetAccount:
      overrides.GetAccount ??
      vi.fn(() => ok({ address: ADDR_A, coins: "25000000ugnot", chainId: "onyx-1" })),
    DoContract: vi.fn(),
  } as unknown as NonNullable<Window["adena"]>;
}

function removeAdena() {
  delete window.adena;
}

/* --------------------------------------------------------------- */
/* Probe                                                           */
/* --------------------------------------------------------------- */

let api: AppContextApi;

function Probe() {
  api = useApp();
  return null;
}

function renderProvider(provider = AppProvider) {
  const P = provider;
  render(
    <P>
      <Probe />
    </P>,
  );
}

/* --------------------------------------------------------------- */

describe("wallet connection (Adena only, never a demo fallback)", () => {
  beforeEach(() => {
    localStorage.clear();
    sessionStorage.clear();
    removeAdena();
  });

  afterEach(() => {
    removeAdena();
    vi.useRealTimers();
    vi.restoreAllMocks();
    vi.unstubAllEnvs();
    vi.resetModules();
  });

  it("never connects a demo wallet when Adena is unavailable - stays disconnected with an install message", async () => {
    /* No window.adena injected, while the app runs on preview data -
       exactly where the old code silently fell back to a demo wallet.
       Preview mode is forced explicitly (it is the user's choice), not
       derived from a missing realm path: the realm is deployed and live
       is the default now. */
    localStorage.setItem("turnup.mode", "demo");
    renderProvider();
    expect(api.isDemo).toBe(true);

    await act(async () => {
      await api.connect();
    });

    expect(api.wallet.status).toBe("disconnected");
    /* Nothing was ever presented as connected: */
    expect(api.wallet.address).toBeUndefined();
    expect(api.wallet.balanceUgnot).toBeUndefined();
    /* The user gets a clear message pointing to the install page: */
    expect(api.wallet.error).toMatch(/not installed/i);
    expect(api.wallet.error).toMatch(/adena\.app/);
  });

  it("connects the actual Adena account after the explicit approval prompt", async () => {
    const AddEstablish = vi.fn(() => ok());
    const GetAccount = vi.fn(() =>
      ok({ address: ADDR_A, coins: "25000000ugnot", chainId: "onyx-1" }),
    );
    installAdena({ AddEstablish, GetAccount });

    renderProvider();
    await act(async () => {
      await api.connect();
    });

    /* The approval prompt ran: */
    expect(AddEstablish).toHaveBeenCalledWith("TurnUp");
    /* The real account is used - address, balance and chain are the
       wallet's own values, never fabricated: */
    expect(api.wallet.status).toBe("connected");
    expect(api.wallet.address).toBe(ADDR_A);
    expect(api.wallet.balanceUgnot).toBe(25_000_000);
    expect(api.wallet.chainId).toBe("onyx-1");
    expect(api.wallet.error).toBeUndefined();
  });

  it("stays disconnected when the approval prompt is rejected", async () => {
    installAdena({ AddEstablish: () => err(4000, "REJECTED") });

    renderProvider();
    await act(async () => {
      await api.connect();
    });

    expect(api.wallet.status).toBe("disconnected");
    expect(api.wallet.address).toBeUndefined();
    expect(api.wallet.error).toMatch(/rejected/i);
  });

  it("stays disconnected with a clear message when the wallet is locked", async () => {
    installAdena({ GetAccount: () => err(2000, "LOCKED") });

    renderProvider();
    await act(async () => {
      await api.connect();
    });

    expect(api.wallet.status).toBe("disconnected");
    expect(api.wallet.address).toBeUndefined();
    expect(api.wallet.error).toMatch(/locked/i);
  });

  it("stays disconnected when Adena reports no account", async () => {
    installAdena({ GetAccount: () => ok({ coins: "", chainId: "onyx-1" }) });

    renderProvider();
    await act(async () => {
      await api.connect();
    });

    expect(api.wallet.status).toBe("disconnected");
    expect(api.wallet.address).toBeUndefined();
    expect(api.wallet.error).toMatch(/no account/i);
  });

  it("stays disconnected with a network-switch message on a chain mismatch", async () => {
    installAdena({
      GetAccount: () => ok({ address: ADDR_A, coins: "1ugnot", chainId: "test3" }),
    });

    renderProvider();
    await act(async () => {
      await api.connect();
    });

    expect(api.wallet.status).toBe("disconnected");
    expect(api.wallet.address).toBeUndefined();
    expect(api.wallet.error).toMatch(/switch the network/i);
  });

  it("stays disconnected when the wallet call fails with a network error", async () => {
    installAdena({
      AddEstablish: () => {
        throw new Error("Extension transport unavailable");
      },
    });

    renderProvider();
    await act(async () => {
      await api.connect();
    });

    expect(api.wallet.status).toBe("disconnected");
    expect(api.wallet.address).toBeUndefined();
    expect(api.wallet.error).toMatch(/transport unavailable/i);
  });
});

describe("account change handling while connected", () => {
  beforeEach(() => {
    localStorage.clear();
    sessionStorage.clear();
    removeAdena();
  });

  afterEach(() => {
    removeAdena();
    vi.useRealTimers();
    vi.restoreAllMocks();
  });

  it("follows an account switch inside Adena", async () => {
    vi.useFakeTimers();
    const GetAccount = vi.fn(() =>
      ok({ address: ADDR_A, coins: "25000000ugnot", chainId: "onyx-1" }),
    );
    installAdena({ GetAccount });

    renderProvider();
    await act(async () => {
      await api.connect();
    });
    expect(api.wallet.address).toBe(ADDR_A);

    /* The user switches account inside the wallet: */
    GetAccount.mockImplementation(() =>
      ok({ address: ADDR_B, coins: "9000000ugnot", chainId: "onyx-1" }),
    );
    await act(async () => {
      await vi.advanceTimersByTimeAsync(ACCOUNT_POLL_MS + 100);
    });

    expect(api.wallet.status).toBe("connected");
    expect(api.wallet.address).toBe(ADDR_B);
    expect(api.wallet.balanceUgnot).toBe(9_000_000);
  });

  it("disconnects with a clear message when the wallet locks mid-session", async () => {
    vi.useFakeTimers();
    const GetAccount = vi.fn(() =>
      ok({ address: ADDR_A, coins: "25000000ugnot", chainId: "onyx-1" }),
    );
    installAdena({ GetAccount });

    renderProvider();
    await act(async () => {
      await api.connect();
    });
    expect(api.wallet.status).toBe("connected");

    GetAccount.mockImplementation(() => err(2000, "LOCKED"));
    await act(async () => {
      await vi.advanceTimersByTimeAsync(ACCOUNT_POLL_MS + 100);
    });

    expect(api.wallet.status).toBe("disconnected");
    expect(api.wallet.address).toBeUndefined();
    expect(api.wallet.error).toMatch(/locked/i);
  });

  it("ignores transient poll errors and stays connected", async () => {
    vi.useFakeTimers();
    const GetAccount = vi.fn(() =>
      ok({ address: ADDR_A, coins: "25000000ugnot", chainId: "onyx-1" }),
    );
    installAdena({ GetAccount });

    renderProvider();
    await act(async () => {
      await api.connect();
    });
    expect(api.wallet.status).toBe("connected");

    /* Busy prompt / hiccup: must not end the session. */
    GetAccount.mockImplementationOnce(() => {
      throw new Error("network hiccup");
    });
    await act(async () => {
      await vi.advanceTimersByTimeAsync(ACCOUNT_POLL_MS + 100);
    });

    expect(api.wallet.status).toBe("connected");
    expect(api.wallet.address).toBe(ADDR_A);
    expect(api.wallet.error).toBeUndefined();
  });
});

describe("app mode default", () => {
  beforeEach(() => {
    localStorage.clear();
    sessionStorage.clear();
    removeAdena();
  });

  afterEach(() => {
    removeAdena();
    vi.resetModules();
    vi.unstubAllEnvs();
  });

  it("defaults to live mode when the realm path is configured", async () => {
    vi.resetModules();
    vi.stubEnv("VITE_REALM_PATH", "gno.land/r/g1yuskx807uvzwryy5eg559mxrnrg55hxrwsnspr/turnup");
    const mod = await import("@/lib/wallet/WalletProvider");

    function ModeProbe() {
      api = mod.useApp();
      return null;
    }
    render(
      <mod.AppProvider>
        <ModeProbe />
      </mod.AppProvider>,
    );

    expect(api.mode).toBe("live");
    expect(api.liveAvailable).toBe(true);
  });

  it("respects an explicitly stored preview choice", async () => {
    vi.resetModules();
    vi.stubEnv("VITE_REALM_PATH", "gno.land/r/g1yuskx807uvzwryy5eg559mxrnrg55hxrwsnspr/turnup");
    localStorage.setItem("turnup.mode", "demo");
    const mod = await import("@/lib/wallet/WalletProvider");

    function ModeProbe() {
      api = mod.useApp();
      return null;
    }
    render(
      <mod.AppProvider>
        <ModeProbe />
      </mod.AppProvider>,
    );

    expect(api.mode).toBe("demo");
  });
});
