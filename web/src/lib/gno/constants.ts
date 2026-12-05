/**
 * Contract-facing domain constants — mirrored 1:1 from the TurnUp realm
 * (`r/turnup/types.gno`). The frontend never invents states; it only renders
 * what the contract reports. If these values ever change in the realm, this
 * file must change with them.
 */

/** Event lifecycle status (Event.Status). */
export const EventStatus = {
  None: 0,
  Open: 1,
  CheckInActive: 2,
  Cancelled: 3,
  Settled: 4,
} as const;
export type EventStatusValue = (typeof EventStatus)[keyof typeof EventStatus];

/** Terminal outcome (Event.Outcome). */
export const EventOutcome = {
  None: 0,
  Completed: 1,
  OrganizerFailed: 2,
  Cancelled: 3,
} as const;
export type EventOutcomeValue =
  (typeof EventOutcome)[keyof typeof EventOutcome];

/** Reservation state (Reservation.Status). */
export const ReservationState = {
  None: 0,
  Active: 1,
  CheckedIn: 2,
  Refunded: 3,
  Forfeited: 4,
} as const;
export type ReservationStateValue =
  (typeof ReservationState)[keyof typeof ReservationState];

/** No-show deposit distribution policy (Event.Policy). */
export const Policy = {
  Attendees: 1,
  Organizer: 2,
  Beneficiary: 3,
} as const;
export type PolicyValue = (typeof Policy)[keyof typeof Policy];

/** 1 GNOT = 1,000,000 ugnot (realm denomination is integer ugnot). */
export const UGNOT_PER_GNOT = 1_000_000;

/** The event QR payload format issued by the realm: turnup://checkin/<eventID>/<secret> */
export const QR_PAYLOAD_PREFIX = "turnup://checkin/";
