/**
 * Browser polyfill: the @gnolang/gno-js-client RPC layer (v4) uses Node's
 * Buffer API (Buffer.from(...).toString("base64") and friends) inside
 * abciQuery/evaluateExpressionJSON. Browsers have no global Buffer, so
 * every live-mode chain read would throw a ReferenceError. The `buffer`
 * package is the standard browser implementation; install it as a global
 * before the app boots (and before any lazy import of the gno client).
 *
 * Found during live-mode verification against the deployed Onyx realm:
 * the vitest suite runs in Node (Buffer exists) and passed, while the
 * browser threw — see docs/frontend.md (live-mode verification).
 */
import { Buffer } from "buffer";

const g = globalThis as { Buffer?: unknown };

if (typeof g.Buffer === "undefined") {
  g.Buffer = Buffer;
}

export {};
