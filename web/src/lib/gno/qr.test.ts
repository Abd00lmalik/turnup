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
