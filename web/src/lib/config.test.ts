import { afterEach, describe, expect, it, vi } from "vitest";

/**
 * The app must run on the deployed realm out of the box: every config
 * value carries a working built-in default, so a production build with
 * NO environment variables (e.g. a bare Vercel project) reads live data
 * from Onyx instead of falling into the simulated preview. An explicitly
 * empty VITE_REALM_PATH is the only way to opt into the preview.
 */
describe("runtime config defaults", () => {
  afterEach(() => {
    vi.resetModules();
    vi.unstubAllEnvs();
  });

  it("defaults to the deployed Onyx realm (live mode with no env at all)", async () => {
    vi.resetModules();
    vi.stubEnv("VITE_REALM_PATH", undefined);
    const { REALM_PATH, LIVE_MODE_AVAILABLE, GNO_RPC_URL, CHAIN_ID } =
      await import("@/lib/config");

    expect(REALM_PATH).toBe(
      "gno.land/r/g1yuskx807uvzwryy5eg559mxrnrg55hxrwsnspr/turnup",
    );
    expect(LIVE_MODE_AVAILABLE).toBe(true);
    expect(GNO_RPC_URL).toBe("https://rpc.onyx.testnets.gno.land:443");
    expect(CHAIN_ID).toBe("onyx-1");
  });

  it("an explicitly empty VITE_REALM_PATH forces the simulated preview", async () => {
    vi.resetModules();
    vi.stubEnv("VITE_REALM_PATH", "");
    const { REALM_PATH, LIVE_MODE_AVAILABLE } = await import("@/lib/config");

    expect(REALM_PATH).toBe("");
    expect(LIVE_MODE_AVAILABLE).toBe(false);
  });

  it("a custom VITE_REALM_PATH overrides the default", async () => {
    vi.resetModules();
    vi.stubEnv("VITE_REALM_PATH", "gno.land/r/g1custom/realm");
    const { REALM_PATH } = await import("@/lib/config");

    expect(REALM_PATH).toBe("gno.land/r/g1custom/realm");
  });
});
