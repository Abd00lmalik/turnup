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
 * Live read layer — Phase 4E.
 *
 * Reads use the realm's public, read-only interfaces where they exist
 * (Render, GetEventQR, ReservationState, HeldDeposit, CurrentHolders) and
 * documented `vm/qeval` state expressions for display fields no view
 * exposes (description, schedule, location, policy…).
 *
 * ⚠ API gap — approval requested (see handoff.md): the realm exposes no
 * view returning an event's display fields, so the expressions below read
 * package state directly (`events[N].Field`). This couples the frontend to
 * the realm's internal layout (acceptable while we control both sides and
 * the realm is undeployed). Requested for Phase 5: a public
 * `EventView(eventID)` returning all display fields, after which the
 * state-expression fallbacks can be deleted.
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

/** Evaluate an expression that returns an []interface{} of primitives. */
async function evalArray(expr: string): Promise<GnoPrimitiveValue[]> {
  const p = await getGnoProvider();
  const json = await p.evaluateExpressionJSON(REALM_PATH, expr);
  const atError = (json as { "@error"?: string })["@error"];
  if (atError !== undefined) throw new Error(atError || "query failed");
  const first = (json as { results?: RawTypedValue[] }).results?.[0];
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
  const first = (json as { results?: RawTypedValue[] }).results?.[0];
  if (!first) throw new Error("query returned no results");
  return decodeTypedValue(first) as T;
}

/** Escape a wallet address for embedding in an expression (defensive). */
function safeAddr(a: string): string {
  if (!/^g1[a-z0-9]{38}$/.test(a)) throw new Error("turnup: invalid address");
  return a;
}

/* ---- event reads ---- */

/**
 * All event IDs, parsed from the realm's public Render("") table
 * (| Event | Status | Reserved | Attendees |, one row per event).
 */
/** Parse event IDs from the Render("") markdown table (pure). */
export function parseRenderTableIds(table: string): number[] {
  const ids: number[] = [];
  const re = /^\|\s*(\d+)\s+[^\n|]*\|/gm;
  let m: RegExpExecArray | null;
  while ((m = re.exec(table))) {
    ids.push(Number(m[1]));
  }
  return ids;
}

async function fetchEventIds(): Promise<number[]> {
  const p = await getGnoProvider();
  const table = await p.getRenderOutput(REALM_PATH, "");
  return parseRenderTableIds(table);
}

/** One event's full display data in a single qeval (field order is fixed). */
function eventExpr(id: number): string {
  return (
    `[]interface{}{events[${id}].ID, events[${id}].Name, events[${id}].Description, ` +
    `events[${id}].EventTime, events[${id}].Location, events[${id}].OnlineDetails, ` +
    `events[${id}].DepositAmount, events[${id}].Capacity, events[${id}].ReservationCutoff, ` +
    `events[${id}].CheckInOpen, events[${id}].EndTime, events[${id}].Policy, ` +
    `events[${id}].Beneficiary.String(), events[${id}].BondAmount, events[${id}].Status, ` +
    `events[${id}].Outcome, events[${id}].Locked, len(events[${id}].Reservations), ` +
    `len(events[${id}].Attendees), events[${id}].Organizer.String()}`
  );
}

/** Parse one event's field array (pure; field order matches eventExpr). */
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

export async function fetchEventsLive(): Promise<EventInfo[]> {
  const ids = await fetchEventIds();
  const events = await Promise.all(
    ids.map((id) => evalArray(eventExpr(id)).then(parseEvent).catch(() => null)),
  );
  return events.filter((e): e is EventInfo => e !== null).sort((a, b) => a.eventTime - b.eventTime);
}

export async function fetchEventLive(eventId: number): Promise<EventInfo | undefined> {
  try {
    return parseEvent(await evalArray(eventExpr(eventId)));
  } catch {
    return undefined;
  }
}

/* ---- wallet reads ---- */

/** The wallet's reservation on one event (public view ReservationState first). */
export async function fetchReservationLive(
  eventId: number,
  wallet: string,
): Promise<MyReservationInfo | null> {
  const addr = safeAddr(wallet);
  const state = await evalScalar<number | bigint>(
    `ReservationState(${eventId}, address("${addr}"))`,
  );
  const stateNum = Number(state);
  if (stateNum === ReservationState.None) return null;

  /* Details only read when a reservation exists (no nil deref possible). */
  const [offeredTo, createdAt, checkedInAt, deposit] = await evalArray(
    `[]interface{}{events[${eventId}].Reservations[address("${addr}")].OfferedTo.String(), ` +
      `events[${eventId}].Reservations[address("${addr}")].CreatedAt, ` +
      `events[${eventId}].Reservations[address("${addr}")].CheckedInAt, ` +
      `HeldDeposit(${eventId}, address("${addr}"))}`,
  );

  return {
    eventId,
    state: stateNum as MyReservationInfo["state"],
    /* HeldDeposit is only nonzero while ACTIVE; other states inherit the
       event deposit for display. */
    depositUgnot: stateNum === ReservationState.Active ? num(deposit, "deposit") : 0,
    holder: addr,
    offeredTo: str(offeredTo) || undefined,
    createdAt: num(createdAt, "createdAt"),
    checkedInAt: num(checkedInAt, "checkedInAt") || undefined,
  };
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
 * reads every current holder's OfferedTo in one expression.
 */
export async function fetchIncomingOfferLive(
  eventId: number,
  wallet: string,
): Promise<string | null> {
  const me = safeAddr(wallet);
  const holders = (
    await evalArray(`CurrentHolders(${eventId})`)
  )
    .map((h) => str(h))
    .filter(Boolean);
  if (holders.length === 0) return null;

  const expr =
    `[]interface{}{` +
    holderList(holders, eventId) +
    `}`;
  const offers = await evalArray(expr).catch(() => [] as GnoPrimitiveValue[]);
  for (let i = 0; i < holders.length; i++) {
    if (str(offers[i]) === me) return holders[i];
  }
  return null;
}

function holderList(holders: string[], eventId: number): string {
  return holders
    .map((h) => `events[${eventId}].Reservations[address("${safeAddr(h)}")].OfferedTo.String()`)
    .join(", ");
}

/** The event QR payload — straight from the realm's public GetEventQR. */
export async function fetchEventQRLive(eventId: number): Promise<string> {
  const qr = await evalScalar<string>(`GetEventQR(${eventId})`);
  return qr.trim().replace(/^"|"$/g, "");
}

export { EventStatus, EventOutcome, Policy };
