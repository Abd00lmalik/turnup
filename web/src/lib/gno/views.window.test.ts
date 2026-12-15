import { describe, expect, it, vi } from "vitest";

/**
 * Windowed discovery reads (Phase 3): fetchRecentEventsLive must read
 * ONLY the newest slice of the event history (the last `count` IDs,
 * newest-first) and report the realm's total count so listing pages can
 * grow the window on demand - the entire history is never fetched up
 * front. The provider is mocked at the RPC boundary with the wire shape
 * captured from the real Onyx node (see views.batch.test.ts).
 */

const b64 = (bytes: Uint8Array) => btoa(String.fromCharCode(...bytes));

function numBytes(value: bigint | number) {
  const dv = new DataView(new ArrayBuffer(8));
  dv.setBigInt64(0, BigInt(value), true);
  return new Uint8Array(dv.buffer);
}

function tvUint64(value: number) {
  return {
    T: { "@type": "/gno.PrimitiveType", value: "65536" },
    N: b64(numBytes(value)),
  };
}
function tvInt64(value: number) {
  return {
    T: { "@type": "/gno.PrimitiveType", value: "1024" },
    N: b64(numBytes(value)),
  };
}
function tvInt(value: number) {
  return {
    T: { "@type": "/gno.PrimitiveType", value: "32" },
    N: b64(numBytes(value)),
  };
}
function tvUint8(value: number) {
  const bytes = new Uint8Array(8);
  bytes[0] = value;
  return { T: { "@type": "/gno.PrimitiveType", value: "4096" }, N: b64(bytes) };
}
function tvString(value: string) {
  return { T: { "@type": "/gno.PrimitiveType", value: "16" }, V: { value } };
}
function tvBool(value: boolean) {
  const bytes = new Uint8Array(8);
  bytes[0] = value ? 1 : 0;
  return { T: { "@type": "/gno.PrimitiveType", value: "4" }, N: b64(bytes) };
}

function rawListEntry(values: unknown[]) {
  return {
    T: { "@type": "/gno.SliceType" },
    V: {
      "@type": "/gno.SliceValue",
      Base: { "@type": "/gno.ArrayValue", List: values },
      Offset: "0",
      Length: String(values.length),
      Maxcap: String(values.length),
    },
  };
}

/** Event fields in EventViewData order, minimal for identity checks. */
function eventFields(id: number, name: string): unknown[] {
  return [
    tvUint64(id),
    tvString(name),
    tvString(""),
    tvInt64(1_900_000_000),
    tvString("Kano"),
    tvString(""),
    tvInt64(5_000_000),
    tvInt(20),
    tvInt64(1_899_900_000),
    tvInt64(1_899_990_000),
    tvInt64(1_900_005_000),
    tvUint8(1),
    tvString(""),
    tvInt64(0),
    tvUint8(1),
    tvUint8(0),
    tvBool(false),
    tvInt(0),
    tvInt(0),
    tvString("g1aaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaa"),
  ];
}

const TOTAL = 4; /* events 1..4 exist on the realm */

const expressions: string[] = [];

/** Batch results are keyed by the set of DISTINCT IDs inside the
    expression (each event appears once per field - 20x - in one
    composite expression). */
function batchResult(expr: string): { results: unknown[] } {
  const ids = Array.from(
    new Set(Array.from(expr.matchAll(/EventView\((\d+)\)/g), (m) => Number(m[1]))),
  );
  /* Every requested ID answers with its own field block. */
  const values = ids.flatMap((id) => eventFields(id, `Event ${id}`));
  return { results: [rawListEntry(values)] };
}

const evaluateExpressionJSON = vi.fn(async (_pkg: string, expr: string) => {
  expressions.push(expr);
  if (expr === "AllEventIDs()") {
    return {
      results: [rawListEntry(Array.from({ length: TOTAL }, (_, i) => tvUint64(i + 1)))],
    };
  }
  if (expr.includes("EventView(")) {
    return batchResult(expr);
  }
  throw new Error(`unexpected expression: ${expr}`);
});

vi.mock("@/lib/gno/client", () => ({
  getGnoProvider: async () => ({ evaluateExpressionJSON }),
}));

async function loadViews() {
  return import("@/lib/gno/views");
}

describe("windowed discovery reads (fetchRecentEventsLive)", () => {
  it("reads only the newest slice - never the whole history", async () => {
    const { fetchRecentEventsLive } = await loadViews();
    expressions.length = 0;

    const { events, totalKnown } = await fetchRecentEventsLive(2);

    /* the batch expression covers ONLY ids 3 and 4 (the newest two) */
    const eventQueries = expressions.filter((e) => e.includes("EventView("));
    expect(eventQueries).toHaveLength(1);
    expect(eventQueries[0]).toContain("EventView(3).ID");
    expect(eventQueries[0]).toContain("EventView(4).ID");
    expect(eventQueries[0]).not.toContain("EventView(1)");
    expect(eventQueries[0]).not.toContain("EventView(2)");

    /* newest first, exact identity, and the realm's total count */
    expect(events.map((e) => e.id)).toEqual([4, 3]);
    expect(events[0].name).toBe("Event 4");
    expect(totalKnown).toBe(4);
  });

  it("returns the whole (still bounded) history when count covers it, newest first", async () => {
    const { fetchRecentEventsLive } = await loadViews();
    expressions.length = 0;

    const { events, totalKnown } = await fetchRecentEventsLive(10);

    expect(events.map((e) => e.id)).toEqual([4, 3, 2, 1]);
    expect(totalKnown).toBe(4);
    /* one chunk for 4 ids */
    expect(expressions.filter((e) => e.includes("EventView("))).toHaveLength(1);
  });

  it("keeps the newest-first order across chunk boundaries", async () => {
    const { fetchRecentEventsLive, EVENT_BATCH_SIZE } = await loadViews();
    /* window larger than one batch (8) forces chunking; all decode */
    const { events } = await fetchRecentEventsLive(EVENT_BATCH_SIZE + 2);
    expect(events.map((e) => e.id)).toEqual([4, 3, 2, 1]);
  });

  it("surfaces an error - never a fake empty window - when every batch fails mid-read", async () => {
    /* AllEventIDs answers (chain was up), then the window's batch reads
       all fail (the flapping-RPC pattern). Reporting an empty window
       would be a lie; the read must reject (same integrity rule as
       fetchEventsLive). */
    evaluateExpressionJSON.mockImplementation(async (_pkg: string, expr: string) => {
      if (expr === "AllEventIDs()") {
        return {
          results: [rawListEntry([tvUint64(1), tvUint64(2), tvUint64(3)])],
        };
      }
      throw new Error("AbortError: The operation was aborted due to timeout");
    });

    const fresh = await loadViews();
    await expect(fresh.fetchRecentEventsLive(2)).rejects.toThrow(
      /did not answer in time/i,
    );
  });
});
