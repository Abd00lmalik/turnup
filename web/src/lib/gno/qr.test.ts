import { describe, expect, it } from "vitest";
import {
  buildCheckInPayload,
  parseCheckInPayload,
} from "@/lib/gno/qr";

describe("parseCheckInPayload", () => {
  it("parses the realm-issued format", () => {
    expect(parseCheckInPayload("turnup://checkin/42/abc-secret")).toEqual({
      eventId: 42,
      secret: "abc-secret",
    });
  });

  it("parses a bare payload (manual entry convenience)", () => {
    expect(parseCheckInPayload("7/s3cret")).toEqual({
      eventId: 7,
      secret: "s3cret",
    });
  });

  it("trims whitespace", () => {
    expect(parseCheckInPayload("  turnup://checkin/1/x  ")).toEqual({
      eventId: 1,
      secret: "x",
    });
  });

  it("rejects malformed payloads", () => {
    expect(parseCheckInPayload("")).toBeNull();
    expect(parseCheckInPayload("turnup://checkin/")).toBeNull();
    expect(parseCheckInPayload("turnup://checkin/1/")).toBeNull();
    expect(parseCheckInPayload("turnup://checkin/1/a/b")).toBeNull();
    expect(parseCheckInPayload("turnup://checkin/zero/abc")).toBeNull();
    expect(parseCheckInPayload("turnup://checkin/0/abc")).toBeNull();
    expect(parseCheckInPayload("http://example.com")).toBeNull();
  });

  it("round-trips build → parse", () => {
    const payload = buildCheckInPayload(9, "demo-s0ynjv9h87");
    expect(parseCheckInPayload(payload)).toEqual({
      eventId: 9,
      secret: "demo-s0ynjv9h87",
    });
  });
});

describe("QR isolation between events (Phase 4)", () => {
  it("embeds the event ID in every payload, so two events never share a QR", () => {
    /* Even an organizer reusing the same secret string across events
       produces distinct payloads - the event ID is part of the payload
       and the realm's CheckIn binds the secret to that event alone. */
    const a = buildCheckInPayload(101, "reused-secret-0001");
    const b = buildCheckInPayload(202, "reused-secret-0001");
    expect(a).not.toBe(b);

    const parsedA = parseCheckInPayload(a)!;
    const parsedB = parseCheckInPayload(b)!;
    expect(parsedA.eventId).toBe(101);
    expect(parsedB.eventId).toBe(202);
    expect(parsedA.secret).toBe(parsedB.secret);

    /* A scanner extracts the exact event to authorize: Event A's payload
       can only ever produce a CheckIn(101, …) call, never 202. */
    expect(parsedA.eventId).not.toBe(parsedB.eventId);
  });

  it("cannot be tricked into checking in to another event by a crafted suffix", () => {
    /* Payloads are strict: no extra path segments, no zero/negative IDs.
       A QR from Event A cannot be re-written mid-scan to target B. */
    expect(parseCheckInPayload("turnup://checkin/1/secret/2/other")).toBeNull();
    expect(parseCheckInPayload("turnup://checkin/-5/secret")).toBeNull();
    expect(parseCheckInPayload("turnup://checkin/1.5/secret")).toBeNull();
  });

  it("generates a unique high-entropy secret for every event", async () => {
    const { generateCheckInSecret } = await import("@/lib/gno/tx");
    const secrets = new Set<string>();
    for (let i = 0; i < 200; i++) {
      const secret = generateCheckInSecret();
      expect(secret).toMatch(/^tu-/);
      expect(secret.length).toBeGreaterThanOrEqual(22);
      secrets.add(secret);
    }
    /* 200 draws from a 128-bit source must be collision-free - Math.random
       or timestamps would fail this by construction. */
    expect(secrets.size).toBe(200);
  });

  it("secrets never contain predictable inputs (no timestamps or counters alone)", async () => {
    const { generateCheckInSecret } = await import("@/lib/gno/tx");
    const a = generateCheckInSecret();
    const b = generateCheckInSecret();
    /* Two secrets generated back-to-back share no prefix beyond the
       scheme marker - a timestamp-based scheme would. */
    expect(a.slice(0, 10)).not.toBe(b.slice(0, 10));
  });
});
