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
 *  - "demo": all data comes from the clearly-labeled demo dataset; the
 *    wallet is a simulated demo wallet. No blockchain interaction happens.
 *  - "live": reads come from the realm via the Onyx RPC and writes are
 *    signed with the connected Adena wallet. Only selectable when a realm
 *    path is configured (VITE_REALM_PATH).
 *
 * The mode is intentionally separate from wallet connection state so the
 * UI can label demo data independently of whether a wallet is plugged in.
 */

export type AppMode = "demo" | "live";

export interface WalletState {
  status: "disconnected" | "connecting" | "connected";
  address?: string;
  /** Integer ugnot. */
  balanceUgnot?: number;
  chainId?: string;
  /** Adapter error message (connection failure, rejected request…). */
  error?: string;
}

export interface AppContextApi {
  mode: AppMode;
  setMode: (mode: AppMode) => void;
  liveAvailable: boolean;
  wallet: WalletState;
  connect: () => Promise<void>;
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
      ? { status: "connected", address: DEMO_WALLET.address, chainId: "demo" }
      : { status: "disconnected" };
  });

  const setMode = useCallback((next: AppMode) => {
    if (next === "live" && !LIVE_MODE_AVAILABLE) return;
    setModeState(next);
    localStorage.setItem(MODE_STORAGE_KEY, next);
    /* Mode switch invalidates any wallet session — reconnect explicitly. */
    sessionStorage.removeItem(DEMO_SESSION_KEY);
    setWallet({ status: "disconnected" });
  }, []);

  /**
   * Wallet connection. Demo mode simulates (clearly labeled). Live mode
   * connects through the Adena browser extension (establish → account →
   * chain check).
   */
  const connect = useCallback(async () => {
    if (mode === "demo") {
      setWallet((w) => ({ ...w, status: "connecting", error: undefined }));
      /* Simulated latency keeps the UI honest about it being a flow. */
      await new Promise((r) => setTimeout(r, 500));
      /* Balance is served by the demo store query (see useDemoBalance). */
      sessionStorage.setItem(DEMO_SESSION_KEY, "1");
      setWallet({
        status: "connected",
        address: DEMO_WALLET.address,
        chainId: "demo",
      });
      return;
    }
    /* Live mode: Adena extension. */
    setWallet((w) => ({ ...w, status: "connecting", error: undefined }));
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
  }, [mode]);

  const disconnect = useCallback(() => {
    sessionStorage.removeItem(DEMO_SESSION_KEY);
    setWallet({ status: "disconnected" });
  }, []);

  /* Keep the demo balance fresh if the user flips modes/pages. */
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
