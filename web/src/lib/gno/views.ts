import { decodeTypedValue, type GnoPrimitiveValue } from "@gnolang/gno-js-client";
import { getGnoProvider } from "@/lib/gno/client";
import { REALM_PATH } from "@/lib/config";
import type { EventInfo, MyReservationInfo } from "@/lib/types";
import {
  EventOutcome,
  EventStatus,
  Policy,
  ReservationState,
} from "@/lib/gno/constants";

/**
 * Live read layer - Phase 4.6.
 *
 * Every read goes through the realm's public, read-only views (Phase 4.5 +
 * ReservationView): AllEventIDs for discovery, EventView for event display
 * data, ReservationView for the wallet's own reservation, CurrentHolders +
 * ReservationView for incoming transfer offers, GetEventQR for the check-in
 * QR. No expression in this file reads the realm's package state directly,
 * so the frontend is decoupled from the realm's internal layout.
 *
 * vm/qeval JSON encodes struct fields positionally (without names), so the
 * decoders below decode each view's fields by their contract-defined order.
 * All unknown-value conventions mirror the realm's zero-value conventions:
 * EventView returns ID == 0 for unknown events, ReservationView returns
 * State == 0 for unknown events and wallet-less reservations.
 */

/* ---- low-level helpers ---- */

function num(v: GnoPrimitiveValue, what: string): number {
  if (typeof v === "number") return v;
  if (typeof v === "bigint") return Number(v);
  throw new Error(`turnup: unexpected value for ${what}: ${String(v)}`);
}

function str(v: GnoPrimitiveValue): string {
  return typeof v === "string" ? v : "";
}

interface RawTypedValue {
  T?: unknown;
  V?: unknown;
  N?: string;
}

/** Type guard for the raw response entry of an expression. */
function rawResultEntry(json: unknown): { T?: unknown; V?: unknown; N?: string } | undefined {
  const results = (json as { results?: unknown[] }).results;
  return Array.isArray(results) ? (results[0] as RawTypedValue | undefined) : undefined;
}

/**
 * Evaluate an expression that returns an []interface{} of primitives,
 * e.g. AllEventIDs().
 */
async function evalArray(expr: string): Promise<GnoPrimitiveValue[]> {
  const p = await getGnoProvider();
  const json = await p.evaluateExpressionJSON(REALM_PATH, expr);
  const atError = (json as { "@error"?: string })["@error"];
  if (atError !== undefined) throw new Error(atError || "query failed");
  const first = rawResultEntry(json);
  if (!first) throw new Error("query returned no results");
  const value = first.V as { Base?: { List?: RawTypedValue[] } } | undefined;
  const list = value?.Base?.List;
  if (!Array.isArray(list)) {
    throw new Error("query returned an unexpected shape");
  }
  return list.map((tv) => decodeTypedValue(tv));
}

/** Evaluate an expression returning a single primitive. */
async function evalScalar<T extends GnoPrimitiveValue>(expr: string): Promise<T> {
  const p = await getGnoProvider();
  const json = await p.evaluateExpressionJSON(REALM_PATH, expr);
  const atError = (json as { "@error"?: string })["@error"];
  if (atError !== undefined) throw new Error(atError || "query failed");
  const first = rawResultEntry(json);
  if (!first) throw new Error("query returned no results");
  return decodeTypedValue(first) as T;
}

/**
 * Evaluate an expression returning a struct (e.g. EventView(3)) and decode
 * its fields positionally: vm/qeval JSON encodes struct fields without
 * names, as an array of TypedValues under V.Fields. The field order is part
 * of each view's read contract (see r/turnup/views.gno).
 */
async function evalStructFields(expr: string): Promise<GnoPrimitiveValue[]> {
  const p = await getGnoProvider();
  const json = await p.evaluateExpressionJSON(REALM_PATH, expr);
  const atError = (json as { "@error"?: string })["@error"];
  if (atError !== undefined) throw new Error(atError || "query failed");
  const first = rawResultEntry(json);
  if (!first) throw new Error("query returned no results");
  const fields = decodeStructFields(first);
  return fields.map((tv) => decodeTypedValue(tv));
}

/** Extract a struct value's raw field TypedValues (pure; field order kept). */
export function decodeStructFields(raw: unknown): RawTypedValue[] {
  const value = (raw as { V?: { Fields?: unknown } }).V;
  const fields = (value as { Fields?: unknown } | undefined)?.Fields;
  if (!Array.isArray(fields)) {
    throw new Error("turnup: query did not return a struct value");
  }
  return fields as RawTypedValue[];
}

/** Escape a wallet address for embedding in an expression (defensive). */
function safeAddr(a: string): string {
  if (!/^g1[a-z0-9]{38}$/.test(a)) throw new Error("turnup: invalid address");
  return a;
}

/* ---- event reads ---- */

/** Every event ID on the realm, in ascending creation order. */
async function fetchEventIds(): Promise<number[]> {
  const ids = await evalArray("AllEventIDs()");
  return ids.map((v) => num(v, "event id"));
}

