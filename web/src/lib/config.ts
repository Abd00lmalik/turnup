/**
 * Runtime configuration. Static analysis of the Vite environment with safe
 * defaults for the Onyx testnet. All values are compile-time constants.
 *
 * Every variable has a working built-in default, so a production build
 * (e.g. Vercel with no environment variables at all) runs against the
 * deployed realm out of the box. Setting a variable overrides its
 * default; setting VITE_REALM_PATH to an explicit empty string forces
 * the clearly-labeled simulated preview.
 */

export const GNO_RPC_URL =
  import.meta.env.VITE_GNO_RPC_URL ??
  "https://rpc.onyx.testnets.gno.land:443";

export const CHAIN_ID = import.meta.env.VITE_CHAIN_ID ?? "onyx-1";

/**
 * Deployed realm path. Defaults to the live TurnUp realm on Onyx
 * (deployed 2026-12-06, tx esMAwCAP7y4bKdgYgjyMFAF5URAsp1USOc/MXYKPMm4=,
 * height 1669082) so production runs on real data without any
 * configuration. An explicitly empty VITE_REALM_PATH opts into the
 * clearly-labeled simulated preview.
 */
export const REALM_PATH =
  import.meta.env.VITE_REALM_PATH ??
  "gno.land/r/g1yuskx807uvzwryy5eg559mxrnrg55hxrwsnspr/turnup";

export const LIVE_MODE_AVAILABLE = REALM_PATH.length > 0;
