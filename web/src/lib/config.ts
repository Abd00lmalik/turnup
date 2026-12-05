/**
 * Runtime configuration. Static analysis of the Vite environment with safe
 * defaults for the Onyx testnet. All values are compile-time constants.
 */

export const GNO_RPC_URL =
  import.meta.env.VITE_GNO_RPC_URL ??
  "https://rpc.onyx.testnets.gno.land:443";

export const CHAIN_ID = import.meta.env.VITE_CHAIN_ID ?? "onyx-1";

/**
 * Deployed realm path (e.g. "gno.land/r/g1xxx…/turnup"). Empty until the
 * realm is actually deployed — the app then runs in the clearly-labeled
 * demo mode and refuses to pretend otherwise.
 */
export const REALM_PATH = import.meta.env.VITE_REALM_PATH ?? "";

export const LIVE_MODE_AVAILABLE = REALM_PATH.length > 0;
