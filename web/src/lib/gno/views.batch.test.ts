import { describe, expect, it, vi } from "vitest";

/**
 * Batched discovery reads (post-freeze fix): fetchEventsLive and
 * fetchMyReservationsLive must issue a BOUNDED number of RPC requests
 * (one per chunk, not one per event) and decode the flat composite
 * expression results back into events - including unknown-id zero
 * events, which must drop out as null without breaking their batch.
 *
 * The provider is mocked at the RPC boundary with the wire shape
 * captured from the real Onyx node (vm/qeval_json).
 */

const b64 = (bytes: Uint8Array) =>
  btoa(String.fromCharCode(...bytes));

function numBytes(value: bigint | number, littleEndian = true) {
  const dv = new DataView(new ArrayBuffer(8));
  dv.setBigInt64(0, BigInt(value), littleEndian);
  return new Uint8Array(dv.buffer);
}

/** PrimitiveType ids as captured on the live node. */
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
  return {
    T: { "@type": "/gno.PrimitiveType", value: "4096" },
    N: b64(bytes),
  };
}
function tvString(value: string) {
  return { T: { "@type": "/gno.PrimitiveType", value: "16" }, V: { value } };
}
function tvBool(value: boolean) {
  const bytes = new Uint8Array(8);
  bytes[0] = value ? 1 : 0;
  return {
    T: { "@type": "/gno.PrimitiveType", value: "4" },
    N: b64(bytes),
  };
}

/** The raw qeval_json result entry for a flat []interface{} expression. */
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

/** The provider mock: records every expression, answers canned payloads. */
const expressions: string[] = [];
const evaluateExpressionJSON = vi.fn(async (_pkg: string, expr: string) => {
  expressions.push(expr);
  if (expr === "AllEventIDs()") {
    return { results: [rawListEntry([tvUint64(1), tvUint64(2), tvUint64(3)])] };
  }
  if (/ReservationView/.test(expr)) {
    /* reservations: 5 fields per event; only event 2 has an active one */
    const per = (state: number, deposit: number, offered: string, created: number, checked: number) => [
      tvUint8(state),
      tvInt64(deposit),
      tvString(offered),
      tvInt64(created),
      tvInt64(checked),
    ];
    return {
      results: [
        rawListEntry([
          ...per(0, 0, "", 0, 0),
          ...per(1, 5_000_000, "", 1_799_000_000, 0),
          ...per(0, 0, "", 0, 0),
        ]),
      ],
    };
  }
  if (/EventView/.test(expr)) {
    /* events: fields per EventViewData order; event 2 returns the zero
       struct (unknown) - must not break its batchmates. */
    const fields = (
      id: number,
      name: string,
      organizer: string,
      status: number,
    ): unknown[] => [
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
      tvUint8(status),
      tvUint8(0),
      tvBool(true),
      tvInt(7),
      tvInt(2),
      tvString(organizer),
    ];
    return {
      results: [
        rawListEntry([
          ...fields(1, "Real Event", "g1aaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaa", 1),
          ...fields(0, "", "", 0), /* zero struct = unknown/missing event */
          ...fields(3, "Third Event", "g1aaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaa", 1),
        ]),
      ],
    };
  }
  throw new Error(`unexpected expression: ${expr}`);
});

vi.mock("@/lib/gno/client", () => ({
  getGnoProvider: async () => ({ evaluateExpressionJSON }),
}));

async function loadViews() {
  return import("@/lib/gno/views");
}

describe("batched discovery reads", () => {
  it("fetches all events with ONE batched request per chunk (not per event)", async () => {
    const { fetchEventsLive } = await loadViews();
    expressions.length = 0;

    const events = await fetchEventsLive();

    /* AllEventIDs() + exactly one EventView batch for 3 ids (< chunk size) */
    const eventQueries = expressions.filter((e) => e.includes("EventView("));
    expect(eventQueries).toHaveLength(1);
    expect(eventQueries[0]).toContain("EventView(1).ID");
    expect(eventQueries[0]).toContain("EventView(3).Organizer.String()");

    /* the zero event dropped out; the real ones decoded in full */
    expect(events.map((e) => e.id).sort()).toEqual([1, 3]);
    expect(events[0].name).toBe("Real Event");
    expect(events[0].organizer).toBe(
      "g1aaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaa",
    );
    expect(events[0].reservedCount).toBe(7);
    expect(events[0].attendeesCount).toBe(2);
  });

  it("fetches the wallet's reservations in one batched request", async () => {
    const { fetchMyReservationsLive } = await loadViews();
    expressions.length = 0;

    const reservations = await fetchMyReservationsLive(
      "g1aaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaa",
    );

    const resQueries = expressions.filter((e) => e.includes("ReservationView("));
    expect(resQueries).toHaveLength(1);
    expect(reservations).toHaveLength(1);
    expect(reservations[0]).toMatchObject({
      eventId: 2,
      state: 1,
      depositUgnot: 5_000_000,
    });
  });

  it("chunks large event sets into bounded requests", async () => {
    const { EVENT_BATCH_SIZE } = await loadViews();
    const ids = Array.from({ length: EVENT_BATCH_SIZE * 2 + 1 }, (_, i) =>
      tvUint64(i + 1),
    );
    expressions.length = 0;
    evaluateExpressionJSON.mockImplementation(async (_pkg: string, expr: string) => {
      expressions.push(expr);
      if (expr === "AllEventIDs()") {
        return { results: [rawListEntry(ids)] };
      }
      /* zero-value everything to keep it simple */
      const zero = [
        tvUint64(0), tvString(""), tvString(""), tvInt64(0), tvString(""),
        tvString(""), tvInt64(0), tvInt(0), tvInt64(0), tvInt64(0),
        tvInt64(0), tvUint8(0), tvString(""), tvInt64(0), tvUint8(0),
        tvUint8(0), tvBool(false), tvInt(0), tvInt(0), tvString(""),
      ];
      return { results: [rawListEntry(zero)] };
    });

    const { fetchEventsLive } = await loadViews();
    const events = await fetchEventsLive();

    const batches = expressions.filter((e) => e.includes("EventView("));
    /* ceil(17 / 8) = 3 batched requests, never 17 individual ones */
    expect(batches).toHaveLength(3);
    expect(events).toHaveLength(0); /* all zero events are dropped */
  });

  it("surfaces an error - not a fake empty list - when every batch request fails mid-read", async () => {
    /* AllEventIDs answers (chain was up), then every EventView batch
       times out: the flapping-RPC pattern. Reporting "no events" would
       be a lie; the read must reject so the section shows the honest
       error + retry state. */
    const ids = Array.from({ length: 3 }, (_, i) => tvUint64(i + 1));
    expressions.length = 0;
    evaluateExpressionJSON.mockImplementation(async (_pkg: string, expr: string) => {
      expressions.push(expr);
      if (expr === "AllEventIDs()") {
        return { results: [rawListEntry(ids)] };
      }
      throw new Error("AbortError: The operation was aborted due to timeout");
    });

    const { fetchEventsLive } = await loadViews();
    await expect(fetchEventsLive()).rejects.toThrow(/did not answer in time/i);
  });
});
