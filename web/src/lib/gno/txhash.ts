/**
 * Transaction-hash normalization between Adena and the Onyx RPC.
 *
 * Adena returns the tx hash as base64 (e.g. "esMAwCAP7y4…="), while the
 * tm2 provider's `getTransaction` expects a lowercase hex string (no
 * prefix). Hashes are opaque byte arrays; only their encoding differs.
 */

/** 32 bytes of SHA-256 as 64 hex chars (either case). */
const HEX_RE = /^[0-9a-fA-F]{64}$/;

function bytesToHex(bytes: Uint8Array): string {
  return Array.from(bytes, (b) => b.toString(16).padStart(2, "0")).join("");
}

function base64ToBytes(value: string): Uint8Array | null {
  try {
    const bin = atob(value);
    const bytes = new Uint8Array(bin.length);
    for (let i = 0; i < bin.length; i++) bytes[i] = bin.charCodeAt(i);
    return bytes;
  } catch {
    return null;
  }
}

/**
 * Normalize any Adena-returned tx hash to the lowercase hex form the
 * RPC `tx` endpoint wants. Accepts base64 (Adena), hex with or without
 * an 0x prefix; returns "" when the value is not a usable hash.
 */
export function normalizeTxHash(raw: string): string {
  const value = raw?.trim() ?? "";
  if (!value) return "";

  const unprefixed = value.startsWith("0x") || value.startsWith("0X")
    ? value.slice(2)
    : value;
  if (HEX_RE.test(unprefixed)) return unprefixed.toLowerCase();

  const bytes = base64ToBytes(value);
  if (bytes && bytes.length >= 16) return bytesToHex(bytes);
  return "";
}

/**
 * Extract the most user-friendly message from a failed transaction's
 * deliver_tx log. Realm panics surface as "panic: turnup: <message>"
 * inside a longer tendermint log; the raw log is the fallback.
 */
export function parseRealmFailureLog(log: string): string {
  if (!log) return "The transaction failed on-chain.";
  /* "panic: turnup: one reservation per wallet per event" (possibly
     wrapped in quotes / escaped by the RPC layer). */
  const panic = /panic:\s*(?:\\n|\n)*\s*"?([^"\\]+?)"?\s*(?:\\n|\n|$)/.exec(log);
  if (panic?.[1]) return panic[1].trim();
  /* Compact result log: "msg:0,success:false,log:<reason>,events:[]" */
  const compact = /success:false,log:([^,]+)/.exec(log);
  if (compact?.[1]) return compact[1].trim();
  /* Keep it short: the first meaningful line. */
  const firstLine = log
    .split(/\\n|\n/)
    .map((l) => l.trim())
    .find((l) => l.length > 0 && !l.startsWith("--"));
  return firstLine ?? log.slice(0, 140);
}
