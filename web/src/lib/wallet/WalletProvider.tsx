import {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useMemo,
  useState,
  type ReactNode,
} from "react";
import { LIVE_MODE_AVAILABLE } from "@/lib/config";

/**
 * App mode:
 *  - "demo": labeled preview on the simulated dataset in `src/lib/demo/`.
 *    No blockchain interaction happens. It is a data preview only - it is
 *    NOT a wallet and never signs or submits anything.
 *  - "live": reads come from the realm via the Onyx RPC and writes are
 *    signed with the connected Adena wallet. Default whenever a realm path
 *    is configured (VITE_REALM_PATH).
 *
 * The wallet connection is real-only: Adena or nothing. There is no demo
 * wallet, no fallback, and no fabricated address - when Adena is missing the
 * app shows a clear message with an install link and stays disconnected.
 */

export type AppMode = "demo" | "live";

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
  mode: AppMode;
  setMode: (mode: AppMode) => void;
  liveAvailable: boolean;
  wallet: WalletState;
  /**
   * Connect the Adena browser wallet. Requests explicit approval from the
   * extension (AddEstablish) and uses the actual account it reports. Never
   * falls back to any simulated wallet; when Adena is unavailable the state
   * stays "disconnected" with an explanatory error.
   */
  connect: () => Promise<void>;
  disconnect: () => void;
  /** True while the app runs on the simulated preview dataset. */
  isDemo: boolean;
}

const AppContext = createContext<AppContextApi | null>(null);

const MODE_STORAGE_KEY = "turnup.mode";

/** How often the connected Adena account is re-read (account changes). */
export const ACCOUNT_POLL_MS = 8_000;

export function AppProvider({ children }: { children: ReactNode }) {
  const [mode, setModeState] = useState<AppMode>(() => {
    /* Explicit demo choice is respected; otherwise the app runs live
       whenever the realm path is configured. */
    const stored = localStorage.getItem(MODE_STORAGE_KEY);
    if (stored === "demo") return "demo";
    return LIVE_MODE_AVAILABLE ? "live" : "demo";
  });
  const [wallet, setWallet] = useState<WalletState>({ status: "disconnected" });

  const setMode = useCallback((next: AppMode) => {
    if (next === "live" && !LIVE_MODE_AVAILABLE) return;
    setModeState(next);
    localStorage.setItem(MODE_STORAGE_KEY, next);
    /* Mode switch invalidates the wallet session - reconnect explicitly. */
    setWallet({ status: "disconnected" });
  }, []);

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
      const account = await adenaConnect();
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

  /* Reflect the mode on <html> so any surface can label demo data. */
  useEffect(() => {
    document.documentElement.dataset.mode = mode;
  }, [mode]);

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
      try {
        const { adenaPollAccount, isSessionEndingError } =
          await import("@/lib/wallet/adena");

        let summary: Awaited<ReturnType<typeof adenaPollAccount>>;
        try {
          summary = await adenaPollAccount();
        } catch (err) {
          /* Uninstalled / locked / account gone / wrong chain: the session
             is over. Anything else (busy prompt, hiccup) is transient. */
          if (!cancelled && isSessionEndingError(err)) {
            setWallet({
              status: "disconnected",
              error: err instanceof Error ? err.message : "Wallet session ended.",
            });
          }
          return;
        }

        if (cancelled) return;
        if (!summary) {
          setWallet({
            status: "disconnected",
            error:
              "No account found in Adena. Create or restore one, then reconnect.",
          });
          return;
        }

        setWallet((w) =>
          w.address === summary.address &&
          w.balanceUgnot === summary.balanceUgnot
            ? w
            : {
                ...w,
                address: summary.address,
                balanceUgnot: summary.balanceUgnot,
                chainId: summary.chainId,
              },
        );
      } catch {
        /* Import/iteration failure: retry on the next tick. */
      }
    };

    const id = window.setInterval(() => void tick(), ACCOUNT_POLL_MS);
    return () => {
      cancelled = true;
      window.clearInterval(id);
    };
  }, [wallet.status]);

  const value = useMemo<AppContextApi>(
    () => ({
      mode,
      setMode,
      liveAvailable: LIVE_MODE_AVAILABLE,
      wallet,
      connect,
      disconnect,
      isDemo: mode === "demo",
    }),
    [mode, setMode, wallet, connect, disconnect],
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

export function useMode(): { mode: AppMode; isDemo: boolean } {
  const { mode, isDemo } = useApp();
  return { mode, isDemo };
}
