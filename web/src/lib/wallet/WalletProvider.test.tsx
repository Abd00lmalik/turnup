import { act, render } from "@testing-library/react";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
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
 *    place (no simulated wallet, no fabricated address) and reports a clear
 *    install message;
 *  - when Adena is present the connection uses the actual account after
 *    the explicit approval prompt;
 *  - rejected prompts, locked wallets, missing accounts, network
 *    mismatches and account changes are all handled.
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
    AddEstablish: () => MockResponse | Promise<MockResponse>;
    GetAccount: () => MockResponse;
    On?: (key: string, cb: (arg: string) => void) => void;
  }> = {},
) {
  window.adena = {
    AddEstablish: vi.fn(overrides.AddEstablish ?? (() => ok())),
    GetAccount:
      overrides.GetAccount ??
      vi.fn(() => ok({ address: ADDR_A, coins: "25000000ugnot", chainId: "onyx-1" })),
    DoContract: vi.fn(),
    ...(overrides.On ? { On: vi.fn(overrides.On) } : {}),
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
  /* AppProvider consumes the query client (wallet-scoped cache
     invalidation on account switches), so the probe renders inside a
     fresh QueryClientProvider per test. */
  const qc = new QueryClient({
    defaultOptions: { queries: { retry: false }, mutations: { retry: false } },
  });
  render(
    <QueryClientProvider client={qc}>
      <P>
        <Probe />
      </P>
    </QueryClientProvider>,
  );
  return qc;
}

/* --------------------------------------------------------------- */

describe("wallet connection (Adena only, never a simulated fallback)", () => {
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

  it("never connects anything in Adena's place when the extension is unavailable - stays disconnected with an install message", async () => {
    /* No window.adena injected: the app must not connect any wallet
       substitute and must say what is missing. */
    renderProvider();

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

  it("connects through Adena's post-approval propagation window without a second click", async () => {
    /* The reported freeze: the user approves, but Adena's content
       script still answers NOT_CONNECTED for a moment. The adapter now
       retries the account read across that window instead of spinning
       or erroring. Real timers: the propagation pause is ~1s of real
       time and the flow must survive it. */
    const AddEstablish = vi.fn(() => ok());
    let answered = 0;
    const GetAccount = vi.fn(() => {
      answered += 1;
      if (answered === 1) {
        return err(1000, "NOT_CONNECTED");
      }
      return ok({ address: ADDR_A, coins: "25000000ugnot", chainId: "onyx-1" });
    });
    installAdena({ AddEstablish, GetAccount });

    renderProvider();
    await act(async () => {
      await api.connect();
    });

    expect(api.wallet.status).toBe("connected");
    expect(api.wallet.address).toBe(ADDR_A);
    expect(GetAccount).toHaveBeenCalledTimes(2);
  }, 15_000);

  it("ignores repeated Connect clicks while a prompt is open (one establish at a time)", async () => {
    let release: (() => void) | null = null;
    const AddEstablish = vi.fn(
      () =>
        new Promise<MockResponse>((resolve) => {
          release = () => resolve(ok());
        }),
    );
    installAdena({ AddEstablish });

    renderProvider();
    let first: Promise<void> | null = null;
    await act(async () => {
      first = api.connect();
      /* let the first click reach the (never-resolving) prompt */
      await vi.waitFor(() => expect(AddEstablish).toHaveBeenCalledTimes(1));
    });

    /* A second click while the first prompt is still open must be a
       no-op - no second AddEstablish, no second popup. */
    await act(async () => {
      await api.connect();
    });
    expect(AddEstablish).toHaveBeenCalledTimes(1);

    await act(async () => {
      release?.();
      await first;
    });
    expect(api.wallet.status).toBe("connected");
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

  it("reflects an Adena account-change event immediately (no poll wait, wallet-scoped caches dropped)", async () => {
    vi.useFakeTimers();
    const GetAccount = vi.fn(() =>
      ok({ address: ADDR_A, coins: "25000000ugnot", chainId: "onyx-1" }),
    );
    const listeners = new Map<string, (arg: string) => void>();
    installAdena({
      GetAccount,
      On: (key, cb) => {
        listeners.set(key, cb);
      },
    });

    const qc = renderProvider();
    /* Seed a wallet-scoped cache entry so the invalidation is visible. */
    qc.setQueryData(["my-reservations", ADDR_A], []);

    await act(async () => {
      await api.connect();
    });
    expect(api.wallet.address).toBe(ADDR_A);

    /* The user switches account: Adena fires the changedAccount event. */
    GetAccount.mockImplementation(() =>
      ok({ address: ADDR_B, coins: "7000000ugnot", chainId: "onyx-1" }),
    );
    await act(async () => {
      listeners.get("changedAccount")?.(ADDR_B);
      await vi.advanceTimersByTimeAsync(0);
    });

    /* The new address appears immediately - no 8s poll wait: */
    expect(api.wallet.status).toBe("connected");
    expect(api.wallet.address).toBe(ADDR_B);
    expect(api.wallet.balanceUgnot).toBe(7_000_000);
    /* The previous wallet's reservation cache was invalidated. */
    expect(qc.getQueryState(["my-reservations", ADDR_A])?.isInvalidated).toBe(true);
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