/** Parse one event's field array (pure; order matches EventViewData). */
export function parseEvent(v: GnoPrimitiveValue[]): EventInfo {
  return {
    id: num(v[0], "id"),
    name: str(v[1]),
    description: str(v[2]),
    organizer: str(v[19]),
    eventTime: num(v[3], "eventTime"),
    location: str(v[4]),
    onlineDetails: str(v[5]),
    depositUgnot: num(v[6], "deposit"),
    capacity: num(v[7], "capacity"),
    reservedCount: num(v[17], "reservedCount"),
    attendeesCount: num(v[18], "attendeesCount"),
    reservationCutoff: num(v[8], "reservationCutoff"),
    checkInOpen: num(v[9], "checkInOpen"),
    endTime: num(v[10], "endTime"),
    policy: num(v[11], "policy") as EventInfo["policy"],
    beneficiary: str(v[12]),
    bondUgnot: num(v[13], "bond"),
    status: num(v[14], "status") as EventInfo["status"],
    outcome: num(v[15], "outcome") as EventInfo["outcome"],
    locked: v[16] === true,
  };
}

/**
 * Map EventView's decoded fields to the display model; null when the realm
 * returned the zero value (ID == 0 ⇒ unknown event).
 */
export function parseEventView(v: GnoPrimitiveValue[]): EventInfo | null {
  if (v.length === 0) return null;
  if (num(v[0], "id") === 0) return null;
  return parseEvent(v);
}

export async function fetchEventsLive(): Promise<EventInfo[]> {
  const ids = await fetchEventIds();
  const events = await Promise.all(
    ids.map((id) =>
      evalStructFields(`EventView(${id})`)
        .then(parseEventView)
        .catch(() => null),
    ),
  );
  return events
    .filter((e): e is EventInfo => e !== null)
    .sort((a, b) => a.eventTime - b.eventTime);
}

export async function fetchEventLive(eventId: number): Promise<EventInfo | undefined> {
  try {
    return parseEventView(await evalStructFields(`EventView(${eventId})`)) ?? undefined;
  } catch {
    return undefined;
  }
}

/**
 * The IDs of every event a wallet organized (EventsByOrganizer view),
 * in creation order. Used to discover a just-created event after its
 * transaction commits: diff against the pre-submission snapshot.
 */
export async function fetchOrganizerEventIdsLive(organizer: string): Promise<number[]> {
  const addr = safeAddr(organizer);
  const ids = await evalArray(`EventsByOrganizer(address("${addr}"))`);
  return ids.map((v) => num(v, "organizer event id"));
}

/* ---- wallet reads ---- */

/**
 * Map ReservationView's decoded fields to the display model; null when the
 * realm returned the zero value (State == 0 ⇒ no reservation for the
 * wallet). Fields, in order: State, DepositAmount, OfferedTo, CreatedAt,
 * CheckedInAt (see r/turnup ReservationViewData).
 */
export function parseReservationView(
  eventId: number,
  wallet: string,
  v: GnoPrimitiveValue[],
): MyReservationInfo | null {
  if (v.length === 0) return null;
  const stateNum = num(v[0], "state");
  if (stateNum === ReservationState.None) return null;
  /* HeldDeposit semantics: only an ACTIVE reservation reports an
     outstanding deposit; historical states report 0 (the display layer
     enriches them with the event's locked amount). */
  const storedDeposit = num(v[1], "deposit");
  return {
    eventId,
    state: stateNum as MyReservationInfo["state"],
    depositUgnot: stateNum === ReservationState.Active ? storedDeposit : 0,
    holder: wallet,
    offeredTo: str(v[2]) || undefined,
    createdAt: num(v[3], "createdAt"),
    checkedInAt: num(v[4], "checkedInAt") || undefined,
  };
}

/** The wallet's reservation on one event. */
export async function fetchReservationLive(
  eventId: number,
  wallet: string,
): Promise<MyReservationInfo | null> {
  const addr = safeAddr(wallet);
  const fields = await evalStructFields(
    `ReservationView(${eventId}, address("${addr}"))`,
  );
  return parseReservationView(eventId, addr, fields);
}

/** The wallet's reservations across all events. */
export async function fetchMyReservationsLive(wallet: string): Promise<MyReservationInfo[]> {
  const ids = await fetchEventIds();
  const results = await Promise.all(
    ids.map((id) => fetchReservationLive(id, wallet).catch(() => null)),
  );
  return results.filter((r): r is MyReservationInfo => r !== null);
}

/**
 * Detect a reservation offered TO the wallet (for the transfer-accept flow):
 * one query for the current holders, then one expression reading each
 * holder's pending offer target through the public ReservationView.
 */
export async function fetchIncomingOfferLive(
  eventId: number,
  wallet: string,
): Promise<string | null> {
  const me = safeAddr(wallet);
  const holders = (await evalArray(`CurrentHolders(${eventId})`))
    .map((h) => str(h))
    .filter(Boolean);
  if (holders.length === 0) return null;

  const expr =
    `[]interface{}{` +
    holders
      .map(
        (h) =>
          `ReservationView(${eventId}, address("${safeAddr(h)}")).OfferedTo.String()`,
      )
      .join(", ") +
    `}`;
  const offers = await evalArray(expr).catch(() => [] as GnoPrimitiveValue[]);
  for (let i = 0; i < holders.length; i++) {
    if (str(offers[i]) === me) return holders[i];
  }
  return null;
}

/** The event QR payload - straight from the realm's public GetEventQR. */
export async function fetchEventQRLive(eventId: number): Promise<string> {
  const qr = await evalScalar<string>(`GetEventQR(${eventId})`);
  return qr.trim().replace(/^"|"$/g, "");
}

export { EventStatus, EventOutcome, Policy };
