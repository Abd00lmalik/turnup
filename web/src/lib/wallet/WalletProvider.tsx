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
import { DEMO_WALLET } from "@/lib/demo/user";

/**
 * App mode:
 *  - "demo": all data comes from the clearly-labeled demo dataset. No
 *    blockchain interaction happens.
 *  - "live": reads come from the realm via the Onyx RPC and writes are
 *    signed with the connected Adena wallet. Only selectable when a realm
 *    path is configured (VITE_REALM_PATH).
 *
 * The mode is intentionally separate from wallet connection state so the
 * UI can label demo data independently of whether a wallet is plugged in.
 * A real Adena wallet can be connected while the app still shows demo data
 * (the wallet chip then shows the real address and balance).
 */

export type AppMode = "demo" | "live";

/** Which wallet backs the connection. */
export type WalletKind = "adena" | "demo";

export interface WalletState {
  status: "disconnected" | "connecting" | "connected";
  /** Which wallet is (being) connected. */
  kind?: WalletKind;
  address?: string;
  /** Integer ugnot. */
  balanceUgnot?: number;
  chainId?: string;
  /** Adapter error message (connection failure, rejected request...). */
  error?: string;
}

export interface AppContextApi {
  mode: AppMode;
  setMode: (mode: AppMode) => void;
  liveAvailable: boolean;
  wallet: WalletState;
  /**
   * Connect a wallet.
   *
   * Without an argument: prefer a real Adena wallet when one is injected in
   * the browser; only fall back to the clearly-labeled demo wallet while
   * the app runs on demo data. In live mode a missing Adena is an error,
   * never a silent demo connection.
   *
   * With an explicit kind: connect exactly that wallet ("demo" is rejected
   * outside demo mode).
   */
  connect: (kind?: WalletKind) => Promise<void>;
  disconnect: () => void;
  /** True while the app runs on demo data. */
  isDemo: boolean;
}

const AppContext = createContext<AppContextApi | null>(null);

const MODE_STORAGE_KEY = "turnup.mode";
/* Demo wallet session persists across reloads (like a real wallet
   remembering an approved site). Cleared on disconnect/mode switch. */
const DEMO_SESSION_KEY = "turnup.demoWallet";

export function AppProvider({ children }: { children: ReactNode }) {
  const [mode, setModeState] = useState<AppMode>(() => {
    const stored = localStorage.getItem(MODE_STORAGE_KEY);
    return stored === "live" && LIVE_MODE_AVAILABLE ? "live" : "demo";
  });
  const [wallet, setWallet] = useState<WalletState>(() => {
    const demoSession = sessionStorage.getItem(DEMO_SESSION_KEY) === "1";
    return demoSession
      ? {
          status: "connected",
          kind: "demo",
          address: DEMO_WALLET.address,
          chainId: "demo",
        }
      : { status: "disconnected" };
  });

  const setMode = useCallback((next: AppMode) => {
    if (next === "live" && !LIVE_MODE_AVAILABLE) return;
    setModeState(next);
    localStorage.setItem(MODE_STORAGE_KEY, next);
    /* Mode switch invalidates any wallet session - reconnect explicitly. */
    sessionStorage.removeItem(DEMO_SESSION_KEY);
    setWallet({ status: "disconnected" });
  }, []);

  /**
   * Wallet connection. Real wallets win: Adena is used whenever it is
   * injected in the browser. The demo wallet is only reachable while the
   * app runs on demo data, and only when no real wallet was detected (or
   * the user explicitly picked it from the wallet picker).
   */
  const connect = useCallback(
    async (requested?: WalletKind) => {
      const { adenaInstalled } = await import("@/lib/wallet/adena");
      const hasAdena = adenaInstalled();

      let kind: WalletKind;
      if (requested === "adena" || requested === "demo") {
        kind = requested;
      } else if (hasAdena) {
        kind = "adena";
      } else if (mode === "demo") {
        kind = "demo";
      } else {
        /* Live mode with no compatible wallet: never a silent demo. */
        setWallet({
          status: "disconnected",
          error:
            "Adena wallet is not installed. Get it at https://adena.app, the standard wallet for Gno.land.",
        });
        return;
      }

      if (kind === "demo" && mode === "live") {
        setWallet({
          status: "disconnected",
          error: "The demo wallet is only available while the app runs in demo mode.",
        });
        return;
      }

      if (kind === "demo") {
        setWallet((w) => ({
          ...w,
          status: "connecting",
          kind: "demo",
          error: undefined,
        }));
        /* Simulated latency keeps the UI honest about it being a flow. */
        await new Promise((r) => setTimeout(r, 500));
        /* Balance is served by the demo store query (see useDemoBalance). */
        sessionStorage.setItem(DEMO_SESSION_KEY, "1");
        setWallet({
          status: "connected",
          kind: "demo",
          address: DEMO_WALLET.address,
          chainId: "demo",
        });
        return;
      }

      /* Real wallet: Adena extension (establish -> account -> chain check). */
      setWallet((w) => ({
        ...w,
        status: "connecting",
        kind: "adena",
        error: undefined,
      }));
      try {
        const { adenaConnect } = await import("@/lib/wallet/adena");
        const account = await adenaConnect();
        setWallet({
          status: "connected",
          kind: "adena",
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
    },
    [mode],
  );

  const disconnect = useCallback(() => {
    sessionStorage.removeItem(DEMO_SESSION_KEY);
    setWallet({ status: "disconnected" });
  }, []);

  /* Reflect the mode on <html> so any surface can label demo data. */
  useEffect(() => {
    document.documentElement.dataset.mode = mode;
  }, [mode]);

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
