import { describe, expect, it } from "vitest";
import { parseEvent, parseRenderTableIds } from "@/lib/gno/views";

describe("parseRenderTableIds (the realm's Render(\"\") table)", () => {
  it("parses the real shape produced by the realm", () => {
    const table = [
      "# TurnUp",
      "",
      "Decentralized event reservations with refundable GNOT deposits.",
      "",
      "| Event | Status | Reserved | Attendees |",
      "|---|---|---|---|",
      "| 1 Gno Builders Meetup — Lisbon | OPEN | 27/40 | 0 |",
      "| 2 Morning Yoga by the River | OPEN | 12/12 | 0 |",
      "| 5 Weekend Run Club — 10K | SETTLED | 18/25 | 15 |",
    ].join("\n");
    expect(parseRenderTableIds(table)).toEqual([1, 2, 5]);
  });

  it("returns empty for the no-events render", () => {
    expect(parseRenderTableIds("# TurnUp\n\nNo events yet.\n")).toEqual([]);
  });

  it("ignores the header and separator rows", () => {
    const table = "| Event | Status | Reserved | Attendees |\n|---|---|---|---|\n| 7 X | OPEN | 1/1 | 1 |";
    expect(parseRenderTableIds(table)).toEqual([7]);
  });
});

describe("parseEvent (field array — order mirrors eventExpr)", () => {
  const fields = [
    1, // ID
    "Gno Builders Meetup", // Name
    "Monthly gathering.", // Description
    1765077600n, // EventTime (bigint from amino)
    "Lisbon", // Location
    "", // OnlineDetails
    5_000_000n, // DepositAmount
    40, // Capacity (int)
    1764904800n, // ReservationCutoff
    1765074000n, // CheckInOpen
    1765092000n, // EndTime
    1, // Policy
    "", // Beneficiary.String()
    100_000_000n, // BondAmount
    1, // Status
    0, // Outcome
    true, // Locked
    27, // len(Reservations)
    0, // len(Attendees)
    "g1turnupdemowallet0000000000000000000000", // Organizer.String()
  ];

  it("maps every field to the display model", () => {
    const ev = parseEvent(fields);
    expect(ev.id).toBe(1);
    expect(ev.name).toBe("Gno Builders Meetup");
    expect(ev.description).toBe("Monthly gathering.");
    expect(ev.eventTime).toBe(1765077600);
    expect(ev.location).toBe("Lisbon");
    expect(ev.depositUgnot).toBe(5_000_000);
    expect(ev.capacity).toBe(40);
    expect(ev.reservedCount).toBe(27);
    expect(ev.attendeesCount).toBe(0);
    expect(ev.policy).toBe(1);
    expect(ev.bondUgnot).toBe(100_000_000);
    expect(ev.status).toBe(1);
    expect(ev.outcome).toBe(0);
    expect(ev.locked).toBe(true);
    expect(ev.organizer).toBe("g1turnupdemowallet0000000000000000000000");
  });
});
