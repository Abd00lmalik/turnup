/**
 * ⚠ DEMO STORE - IN-MEMORY SIMULATION, NOT CHAIN DATA ⚠
 *
 * The demo store exists so the full app experience can be exercised before
 * the realm is deployed. It mirrors the realm's guard rules and status
 * machine (from r/turnup/events.gno / reservations.gno / checkin.gno /
 * settlement.gno) but performs NO fund accounting - it only flips the
 * states the UI displays. All money math remains the contract's job.
 *
 * Every surface using this store is labeled "Demo" (Badge tone="warning").
 */

import type { EventInfo, MyReservationInfo } from "@/lib/types";
import {
  EventOutcome,
  EventStatus,
  Policy,
  ReservationState,
} from "@/lib/gno/constants";
import type { PolicyValue } from "@/lib/gno/constants";
import { DEMO_EVENTS } from "@/lib/demo/events";
import { DEMO_RESERVATIONS, DEMO_WALLET } from "@/lib/demo/user";

let events: EventInfo[] = structuredClone(DEMO_EVENTS);
let reservations: MyReservationInfo[] = structuredClone(DEMO_RESERVATIONS);
let walletBalance = DEMO_WALLET.balanceUgnot;
let nextEventId = Math.max(...DEMO_EVENTS.map((e) => e.id)) + 1;

/** Demo check-in secrets per event (real secrets live in realm state). */
const demoSecrets = new Map<number, string>(
  DEMO_EVENTS.map((e) => [e.id, "demo-secret-" + e.id]),
);

/* ---- session persistence (so a reload keeps demo state coherent) ---- */

const STORE_KEY = "turnup.demoStore";

interface PersistedStore {
  events: EventInfo[];
  reservations: MyReservationInfo[];
  walletBalance: number;
  nextEventId: number;
  secrets: Array<[number, string]>;
}

function persist(): void {
  try {
    const snapshot: PersistedStore = {
      events,
      reservations,
      walletBalance,
      nextEventId,
      secrets: Array.from(demoSecrets.entries()),
    };
    sessionStorage.setItem(STORE_KEY, JSON.stringify(snapshot));
  } catch {
    /* storage may be unavailable (private mode) - demo still works in-memory */
  }
}

function restore(): void {
  try {
    const raw = sessionStorage.getItem(STORE_KEY);
    if (!raw) return;
    const snap = JSON.parse(raw) as PersistedStore;
    if (Array.isArray(snap.events) && Array.isArray(snap.reservations)) {
      events = snap.events;
      reservations = snap.reservations;
      walletBalance = snap.walletBalance;
      nextEventId = snap.nextEventId;
      for (const [id, secret] of snap.secrets) demoSecrets.set(id, secret);
    }
  } catch {
    /* corrupt snapshot - fall back to the initial dataset */
  }
}

restore();

const now = () => Math.floor(Date.now() / 1000);

export function getDemoEvents(): EventInfo[] {
  persist();
  return events;
}

export function getDemoEvent(eventId: number): EventInfo | undefined {
  persist();
  return events.find((e) => e.id === eventId);
}

export function getDemoReservations(): MyReservationInfo[] {
  persist();
  return reservations;
}

export function getDemoBalance(): number {
  persist();
  return walletBalance;
}

export function getDemoSecret(eventId: number): string {
  return demoSecrets.get(eventId) ?? "";
}

/** QR payload exactly as GetEventQR would return it. */
export function getDemoEventQR(eventId: number): string {
  const secret = getDemoSecret(eventId);
  return secret ? `turnup://checkin/${eventId}/${secret}` : "";
}

/* ------------------------------------------------------------------ */
/* Guard helpers - same rules as the realm, same panic messages.       */
/* ------------------------------------------------------------------ */

function mustGet(eventId: number): EventInfo {
  const ev = events.find((e) => e.id === eventId);
  if (!ev) throw new Error("turnup: event not found");
  return ev;
}

/** g1 + 38 lowercase alphanumerics (realm's validAddress shape). */
export function looksLikeAddress(a: string): boolean {
  return /^g1[a-z0-9]{38}$/.test(a);
}

/* ------------------------------------------------------------------ */
/* Demo transactions (mirroring realm entry points).                  */
/* ------------------------------------------------------------------ */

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

