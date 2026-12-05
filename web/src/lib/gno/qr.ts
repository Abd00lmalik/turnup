import { QR_PAYLOAD_PREFIX } from "@/lib/gno/constants";

/**
 * QR payload parsing — the realm-issued format is
 * `turnup://checkin/<eventID>/<secret>` (see GetEventQR). Shared by the
 * scanner and any manual entry field.
 */

export interface CheckInPayload {
  eventId: number;
  secret: string;
}

/** Parse "turnup://checkin/1/secret" (or a bare "1/secret") → payload. */
export function parseCheckInPayload(raw: string): CheckInPayload | null {
  const value = raw.trim();
  const stripped = value.startsWith(QR_PAYLOAD_PREFIX)
    ? value.slice(QR_PAYLOAD_PREFIX.length)
    : value;
  const parts = stripped.split("/");
  if (parts.length === 2 && Number.isInteger(Number(parts[0])) && parts[1] !== "") {
    const eventId = Number(parts[0]);
    if (eventId > 0) return { eventId, secret: parts[1] };
  }
  return null;
}

/** Build the payload string (used by tests and debug tooling). */
export function buildCheckInPayload(eventId: number, secret: string): string {
  return `${QR_PAYLOAD_PREFIX}${eventId}/${secret}`;
}
