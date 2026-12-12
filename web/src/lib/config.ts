/**
 * Runtime configuration. Static analysis of the Vite environment with safe
 * defaults for the Onyx testnet. All values are compile-time constants.
 *
 * Every variable has a working built-in default, so a production build
 * (e.g. Vercel with no environment variables at all) runs against the
 * deployed realm out of the box. Setting a variable overrides its
 * default.
 */

export const GNO_RPC_URL =
  import.meta.env.VITE_GNO_RPC_URL ??
  "https://rpc.onyx.testnets.gno.land:443";

export const CHAIN_ID = import.meta.env.VITE_CHAIN_ID ?? "onyx-1";

/**
 * Deployed realm path. Defaults to the live TurnUp realm on Onyx
 * (deployed 2026-12-06, tx esMAwCAP7y4bKdgYgjyMFAF5URAsp1USOc/MXYKPMm4=,
 * height 1669082) so production runs on real data without any
 * configuration.
 */
export const REALM_PATH =
  import.meta.env.VITE_REALM_PATH ??
  "gno.land/r/g1yuskx807uvzwryy5eg559mxrnrg55hxrwsnspr/turnup";

/**
 * Geoapify key (location autocomplete in the create form). Browser-side
 * BY DESIGN: create it in the Geoapify dashboard, restrict it to your
 * HTTP referrers there and stay in the free daily quota. Empty =
 * autocomplete is unavailable and the location field stays manual.
 */
export const GEOAPIFY_API_KEY: string =
  import.meta.env.VITE_GEOAPIFY_API_KEY ?? "";
