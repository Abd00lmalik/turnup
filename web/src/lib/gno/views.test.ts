import { describe, expect, it } from "vitest";
import { decodeTypedValue } from "@gnolang/gno-js-client";
import {
  decodeStructFields,
  parseEvent,
  parseEventView,
  parseReservationView,
} from "@/lib/gno/views";

/** Minimal amino-JSON TypedValue builders, as vm/qeval returns them. */
function tvString(value: string) {
  return { T: { "@type": "/gno.PrimitiveType", value: "16" }, V: { value } };
}

/** address values decode like strings (RefType .uverse.address). */
function tvAddress(value: string) {
  return { T: { "@type": "/gno.RefType", ID: ".uverse.address" }, V: { value } };
}

/** int64 values arrive as base64 amino bytes (little-endian). */
function tvInt64(value: bigint) {
  const bytes = new DataView(new ArrayBuffer(8));
  bytes.setBigInt64(0, value, true);
  const bytesArray = new Uint8Array(bytes.buffer);
  const b64 = btoa(String.fromCharCode(...bytesArray));
  return { T: { "@type": "/gno.PrimitiveType", value: "1024" }, N: b64 };
}

/** bool values (PrimitiveType.Bool = 4; all non-string N payloads are 8 bytes). */
function tvBool(value: boolean) {
  const bytes = new Uint8Array(8);
  bytes[0] = value ? 1 : 0;
  const b64 = btoa(String.fromCharCode(...bytes));
  return { T: { "@type": "/gno.PrimitiveType", value: "4" }, N: b64 };
}

/** int values (small ints decode as numbers). */
function tvInt(value: number) {
  const bytes = new DataView(new ArrayBuffer(8));
  bytes.setBigInt64(0, BigInt(value), true);
  const bytesArray = new Uint8Array(bytes.buffer);
  const b64 = btoa(String.fromCharCode(...bytesArray));
  return { T: { "@type": "/gno.PrimitiveType", value: "32" }, N: b64 };
}

/** A raw qeval result entry: the struct value with its positional Fields. */
function rawStructEntry(fields: unknown[]) {
  return { T: { "@type": "/gno.StructType" }, V: { Fields: fields } };
}

describe("decodeStructFields (vm/qeval struct encoding)", () => {
  it("extracts the positional field TypedValues", () => {
    const raw = rawStructEntry([tvString("a"), tvInt64(1n)]);
    const fields = decodeStructFields(raw);
    expect(fields).toHaveLength(2);
    expect(decodeTypedValue(fields[0])).toBe("a");
    expect(decodeTypedValue(fields[1])).toBe(1n);
  });

  it("rejects non-struct shapes", () => {
    expect(() => decodeStructFields({ V: { Base: { List: [] } } })).toThrow();
    expect(() => decodeStructFields({})).toThrow();
    expect(() => decodeStructFields(null)).toThrow();
  });
});

describe("parseEventView (EventViewData field order)", () => {
  const fields = [
    tvInt64(1n), // ID
    tvString("Gno Builders Meetup"), // Name
    tvString("Monthly gathering."), // Description
    tvInt64(1765077600n), // EventTime
    tvString("Lisbon"), // Location
    tvString(""), // OnlineDetails
    tvInt64(5_000_000n), // DepositAmount
    tvInt(40), // Capacity (int)
    tvInt64(1764904800n), // ReservationCutoff
    tvInt64(1765074000n), // CheckInOpen
    tvInt64(1765092000n), // EndTime
    tvInt(1), // Policy
    tvAddress(""), // Beneficiary (address)
    tvInt64(100_000_000n), // BondAmount
    tvInt(1), // Status
    tvInt(0), // Outcome
    tvBool(true), // Locked
    tvInt(27), // ReservedCount (int)
    tvInt(0), // AttendeesCount (int)
    tvAddress("g1turnupdemowallet0000000000000000000000"), // Organizer (address)
  ];

  it("decodes every field through the full pipeline", () => {
    const decoded = fields.map((tv) => decodeTypedValue(tv));
    const ev = parseEvent(decoded);
    expect(ev.id).toBe(1);
    expect(ev.name).toBe("Gno Builders Meetup");
    expect(ev.description).toBe("Monthly gathering.");
    expect(ev.eventTime).toBe(1765077600);
    expect(ev.location).toBe("Lisbon");
    expect(ev.depositUgnot).toBe(5_000_000);
    expect(ev.capacity).toBe(40);
    expect(ev.reservedCount).toBe(27);
    expect(ev.attendeesCount).toBe(0);
    expect(ev.reservationCutoff).toBe(1764904800);
    expect(ev.checkInOpen).toBe(1765074000);
    expect(ev.endTime).toBe(1765092000);
    expect(ev.policy).toBe(1);
    expect(ev.beneficiary).toBe("");
    expect(ev.bondUgnot).toBe(100_000_000);
    expect(ev.status).toBe(1);
    expect(ev.outcome).toBe(0);
    expect(ev.locked).toBe(true);
    expect(ev.organizer).toBe("g1turnupdemowallet0000000000000000000000");
  });

  it("maps the zero value (ID == 0, unknown event) to not-found", () => {
    const zero = fields.map((tv, i) => (i === 0 ? tvInt64(0n) : tv));
    const decoded = zero.map((tv) => decodeTypedValue(tv));
    expect(parseEventView(decoded)).toBeNull();
  });

  it("maps an empty field array to not-found", () => {
    expect(parseEventView([])).toBeNull();
  });
});

describe("parseReservationView (ReservationViewData field order)", () => {
  const wallet = "g1turnupdemowallet0000000000000000000000";
  const other = "g1td2p6rh95cw7htydumfeg20cj2uh63khudvfzu";

  it("decodes an active reservation with a pending offer", () => {
    const decoded = [
      1, // State: ResActive
      5_000_000n, // DepositAmount
      other, // OfferedTo (address)
      1764900000n, // CreatedAt
      0n, // CheckedInAt
    ];
    const r = parseReservationView(7, wallet, decoded);
    expect(r).not.toBeNull();
    expect(r!.eventId).toBe(7);
    expect(r!.state).toBe(1);
    expect(r!.depositUgnot).toBe(5_000_000);
    expect(r!.holder).toBe(wallet);
    expect(r!.offeredTo).toBe(other);
    expect(r!.createdAt).toBe(1764900000);
    expect(r!.checkedInAt).toBeUndefined();
  });

  it("keeps HeldDeposit semantics: historical states report no outstanding deposit", () => {
    const decoded = [
      2, // State: ResCheckedIn
      5_000_000n, // DepositAmount (historical, as stored)
      "", // OfferedTo
      1764900000n, // CreatedAt
      1765080000n, // CheckedInAt
    ];
    const r = parseReservationView(7, wallet, decoded);
    expect(r!.state).toBe(2);
    expect(r!.depositUgnot).toBe(0); // outstanding deposit is 0 when not active
    expect(r!.checkedInAt).toBe(1765080000);
    expect(r!.offeredTo).toBeUndefined();
  });

  it("maps the zero value (State == 0, no reservation) to null", () => {
    const decoded = [0, 0n, "", 0n, 0n];
    expect(parseReservationView(7, wallet, decoded)).toBeNull();
    expect(parseReservationView(7, wallet, [])).toBeNull();
  });
});
