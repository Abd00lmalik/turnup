/**
 * Frontend display models.
 *
 * These are populated EXCLUSIVELY from the realm's read-only views
 * (`r/turnup/views.gno`).
 *
 * No financial value is ever derived client-side; amounts and states shown
 * here mirror what the contract records.
 */

import type {
  EventOutcomeValue,
  EventStatusValue,
  PolicyValue,
  ReservationStateValue,
} from "@/lib/gno/constants";

export interface EventInfo {
  /** Realm event ID (uint64). */
  id: number;
  name: string;
  description: string;
  /** Organizer g1… address. */
  organizer: string;
  /** Display start time, unix seconds. */
  eventTime: number;
  location: string;
  onlineDetails: string;
  /** Exact deposit required, integer ugnot. */
  depositUgnot: number;
  capacity: number;
  reservedCount: number;
  attendeesCount: number;
  /** All unix seconds. */
  reservationCutoff: number;
  checkInOpen: number;
  endTime: number;
  policy: PolicyValue;
  beneficiary: string;
  /** Organizer bond, ugnot (0 = none). */
  bondUgnot: number;
  status: EventStatusValue;
  outcome: EventOutcomeValue;
  locked: boolean;
}

export interface MyReservationInfo {
  eventId: number;
  /** ReservationState value from the realm. */
  state: ReservationStateValue;
  /** Deposit attached while ACTIVE; 0 otherwise. */
  depositUgnot: number;
  holder: string;
  /** Pending transfer offer target, if any. */
  offeredTo?: string;
  createdAt: number;
  checkedInAt?: number;
}

/** Form input for the create-event journey, mirrored into the CreateEvent realm call. */
export interface CreateEventInput {
  name: string;
  description: string;
  eventTime: number;
  location: string;
  onlineDetails: string;
  depositUgnot: number;
  capacity: number;
  reservationCutoff: number;
  checkInOpen: number;
  endTime: number;
  policy: PolicyValue;
  beneficiary: string;
  bondUgnot: number;
}
