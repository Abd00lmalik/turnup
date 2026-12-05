/**
 * ⚠ DEMO DATASET — NOT REAL CHAIN DATA ⚠
 *
 * These events exist only in this file. They are used while the TurnUp realm
 * is not yet deployed to Onyx, and anywhere the UI must show what an event
 * looks like. Every surface that renders them is labeled "Demo".
 *
 * Amounts are integer ugnot (1 GNOT = 1,000,000 ugnot) exactly like the
 * realm. Timestamps are unix seconds relative to "now" so the demo always
 * looks alive.
 */

import type { EventInfo } from "@/lib/types";
import { EventOutcome, EventStatus, Policy } from "@/lib/gno/constants";

const HOUR = 3_600;
const DAY = 86_400;

/** Anchor so demo timestamps stay stable within a session. */
const now = Math.floor(Date.now() / 1000);

export const DEMO_EVENTS: EventInfo[] = [
  {
    id: 1,
    name: "Gno Builders Meetup — Lisbon",
    description:
      "Monthly gathering of Gno.land builders. Demos, new realms, and honest post-mortems. Pizza is on the deposit.",
    organizer: "g1qqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqq",
    eventTime: now + 3 * DAY + 18 * HOUR,
    location: "Rua do Alecrim 12, Lisbon",
    onlineDetails: "",
    depositUgnot: 5_000_000,
    capacity: 40,
    reservedCount: 27,
    attendeesCount: 0,
    reservationCutoff: now + 2 * DAY,
    checkInOpen: now + 3 * DAY + 17 * HOUR,
    endTime: now + 3 * DAY + 22 * HOUR,
    policy: Policy.Attendees,
    beneficiary: "",
    bondUgnot: 100_000_000,
    status: EventStatus.Open,
    outcome: EventOutcome.None,
    locked: true,
  },
  {
    id: 2,
    name: "Morning Yoga by the River",
    description:
      "90 minutes of slow flow. Mats provided. Space is limited to keep it calm.",
    organizer: "g1qqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqq",
    eventTime: now + DAY + 7 * HOUR,
    location: "Cais das Colunas, Porto",
    onlineDetails: "",
    depositUgnot: 2_000_000,
    capacity: 12,
    reservedCount: 12,
    attendeesCount: 0,
    reservationCutoff: now + 12 * HOUR,
    checkInOpen: now + DAY + 6 * HOUR,
    endTime: now + DAY + 9 * HOUR,
    policy: Policy.Organizer,
    beneficiary: "",
    bondUgnot: 0,
    status: EventStatus.Open,
    outcome: EventOutcome.None,
    locked: true,
  },
  {
    id: 3,
    name: "Board Game Night",
    description:
      "Bring your favourite game. Beginners very welcome. Deposit keeps the table honest.",
    organizer: "g1qqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqq",
    eventTime: now + 6 * DAY + 19 * HOUR,
    location: "Café Central",
    onlineDetails: "",
    depositUgnot: 3_000_000,
    capacity: 16,
    reservedCount: 9,
    attendeesCount: 0,
    reservationCutoff: now + 5 * DAY,
    checkInOpen: now + 6 * DAY + 18 * HOUR,
    endTime: now + 6 * DAY + 23 * HOUR,
    policy: Policy.Attendees,
    beneficiary: "",
    bondUgnot: 20_000_000,
    status: EventStatus.Open,
    outcome: EventOutcome.None,
    locked: true,
  },
  {
    id: 4,
    name: "Intro to Realm Security — Online",
    description:
      "Live walkthrough of the Gno contract review checklist. Link arrives after check-in opens.",
    organizer: "g1qqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqq",
    eventTime: now + 2 * DAY + 16 * HOUR,
    location: "",
    onlineDetails: "Online — meeting link shared with holders",
    depositUgnot: 1_000_000,
    capacity: 100,
    reservedCount: 64,
    attendeesCount: 0,
    reservationCutoff: now + 2 * DAY,
    checkInOpen: now + 2 * DAY + 15 * HOUR,
    endTime: now + 2 * DAY + 18 * HOUR,
    policy: Policy.Beneficiary,
    beneficiary: "g1qqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqq",
    bondUgnot: 0,
    status: EventStatus.CheckInActive,
    outcome: EventOutcome.None,
    locked: true,
  },
  {
    id: 5,
    name: "Weekend Run Club — 10K",
    description:
      "Easy pace, nobody left behind. Coffee after. Deposit refunded at the start line.",
    organizer: "g1qqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqq",
    eventTime: now + 4 * DAY + 8 * HOUR,
    location: "Parque das Nações, Lisboa",
    onlineDetails: "",
    depositUgnot: 2_000_000,
    capacity: 25,
    reservedCount: 18,
    attendeesCount: 15,
    reservationCutoff: now + 3 * DAY,
    checkInOpen: now + 4 * DAY + 7 * HOUR,
    endTime: now + 4 * DAY + 10 * HOUR,
    policy: Policy.Attendees,
    beneficiary: "",
    bondUgnot: 10_000_000,
    status: EventStatus.Settled,
    outcome: EventOutcome.Completed,
    locked: true,
  },
  {
    id: 6,
    name: "Ceramics Workshop — Beginners",
    description:
      "Two hours, one mug, all materials included. Small group, hands dirty.",
    organizer: "g1qqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqq",
    eventTime: now + 10 * DAY + 15 * HOUR,
    location: "Studio Terra, Bairro Alto",
    onlineDetails: "",
    depositUgnot: 10_000_000,
    capacity: 8,
    reservedCount: 2,
    attendeesCount: 0,
    reservationCutoff: now + 9 * DAY,
    checkInOpen: now + 10 * DAY + 14 * HOUR,
    endTime: now + 10 * DAY + 17 * HOUR,
    policy: Policy.Organizer,
    beneficiary: "",
    bondUgnot: 50_000_000,
    status: EventStatus.Open,
    outcome: EventOutcome.None,
    locked: false,
  },
];