export function demoCreateEvent(input: CreateEventInput): number {
  const t = now();
  if (!input.name.trim()) throw new Error("turnup: event name must not be empty");
  if (!input.location && !input.onlineDetails)
    throw new Error("turnup: a physical location or online meeting details are required");
  if (input.depositUgnot <= 0)
    throw new Error("turnup: deposit must be a positive ugnot amount");
  if (input.capacity < 1) throw new Error("turnup: capacity must be at least 1");
  if (input.eventTime <= 0 || input.eventTime > input.endTime)
    throw new Error("turnup: event time must be positive and not after the end time");
  if (input.checkInOpen <= 0 || input.endTime <= input.checkInOpen)
    throw new Error("turnup: the check-in window must open before it closes at the end time");
  if (input.reservationCutoff <= t)
    throw new Error("turnup: the reservation cutoff must be in the future");
  if (input.reservationCutoff > input.checkInOpen)
    throw new Error("turnup: the reservation cutoff must not be after the check-in opening time");
  if (input.endTime <= t) throw new Error("turnup: the end time must be in the future");
  if (input.policy === Policy.Beneficiary && !looksLikeAddress(input.beneficiary))
    throw new Error("turnup: the beneficiary policy requires a valid beneficiary address");
  if (input.policy !== Policy.Beneficiary && input.beneficiary)
    throw new Error("turnup: a beneficiary may only be set for the beneficiary policy");

  const id = nextEventId++;
  const secret = "demo-" + Math.random().toString(36).slice(2, 12);
  demoSecrets.set(id, secret);
  events = [
    ...events,
    {
      id,
      name: input.name,
      description: input.description,
      organizer: DEMO_WALLET.address,
      eventTime: input.eventTime,
      location: input.location,
      onlineDetails: input.onlineDetails,
      depositUgnot: input.depositUgnot,
      capacity: input.capacity,
      reservedCount: 0,
      attendeesCount: 0,
      reservationCutoff: input.reservationCutoff,
      checkInOpen: input.checkInOpen,
      endTime: input.endTime,
      policy: input.policy,
      beneficiary: input.beneficiary,
      bondUgnot: input.bondUgnot,
      status: EventStatus.Open,
      outcome: EventOutcome.None,
      locked: false,
    },
  ];
  return id;
}

export function demoReserve(eventId: number): void {
  const ev = mustGet(eventId);
  const t = now();
  if (ev.status !== EventStatus.Open)
    throw new Error("turnup: the event is not open for reservations");
  if (t > ev.reservationCutoff)
    throw new Error("turnup: the reservation deadline has passed");
  if (ev.reservedCount >= ev.capacity)
    throw new Error("turnup: the event is full");
  if (reservations.some((r) => r.eventId === eventId && r.holder === DEMO_WALLET.address))
    throw new Error("turnup: one reservation per wallet per event");

  if (walletBalance < ev.depositUgnot)
    throw new Error("turnup: insufficient balance for the deposit");

  events = events.map((e) =>
    e.id === eventId
      ? { ...e, reservedCount: e.reservedCount + 1, locked: true }
      : e,
  );
  reservations = [
    ...reservations,
    {
      eventId,
      state: ReservationState.Active,
      depositUgnot: ev.depositUgnot,
      holder: DEMO_WALLET.address,
      createdAt: t,
    },
  ];
  walletBalance -= ev.depositUgnot;
}

export function demoOfferTransfer(eventId: number, toWallet: string): void {
  const ev = mustGet(eventId);
  const t = now();
  if (ev.status !== EventStatus.Open)
    throw new Error("turnup: the event is not open");
  if (t > ev.reservationCutoff)
    throw new Error("turnup: the transfer window has passed");
  if (!looksLikeAddress(toWallet)) throw new Error("turnup: invalid wallet address");
  if (toWallet === DEMO_WALLET.address)
    throw new Error("turnup: cannot offer a reservation to yourself");

  const res = reservations.find(
    (r) => r.eventId === eventId && r.holder === DEMO_WALLET.address,
  );
  if (!res || res.state !== ReservationState.Active)
    throw new Error("turnup: no active reservation to transfer");

  reservations = reservations.map((r) =>
    r === res ? { ...r, offeredTo: toWallet } : r,
  );
}

export function demoRevokeTransferOffer(eventId: number): void {
  const res = reservations.find(
    (r) => r.eventId === eventId && r.holder === DEMO_WALLET.address,
  );
  if (!res || res.state !== ReservationState.Active || !res.offeredTo)
    throw new Error("turnup: no pending offer");
  reservations = reservations.map((r) =>
    r === res ? { ...r, offeredTo: undefined } : r,
  );
}

