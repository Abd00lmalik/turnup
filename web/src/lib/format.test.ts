import { describe, expect, it } from "vitest";
import {
  countdownParts,
  formatGnot,
  shortAddress,
} from "@/lib/format";

describe("formatGnot (ugnot → GNOT display)", () => {
  it("formats whole GNOT without decimals", () => {
    expect(formatGnot(5_000_000)).toBe("5");
    expect(formatGnot(0)).toBe("0");
  });

  it("formats fractional amounts without trailing zeros", () => {
    expect(formatGnot(2_500_000)).toBe("2.5");
    expect(formatGnot(1_234_500)).toBe("1.2345");
  });

  it("keeps six decimals when needed", () => {
    expect(formatGnot(1_000_001)).toBe("1.000001");
  });

  it("groups thousands", () => {
    expect(formatGnot(1_500_000_000)).toContain(",");
  });
});

describe("shortAddress", () => {
  it("shortens g1 addresses", () => {
    expect(shortAddress("g1turnupdemowallet" + "0".repeat(22))).toBe("g1turn…0000");
  });

  it("returns short input unchanged", () => {
    expect(shortAddress("g1abc")).toBe("g1abc");
    expect(shortAddress("")).toBe("");
  });
});

describe("countdownParts", () => {
  it("splits remaining time", () => {
    const now = 1_000_000_000_000;
    const target = now / 1000 + 86_400 + 3_600 + 60 + 5;
    expect(countdownParts(target, now)).toEqual({
      days: 1,
      hours: 1,
      minutes: 1,
      seconds: 5,
      total: 86_400_000 + 3_600_000 + 60_000 + 5_000,
    });
  });

  it("clamps past targets to zero", () => {
    /* target is unix seconds, now is epoch ms: 2s < 3s → past. */
    const parts = countdownParts(2, 3_000);
    expect(parts.total).toBeLessThan(0);
    expect(parts.days).toBe(0);
    expect(parts.seconds).toBe(0);
  });
});
