import { GnoJSONRPCProvider } from "@gnolang/gno-js-client";
import { GNO_RPC_URL } from "@/lib/config";

/**
 * Singleton provider for all read-only chain access (Onyx by default).
 * The provider is created once and reused across the app.
 *
 * RELIABILITY CONTRACT (added after the post-creation freeze report):
 * every HTTP request this provider issues to the Gno RPC is bounded by a
 * timeout. The Onyx RPC load-balances across nodes that can stall or drop
 * connections under burst load; a stalled fetch never rejects on its own,
 * which used to leave React Query in "loading" forever (endless skeletons)
 * and starved the browser's per-origin connection slots. The guard below
 * aborts stalled RPC requests so they reject, retry, and free their
 * connection for the next one.
 */

/** Hard ceiling for one RPC round-trip (abci_query / tx lookups). */
export const RPC_TIMEOUT_MS = 12_000;

/**
 * Origin prefix every request URL starts with in practice. Compared with
 * startsWith so a trailing-slash difference or a path-joined URL still
 * matches; other origins are left untouched.
 */
const RPC_URL_PREFIX = GNO_RPC_URL.replace(/\/+$/, "");

let fetchGuardInstalled = false;

/** Install the timeout guard on global fetch (idempotent, once per page). */
function installFetchGuard(): void {
  if (fetchGuardInstalled) return;
  fetchGuardInstalled = true;

  const originalFetch = window.fetch.bind(window);
  window.fetch = ((input: RequestInfo | URL, init?: RequestInit) => {
    const url =
      typeof input === "string"
        ? input
        : input instanceof URL
          ? input.toString()
          : input.url;

    /* Only bound requests that go to the configured Gno RPC; everything
       else (fonts, the wallet extension bridge, Google Maps) keeps the
       platform's default behavior. */
    if (!url.startsWith(RPC_URL_PREFIX)) {
      return originalFetch(input, init);
    }

    const existing = init?.signal;
    const timeoutSignal = AbortSignal.timeout(RPC_TIMEOUT_MS);
    const signal = existing ? AbortSignal.any([existing, timeoutSignal]) : timeoutSignal;
    return originalFetch(input, { ...init, signal });
  }) as typeof window.fetch;
}

export type GnoProvider = GnoJSONRPCProvider;

let providerPromise: Promise<GnoProvider> | null = null;

export function getGnoProvider(): Promise<GnoProvider> {
  if (!providerPromise) {
    installFetchGuard();
    providerPromise = GnoJSONRPCProvider.create(GNO_RPC_URL).catch((err) => {
      providerPromise = null; /* allow retry on transient failures */
      throw err;
    });
  }
  return providerPromise;
}

export type { GnoJSONRPCProvider };
