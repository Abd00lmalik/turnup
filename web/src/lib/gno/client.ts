import { GnoJSONRPCProvider } from "@gnolang/gno-js-client";
import { GNO_RPC_URL } from "@/lib/config";

/**
 * Singleton provider for all read-only chain access (Onyx by default).
 * The provider is created once and reused across the app.
 *
 * RELIABILITY: the per-request RPC timeout lives in
 * `@/lib/gno/fetchShim` (aliased over `cross-fetch`), so EVERY request
 * the provider issues is bounded - a stalled Onyx connection rejects
 * with a TimeoutError instead of hanging forever, which is what caused
 * the endless-skeleton freeze after event creation.
 */

export type GnoProvider = GnoJSONRPCProvider;

let providerPromise: Promise<GnoProvider> | null = null;

export function getGnoProvider(): Promise<GnoProvider> {
  if (!providerPromise) {
    providerPromise = GnoJSONRPCProvider.create(GNO_RPC_URL).catch((err) => {
      providerPromise = null; /* allow retry on transient failures */
      throw err;
    });
  }
  return providerPromise;
}

export type { GnoJSONRPCProvider };