export function demoActivateCheckIn(eventId: number): void {
  const ev = mustGet(eventId);
  const t = now();
  if (ev.status !== EventStatus.Open)
    throw new Error("turnup: check-in cannot be activated from the current event state");
  if (t < ev.checkInOpen)
    throw new Error("turnup: the check-in opening time has not been reached");
  if (t >= ev.endTime) throw new Error("turnup: the event has already ended");
  events = events.map((e) =>
    e.id === eventId ? { ...e, status: EventStatus.CheckInActive } : e,
  );
}

export function demoRotateSecret(eventId: number, newSecret: string): void {
  const ev = mustGet(eventId);
  if (ev.status !== EventStatus.CheckInActive)
    throw new Error("turnup: the check-in secret can only be rotated while check-in is active");
  if (newSecret.length < 8)
    throw new Error("turnup: the check-in secret must be at least 8 characters");
  demoSecrets.set(eventId, newSecret);
}

/** Check-in with the same authorization model as the realm: payload only. */
export function demoCheckIn(eventId: number, secret: string): void {
  const ev = mustGet(eventId);
  const t = now();
  if (ev.status !== EventStatus.CheckInActive)
    throw new Error("turnup: check-in is not active for this event");
  if (t >= ev.endTime) throw new Error("turnup: the event has ended; check-in is closed");
  if (secret === "" || secret !== getDemoSecret(eventId))
    throw new Error("turnup: invalid check-in authorization");

  const res = reservations.find(
    (r) => r.eventId === eventId && r.holder === DEMO_WALLET.address,
  );
  if (!res || res.state !== ReservationState.Active)
    throw new Error("turnup: no active reservation to check in with");

  reservations = reservations.map((r) =>
    r === res
      ? { ...r, state: ReservationState.CheckedIn, checkedInAt: t, offeredTo: undefined }
      : r,
  );
  events = events.map((e) =>
    e.id === eventId ? { ...e, attendeesCount: e.attendeesCount + 1 } : e,
  );
  walletBalance += ev.depositUgnot;
}

export function demoCancelEvent(eventId: number): void {
  const ev = mustGet(eventId);
  const t = now();
  if (ev.status !== EventStatus.Open && ev.status !== EventStatus.CheckInActive)
    throw new Error("turnup: the event cannot be cancelled from its current state");
  if (t >= ev.endTime) throw new Error("turnup: the event has already ended; settle it instead");

  /* Refund every active reservation of the demo persona (visible state only). */
  reservations = reservations.map((r) =>
    r.eventId === eventId && r.state === ReservationState.Active
      ? { ...r, state: ReservationState.Refunded, offeredTo: undefined }
      : r,
  );
  walletBalance += reservations
    .filter((r) => r.eventId === eventId && r.state === ReservationState.Refunded)
    .reduce((sum, r) => sum + r.depositUgnot, 0);
  events = events.map((e) =>
    e.id === eventId
      ? { ...e, status: EventStatus.Cancelled, outcome: EventOutcome.Cancelled }
      : e,
  );
}

export function demoSettle(eventId: number): void {
  const ev = mustGet(eventId);
  const t = now();
  if (ev.status === EventStatus.Cancelled || ev.status === EventStatus.Settled)
    throw new Error("turnup: the event is already settled or cancelled");
  if (t < ev.endTime) throw new Error("turnup: the event has not ended yet");

  const outcome =
    ev.status === EventStatus.CheckInActive
      ? EventOutcome.Completed
      : EventOutcome.OrganizerFailed;

  reservations = reservations.map((r) => {
    if (r.eventId !== eventId || r.state !== ReservationState.Active) return r;
    if (outcome === EventOutcome.OrganizerFailed || ev.attendeesCount === 0) {
      /* Zero attendance protection / organizer failure: refund. */
      return { ...r, state: ReservationState.Refunded };
    }
    return { ...r, state: ReservationState.Forfeited };
  });
  walletBalance += reservations
    .filter((r) => r.eventId === eventId && r.state === ReservationState.Refunded)
    .reduce((sum, r) => sum + r.depositUgnot, 0);

  events = events.map((e) =>
    e.id === eventId ? { ...e, status: EventStatus.Settled, outcome } : e,
  );
}
