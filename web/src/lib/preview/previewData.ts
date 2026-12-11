import type { EventInfo } from "@/lib/types";
import { EventStatus, EventOutcome, Policy } from "@/lib/gno/constants";

/**
 * PREVIEW dataset - an explicitly opt-in, clearly labeled design
 * preview. It is shown ONLY when the user turns "Preview mode" on in the
 * Profile page; it is never used as a fallback for a failed RPC read
 * and never mixed with live Onyx data (see PreviewProvider).
 *
 * The samples deliberately exercise every discovery category so the
 * design can be previewed without touching the chain. All ids are in
 * the 900 range so a preview event can never be confused with a real
 * event id (the realm's ids start at 1).
 */

const HOUR = 3_600;
const DAY = 24 * HOUR;

/** Deterministic relative-to-now schedule for the preview events. */
function previewSchedule() {
  const now = Math.floor(Date.now() / 1000);
  return {
    now,
    upcomingIn7d: now + 7 * DAY,
    cutoffIn5d: now + 5 * DAY,
    checkinLive: now - HOUR,
    endedYesterday: now - DAY,
  };
}

const PREVIEW_ORGANIZER =
  "g1preview00000000000000000000000000000000000";

export function previewEvents(): EventInfo[] {
  const s = previewSchedule();
  const base = {
    organizer: PREVIEW_ORGANIZER,
    onlineDetails: "",
    beneficiary: "",
    bondUgnot: 0,
  };
  return [
    {
      ...base,
      id: 901,
      name: "[Sample] Gno Builders Meetup",
      description:
        "Preview-mode sample event. Anything you see under the preview banner is sample data, not blockchain state.",
      eventTime: s.upcomingIn7d,
      location: "Bayero University Kano, Gwarzo Rd, Kano, Nigeria",
      depositUgnot: 5_000_000,
      capacity: 20,
      reservedCount: 6,
      attendeesCount: 0,
      reservationCutoff: s.cutoffIn5d,
      checkInOpen: s.upcomingIn7d - HOUR,
      endTime: s.upcomingIn7d + 4 * HOUR,
      policy: Policy.Attendees,
      status: EventStatus.Open,
      outcome: EventOutcome.None,
      locked: true,
    },
    {
      ...base,
      id: 902,
      name: "[Sample] Lagos Design Sprint",
      description: "Preview sample: accepting reservations, half full.",
      eventTime: s.upcomingIn7d + 2 * DAY,
      location: "Ado Bayero Mall, Kano, Nigeria",
      depositUgnot: 2_000_000,
      capacity: 8,
      reservedCount: 4,
      attendeesCount: 0,
      reservationCutoff: s.cutoffIn5d + DAY,
      checkInOpen: s.upcomingIn7d + 2 * DAY - HOUR,
      endTime: s.upcomingIn7d + 2 * DAY + 3 * HOUR,
      policy: Policy.Organizer,
      status: EventStatus.Open,
      outcome: EventOutcome.None,
      locked: false,
    },
    {
      ...base,
      id: 903,
      name: "[Sample] Kano Chess Night",
      description: "Preview sample: full.",
      eventTime: s.upcomingIn7d + DAY,
      location: "Murtala Muhammad Specialist Hospital area, Kano",
      depositUgnot: 1_000_000,
      capacity: 4,
      reservedCount: 4,
      attendeesCount: 0,
      reservationCutoff: s.cutoffIn5d,
      checkInOpen: s.upcomingIn7d + DAY - HOUR,
      endTime: s.upcomingIn7d + DAY + 2 * HOUR,
      policy: Policy.Attendees,
      status: EventStatus.Open,
      outcome: EventOutcome.None,
      locked: true,
    },
    {
      ...base,
      id: 904,
      name: "[Sample] Testnet Game Jam",
      description: "Preview sample: check-in window live.",
      eventTime: s.checkinLive,
      location: "Sample Venue, Kano",
      depositUgnot: 3_000_000,
      capacity: 10,
      reservedCount: 7,
      attendeesCount: 3,
      reservationCutoff: s.checkinLive - 2 * HOUR,
      checkInOpen: s.checkinLive - HOUR,
      endTime: Math.floor(Date.now() / 1000) + 3 * HOUR,
      policy: Policy.Attendees,
      status: EventStatus.CheckInActive,
      outcome: EventOutcome.None,
      locked: true,
    },
    {
      ...base,
      id: 905,
      name: "[Sample] Yesterday Workshop",
      description: "Preview sample: ended, awaiting settlement.",
      eventTime: s.endedYesterday - 2 * HOUR,
      location: "Sample Hall, Kano",
      depositUgnot: 5_000_000,
      capacity: 12,
      reservedCount: 5,
      attendeesCount: 2,
      reservationCutoff: s.endedYesterday - 12 * HOUR,
      checkInOpen: s.endedYesterday - 3 * HOUR,
      endTime: s.endedYesterday,
      policy: Policy.Attendees,
      status: EventStatus.CheckInActive,
      outcome: EventOutcome.None,
      locked: true,
    },
    {
      ...base,
      id: 906,
      name: "[Sample] Settled Picnic",
      description: "Preview sample: settled with attendees.",
      eventTime: s.endedYesterday - 2 * DAY,
      location: "Sample Park, Kano",
      depositUgnot: 5_000_000,
      capacity: 10,
      reservedCount: 10,
      attendeesCount: 9,
      reservationCutoff: s.endedYesterday - 3 * DAY,
      checkInOpen: s.endedYesterday - 2 * DAY - HOUR,
      endTime: s.endedYesterday - 2 * DAY + 3 * HOUR,
      policy: Policy.Attendees,
      status: EventStatus.Settled,
      outcome: EventOutcome.Completed,
      locked: true,
    },
    {
      ...base,
      id: 907,
      name: "[Sample] Cancelled Talk",
      description:
        "Preview sample: cancelled by the organizer, deposits refunded.",
      eventTime: s.endedYesterday - DAY,
      location: "",
      onlineDetails: "https://example.org/preview",
      depositUgnot: 1_000_000,
      capacity: 30,
      reservedCount: 3,
      attendeesCount: 0,
      reservationCutoff: s.endedYesterday - 2 * DAY,
      checkInOpen: s.endedYesterday - DAY - HOUR,
      endTime: s.endedYesterday - DAY + 2 * HOUR,
      policy: Policy.Organizer,
      status: EventStatus.Cancelled,
      outcome: EventOutcome.Cancelled,
      locked: true,
    },
  ];
}
