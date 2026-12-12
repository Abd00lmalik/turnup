import { GNO_RPC_URL } from "@/lib/config";

/**
 * Guarded fetch shim for `cross-fetch` (Vite alias).
 *
 * WHY THIS EXISTS: the tm2 RPC client imports `fetch` from the
 * `cross-fetch` ponyfill, whose browser build captures the native
 * `fetch` reference at module-evaluation time. Reassigning
 * `window.fetch` afterwards (the original attempt) has no effect on it -
 * during a real Onyx outage the chain request then hangs forever with
 * no abort, and the UI shows endless skeletons (the reported freeze).
 *
 * This module is aliased in vite.config.ts in place of `cross-fetch`
 * and applies the RPC timeout on every call it handles, by resolving
 * the live `window.fetch` at CALL time and attaching a bounded abort
 * signal to requests that go to the Gno RPC origin. Every other origin
 * keeps the platform's default fetch behavior.
 */

/** Hard ceiling for one RPC round-trip (abci_query / tx lookups).
 *
 * Healthy Onyx reads answer in ~200-700ms; 8s is generous headroom for
 * congestion while keeping the total first-load wait during a hard outage
 * (this timeout x the query retry budget) short enough that the section
 * error states appear within seconds instead of the minute-plus skeleton
 * freeze the owner reported. Reads that need longer than this are treated
 * as failed and retried - never hung. */
export const RPC_TIMEOUT_MS = 8_000;

const RPC_URL_PREFIX = GNO_RPC_URL.replace(/\/+$/, "");

function requestUrl(input: RequestInfo | URL): string {
  if (typeof input === "string") return input;
  if (input instanceof URL) return input.toString();
  return input.url;
}

type FetchArgs = [input: RequestInfo | URL, init?: RequestInit];

/**
 * Combine the caller's signal with the timeout. Prefers the native
 * AbortSignal.any; falls back to a manual combiner (jsdom and older
 * engines). The resulting signal aborts as soon as EITHER source
 * aborts, so a caller-cancelled request still cancels instantly.
 */
function combineWithTimeout(existing: AbortSignal | undefined, timeoutMs: number): AbortSignal {
  const timeoutSignal = AbortSignal.timeout(timeoutMs);
  if (!existing) return timeoutSignal;
  if (typeof AbortSignal.any === "function") {
    return AbortSignal.any([existing, timeoutSignal]);
  }
  const controller = new AbortController();
  const abortNow = (reason?: unknown) => controller.abort(reason);
  const forward = () => abortNow(existing.reason);
  if (existing.aborted) forward();
  else existing.addEventListener("abort", forward, { once: true });
  timeoutSignal.addEventListener(
    "abort",
    () => abortNow(timeoutSignal.reason),
    { once: true },
  );
  return controller.signal;
}

function guardedFetch(...[input, init]: FetchArgs): Promise<Response> {
  const url = requestUrl(input);

  /* Only bound requests that go to the configured Gno RPC; everything
     else (fonts, wallet bridge, Geoapify) keeps default behavior. */
  if (!url.startsWith(RPC_URL_PREFIX)) {
    return window.fetch(input, init);
  }

  const signal = combineWithTimeout(init?.signal ?? undefined, RPC_TIMEOUT_MS);
  return window.fetch(input, { ...init, signal });
}

export default guardedFetch;
export const fetch = guardedFetch;

/* cross-fetch also exposes the fetch primitives; re-export the live
   globals so any consumer of the named exports keeps working. */
export const Headers = globalThis.Headers;
export const Request = globalThis.Request;
export const Response = globalThis.Response;
