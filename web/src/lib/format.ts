/**
 * Display formatting for chain values.
 *
 * IMPORTANT: these functions only *display* what the contract already
 * decided (statuses, amounts in ugnot, unix seconds). No financial rule is
 * ever computed here.
 */

import { UGNOT_PER_GNOT } from "@/lib/gno/constants";

/**
 * Format an integer ugnot amount as a GNOT string for display.
 * 5_000_000 -> "5"    2_500_000 -> "2.5"    1_234_500 -> "1.2345"
 */
export function formatGnot(ugnot: number): string {
  const gnot = ugnot / UGNOT_PER_GNOT;
  if (Number.isInteger(gnot)) return gnot.toLocaleString("en-US");
  /* Trim to at most 6 decimals without trailing zeros. */
  const fixed = gnot.toFixed(6).replace(/0+$/, "").replace(/\.$/, "");
  return Number(fixed).toLocaleString("en-US", {
    maximumFractionDigits: 6,
  });
}

/** ugnot amount with explicit unit, e.g. "5 GNOT". */
export function formatGnotUnit(ugnot: number): string {
  return `${formatGnot(ugnot)} GNOT`;
}

/** Short local date + time for a unix-seconds timestamp. */
export function formatDateTime(unixSec: number): string {
  return new Date(unixSec * 1000).toLocaleString("en-US", {
    weekday: "short",
    month: "short",
    day: "numeric",
    year: "numeric",
    hour: "numeric",
    minute: "2-digit",
  });
}

/** Date-only short format. */
export function formatDate(unixSec: number): string {
  return new Date(unixSec * 1000).toLocaleDateString("en-US", {
    month: "short",
    day: "numeric",
    year: "numeric",
  });
}

/** Time-only short format. */
export function formatTime(unixSec: number): string {
  return new Date(unixSec * 1000).toLocaleTimeString("en-US", {
    hour: "numeric",
    minute: "2-digit",
  });
}

export interface CountdownParts {
  days: number;
  hours: number;
  minutes: number;
  seconds: number;
  total: number; // remaining ms (negative = past)
}

/** Countdown parts between now (ms) and a unix-seconds target. */
export function countdownParts(unixSecTarget: number, nowMs: number): CountdownParts {
  const diff = unixSecTarget * 1000 - nowMs;
  const clamped = Math.max(0, diff);
  return {
    days: Math.floor(clamped / 86_400_000),
    hours: Math.floor(clamped / 3_600_000) % 24,
    minutes: Math.floor(clamped / 60_000) % 60,
    seconds: Math.floor(clamped / 1_000) % 60,
    total: diff,
  };
}

/** g1abcdef… shortened address for tight UI spots. */
export function shortAddress(addr: string, lead = 6, tail = 4): string {
  if (!addr) return "";
  if (addr.length <= lead + tail + 1) return addr;
  return `${addr.slice(0, lead)}…${addr.slice(-tail)}`;
}

/** Copy helper with a best-effort legacy fallback. Returns success. */
export async function copyText(text: string): Promise<boolean> {
  try {
    await navigator.clipboard.writeText(text);
    return true;
  } catch {
    try {
      const el = document.createElement("textarea");
      el.value = text;
      el.setAttribute("readonly", "");
      el.style.position = "fixed";
      el.style.opacity = "0";
      document.body.appendChild(el);
      el.select();
      const ok = document.execCommand("copy");
      document.body.removeChild(el);
      return ok;
    } catch {
      return false;
    }
  }
}

/** Structural check for a g1… bech32 Gno address (full validation is on-chain). */
export function looksLikeAddress(a: string): boolean {
  return /^g1[a-z0-9]{38}$/.test(a);
}
