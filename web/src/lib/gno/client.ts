import { GnoJSONRPCProvider } from "@gnolang/gno-js-client";
import { GNO_RPC_URL } from "@/lib/config";

/**
 * Singleton provider for all read-only chain access (Onyx by default).
 * The provider is created once and reused across the app.
 */
let providerPromise: Promise<GnoJSONRPCProvider> | null = null;

export function getGnoProvider(): Promise<GnoJSONRPCProvider> {
  if (!providerPromise) {
    providerPromise = GnoJSONRPCProvider.create(GNO_RPC_URL).catch((err) => {
      providerPromise = null; /* allow retry on transient failures */
      throw err;
    });
  }
  return providerPromise;
}

export type { GnoJSONRPCProvider };
