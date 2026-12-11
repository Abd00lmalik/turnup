import { afterEach, describe, expect, it, vi } from "vitest";

/**
 * The guarded cross-fetch shim: requests to the Gno RPC origin carry a
 * bounded abort signal; every other origin is passed through untouched.
 * This is the layer that guarantees loading states terminate - during a
 * real Onyx outage the chain requests must reject (TimeoutError), not
 * hang forever.
 */

const ORIGINAL_FETCH = window.fetch;

afterEach(() => {
  window.fetch = ORIGINAL_FETCH;
  vi.restoreAllMocks();
});

describe("fetchShim (cross-fetch alias)", () => {
  it("attaches an AbortSignal timeout to Gno RPC requests", async () => {
    const signals: Array<AbortSignal | null | undefined> = [];
    window.fetch = ((_input: RequestInfo | URL, init?: RequestInit) => {
      signals.push(init?.signal);
      return Promise.resolve(new Response("{}", { status: 200 }));
    }) as typeof fetch;

    const shim = (await import("@/lib/gno/fetchShim")).default;
    await shim("https://rpc.onyx.testnets.gno.land:443", { method: "POST" });

    expect(signals).toHaveLength(1);
    expect(signals[0]).toBeInstanceOf(AbortSignal);
    expect(signals[0]?.aborted).toBe(false); /* within the budget */
  });

  it("does not touch requests to other origins", async () => {
    const signals: Array<AbortSignal | null | undefined> = [];
    window.fetch = ((_input: RequestInfo | URL, init?: RequestInit) => {
      signals.push(init?.signal ?? null);
      return Promise.resolve(new Response("{}", { status: 200 }));
    }) as typeof fetch;

    const shim = (await import("@/lib/gno/fetchShim")).default;
    await shim("https://example.org/picture.png");

    expect(signals).toHaveLength(1);
    expect(signals[0]).toBeNull(); /* platform default, no injected signal */
  });

  it("preserves an existing caller signal (races both)", async () => {
    const seen: Array<AbortSignal | null | undefined> = [];
    window.fetch = ((_input: RequestInfo | URL, init?: RequestInit) => {
      seen.push(init?.signal ?? null);
      return new Promise((_resolve, reject) => {
        /* reject as soon as the combined signal fires */
        init?.signal?.addEventListener("abort", () =>
          reject(new DOMException("Aborted", "AbortError")),
        );
      });
    }) as typeof fetch;

    const caller = new AbortController();
    const shim = (await import("@/lib/gno/fetchShim")).default;
    const request = shim("https://rpc.onyx.testnets.gno.land:443", {
      method: "POST",
      signal: caller.signal,
    });
    caller.abort();
    await expect(request).rejects.toMatchObject({ name: "AbortError" });
    expect(seen[0]).toBeInstanceOf(AbortSignal);
  });
});
