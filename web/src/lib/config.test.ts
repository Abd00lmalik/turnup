import { afterEach, describe, expect, it, vi } from "vitest";

/**
 * The app must run on the deployed realm out of the box: every config
 * value carries a working built-in default, so a production build with
 * NO environment variables (e.g. a bare Vercel project) reads live data
 * from Onyx.
 */
describe("runtime config defaults", () => {
  afterEach(() => {
    vi.resetModules();
    vi.unstubAllEnvs();
  });

  it("defaults to the deployed Onyx realm with no env at all", async () => {
    vi.resetModules();
    vi.stubEnv("VITE_REALM_PATH", undefined);
    const { REALM_PATH, GNO_RPC_URL, CHAIN_ID } = await import("@/lib/config");

    expect(REALM_PATH).toBe(
      "gno.land/r/g1yuskx807uvzwryy5eg559mxrnrg55hxrwsnspr/turnup",
    );
    expect(GNO_RPC_URL).toBe("https://rpc.onyx.testnets.gno.land:443");
    expect(CHAIN_ID).toBe("onyx-1");
  });

  it("a custom VITE_REALM_PATH overrides the default", async () => {
    vi.resetModules();
    vi.stubEnv("VITE_REALM_PATH", "gno.land/r/g1custom/realm");
    const { REALM_PATH } = await import("@/lib/config");

    expect(REALM_PATH).toBe("gno.land/r/g1custom/realm");
  });
});
