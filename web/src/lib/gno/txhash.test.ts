import { describe, expect, it } from "vitest";
import { normalizeTxHash, parseRealmFailureLog } from "@/lib/gno/txhash";

/**
 * Adena returns tx hashes as base64 while the Onyx RPC `tx` endpoint
 * wants lowercase hex; failed transactions surface the realm panic in
 * the deliver_tx log. Both must be normalized faithfully.
 */

describe("normalizeTxHash", () => {
  it("converts Adena's base64 hash to lowercase hex", () => {
    /* The deployed realm's tx hash (base64) and its hex form. */
    expect(normalizeTxHash("esMAwCAP7y4bKdgYgjyMFAF5URAsp1USOc/MXYKPMm4=")).toBe(
      "7ac300c0200fef2e1b29d818823c8c14017951102ca7551239cfcc5d828f326e",
    );
  });

  it("passes through a 64-char lowercase hex hash unchanged", () => {
    const hex = "7ac300c0200fef2e1b29d818823c8c14017951102ca7551239cfcc5d828f326e";
    expect(normalizeTxHash(hex)).toBe(hex);
  });

  it("accepts an 0x-prefixed hex hash", () => {
    expect(normalizeTxHash("0x7ac300c0200fef2e1b29d818823c8c14017951102ca7551239cfcc5d828f326e")).toBe(
      "7ac300c0200fef2e1b29d818823c8c14017951102ca7551239cfcc5d828f326e",
    );
  });

  it("uppercases hex input is normalized to lowercase", () => {
    expect(normalizeTxHash("7AC300C0200FEF2E1B29D818823C8C14017951102CA7551239CFCC5D828F326E")).toBe(
      "7ac300c0200fef2e1b29d818823c8c14017951102ca7551239cfcc5d828f326e",
    );
  });

  it("returns an empty string for unusable values", () => {
    expect(normalizeTxHash("")).toBe("");
    expect(normalizeTxHash("not-a-hash")).toBe("");
    expect(normalizeTxHash("   ")).toBe("");
    /* Truncated / not base64-decodable to a hash-sized byte array. */
    expect(normalizeTxHash("abc")).toBe("");
  });
});

describe("parseRealmFailureLog", () => {
  it("extracts the realm panic message from a deliver_tx log", () => {
    const log =
      'msg:0,success:false,log:"panic: turnup: one reservation per wallet per event\\n\\nstack trace..."';
    expect(parseRealmFailureLog(log)).toBe(
      "turnup: one reservation per wallet per event",
    );
  });

  it("extracts the reason from the compact success:false form", () => {
    expect(parseRealmFailureLog("msg:0,success:false,log:not enough fee,events:[]")).toBe(
      "not enough fee",
    );
  });

  it("falls back to the first meaningful line for foreign shapes", () => {
    expect(parseRealmFailureLog("--= Error =--\nData: something\nrest")).toBe(
      "Data: something",
    );
  });

  it("handles an empty log", () => {
    expect(parseRealmFailureLog("")).toBe("The transaction failed on-chain.");
  });
});
