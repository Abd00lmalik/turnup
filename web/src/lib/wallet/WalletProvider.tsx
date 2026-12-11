import {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useMemo,
  useRef,
  useState,
  type ReactNode,
} from "react";

/**
 * Wallet connection state. Reads come from the realm via the Onyx RPC
 * and writes are signed with the connected Adena wallet.
 *
 * The wallet connection is real-only: Adena or nothing. There is no
 * simulated wallet, no fallback, and no fabricated address - when Adena
 * is missing the app shows a clear message with an install link and
 * stays disconnected.
 */

export interface WalletState {
  status: "disconnected" | "connecting" | "connected";
  address?: string;
  /** Integer ugnot. */
  balanceUgnot?: number;
  chainId?: string;
  /** Adapter error message (not installed, rejected, locked, network...). */
  error?: string;
}

export interface AppContextApi {
  wallet: WalletState;
  /**
   * Connect the Adena browser wallet. Requests explicit approval from the
   * extension (AddEstablish) and uses the actual account it reports. Never
   * falls back to any simulated wallet; when Adena is unavailable the state
   * stays "disconnected" with an explanatory error.
   */
  connect: () => Promise<void>;
  disconnect: () => void;
  /**
   * Re-read the connected account immediately (balance after a
   * transaction, account switches). Bounded and best-effort; the 8s
   * poll would catch it anyway - this just removes the lag.
   */
  refresh: () => void;
}

const AppContext = createContext<AppContextApi | null>(null);

/** How often the connected Adena account is re-read (account changes). */
export const ACCOUNT_POLL_MS = 8_000;

/**
 * Hard ceiling for the whole connect flow. Adena prompts live in the
 * extension and can hang (locked wallet behind a modal, extension
 * restart); without a bound the button stays "Connecting" forever and
 * the app looks frozen (reported after event creation). On timeout the
 * state returns to "disconnected" with an actionable message.
 */
export const CONNECT_TIMEOUT_MS = 45_000;

/** Reject with a TimeoutError after ms. */
function timeout(ms: number, label: string): Promise<never> {
  return new Promise((_resolve, reject) => {
    setTimeout(() => reject(new Error(label)), ms);
  });
}

export function AppProvider({ children }: { children: ReactNode }) {
  const [wallet, setWallet] = useState<WalletState>({ status: "disconnected" });

  /**
   * Connect the real Adena wallet: extension check -> explicit approval
   * (AddEstablish) -> actual account (GetAccount) -> chain check. Every
   * failure mode (not installed, rejected prompt, locked wallet, missing
   * account, wrong network, extension/network error) leaves the app
   * disconnected with a user-facing message. Nothing is ever simulated.
   */
  const connect = useCallback(async () => {
    setWallet((w) => ({ ...w, status: "connecting", error: undefined }));

    const { adenaInstalled } = await import("@/lib/wallet/adena");
    if (!adenaInstalled()) {
      setWallet({
        status: "disconnected",
        error:
          "Adena wallet is not installed. Get it at https://adena.app, the standard wallet for Gno.land.",
      });
      return;
    }

    try {
      const { adenaConnect } = await import("@/lib/wallet/adena");
      const account = await Promise.race([
        adenaConnect(),
        timeout(
          CONNECT_TIMEOUT_MS,
          "The wallet did not answer in time. Unlock Adena, then try connecting again.",
        ),
      ]);
      setWallet({
        status: "connected",
        address: account.address,
        balanceUgnot: account.balanceUgnot,
        chainId: account.chainId,
      });
    } catch (err) {
      setWallet({
        status: "disconnected",
        error: err instanceof Error ? err.message : "Connection failed.",
      });
    }
  }, []);

  const disconnect = useCallback(() => {
    setWallet({ status: "disconnected" });
  }, []);

  /* The account-change poll body, reused by the interval and by refresh(). */
  const pollRef = useRef<(() => Promise<void>) | null>(null);
  pollRef.current = async () => {
    try {
      const { adenaPollAccount, isSessionEndingError } =
        await import("@/lib/wallet/adena");

      let summary: Awaited<ReturnType<typeof adenaPollAccount>>;
      try {
        summary = await adenaPollAccount();
      } catch (err) {
        if (isSessionEndingError(err)) {
          setWallet({
            status: "disconnected",
            error: err instanceof Error ? err.message : "Wallet session ended.",
          });
        }
        return;
      }

      setWallet((w) => {
        if (w.status !== "connected") return w;
        if (!summary) {
          return {
            status: "disconnected" as const,
            error: "No account found in Adena. Create or restore one, then reconnect.",
          };
        }
        return w.address === summary.address &&
          w.balanceUgnot === summary.balanceUgnot
          ? w
          : {
              ...w,
              address: summary.address,
              balanceUgnot: summary.balanceUgnot,
              chainId: summary.chainId,
            };
      });
    } catch {
      /* Import/iteration failure: retry on the next tick. */
    }
  };

  /** Immediate account re-read (used right after a committed transaction). */
  const refresh = useCallback(() => {
    void pollRef.current?.();
  }, []);

  /* Reflect live mode on <html>. */
  useEffect(() => {
    document.documentElement.dataset.mode = "live";
  }, []);

  /**
   * Account changes in Adena (switched account, locked wallet, removed
   * extension, wrong network) are picked up while connected. Adena exposes
   * no change events, so the actual account is re-read on a light interval:
   *  - address change  -> the state follows the real account;
   *  - locked / no account / uninstalled / wrong chain -> disconnect with a
   *    clear message;
   *  - transient errors (busy extension, network hiccup) -> ignored, the
   *    next tick retries.
   */
  useEffect(() => {
    if (wallet.status !== "connected") return;

    let cancelled = false;

    const tick = async () => {
      if (cancelled) return;
      await pollRef.current?.();
    };

    const id = window.setInterval(() => void tick(), ACCOUNT_POLL_MS);
    return () => {
      cancelled = true;
      window.clearInterval(id);
    };
  }, [wallet.status]);

  const value = useMemo<AppContextApi>(
    () => ({
      wallet,
      connect,
      disconnect,
      refresh,
    }),
    [wallet, connect, disconnect, refresh],
  );

  return <AppContext.Provider value={value}>{children}</AppContext.Provider>;
}

export function useApp(): AppContextApi {
  const ctx = useContext(AppContext);
  if (!ctx) throw new Error("useApp must be used within <AppProvider>");
  return ctx;
}

export function useWallet(): WalletState {
  return useApp().wallet;
}
