import { useQueryClient } from "@tanstack/react-query";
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
 * Hard zombie ceiling for the whole connect flow. Adena's establish
 * prompt waits for the HUMAN, so 45s was too short for a slow user; the
 * adapter now bounds and retries every machine step itself
 * (readAccountWithRetry), and this race only exists to end true zombie
 * states (extension killed mid-prompt) instead of spinning forever.
 */
export const CONNECT_TIMEOUT_MS = 150_000;

/** Reject with a TimeoutError after ms. */
function timeout(ms: number, label: string): Promise<never> {
  return new Promise((_resolve, reject) => {
    setTimeout(() => reject(new Error(label)), ms);
  });
}

export function AppProvider({ children }: { children: ReactNode }) {
  const [wallet, setWallet] = useState<WalletState>({ status: "disconnected" });
  const qc = useQueryClient();

  /* One connect at a time: repeated clicks while a prompt is open must
     never fire a second AddEstablish (Adena would answer 1001 busy - or
     worse, queue a second popup after the first was approved). */
  const connectingRef = useRef(false);

  /**
   * Connect the real Adena wallet: extension check -> explicit approval
   * (AddEstablish, bounded by the human's own pace) -> actual account
   * (GetAccount, per-attempt bounded and retried across Adena's
   * post-approval propagation window) -> chain check. Every failure mode
   * (not installed, rejected prompt, locked wallet, missing account,
   * wrong network, extension/network error) leaves the app disconnected
   * with a user-facing message. Nothing is ever simulated.
   */
  const connect = useCallback(async () => {
    if (connectingRef.current) return;
    connectingRef.current = true;
    setWallet((w) => ({ ...w, status: "connecting", error: undefined }));

    const { adenaInstalled } = await import("@/lib/wallet/adena");
    if (!adenaInstalled()) {
      connectingRef.current = false;
      setWallet({
        status: "disconnected",
        error:
          "Adena wallet is not installed. Get it at https://adena.app, the standard wallet for Gno.land.",
      });
      return;
    }

    try {
      const { adenaConnect } = await import("@/lib/wallet/adena");
      /* The loser of this race can settle late (a stalled relay answering
         after the zombie bound already failed the flow); the sink keeps
         that from surfacing as an unhandled rejection. */
      const connectP = adenaConnect();
      connectP.catch(() => {});
      const account = await Promise.race([
        connectP,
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
    } finally {
      connectingRef.current = false;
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
   * Instant account + network reflection while connected. Adena fires
   * "changedAccount" the moment the user switches accounts and
   * "changedNetwork" on a network switch (docs: Detect Events); the poll
   * body re-reads the real account (asserting the chain) so the state
   * follows immediately. A wallet build without events silently falls
   * back to the 8s poll below - no behavior change.
   */
  useEffect(() => {
    if (wallet.status !== "connected") return;

    /* Immediate account re-read used by both events (see pollRef body:
       it follows the real account and enforces the Onyx chain). */
    const triggerAccountRead = () => {
      void pollRef.current?.();
    };

    let off: (() => void) | null = null;
    let offNet: (() => void) | null = null;
    let cancelled = false;
    void (async () => {
      const { adenaOnAccountChanged, adenaOnNetworkChanged } =
        await import("@/lib/wallet/adena");
      if (cancelled) return;
      off = adenaOnAccountChanged(() => {
        /* An account switch changes whose reservations the app may display;
           drop the wallet-scoped caches right away and re-read the account
           so the new address and balance appear immediately (no refresh,
           no second Connect click). */
        void qc.invalidateQueries({ queryKey: ["my-reservations"] });
        void qc.invalidateQueries({ queryKey: ["incoming-offer"] });
        triggerAccountRead();
      });
      offNet = adenaOnNetworkChanged(() => {
        /* The poll body asserts the chain and disconnects with the
           mismatch message when the new network is not Onyx. */
        triggerAccountRead();
      });
    })();

    return () => {
      cancelled = true;
      off?.();
      offNet?.();
    };
    /* qc and pollRef are stable; the effect only runs on status changes. */
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [wallet.status]);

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
