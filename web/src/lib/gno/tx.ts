/**
 * Live transaction layer - maps every UI action to its realm entry point
 * with arguments exactly as `r/turnup` declares them. No financial rules
 * are computed here; amounts come from realm reads (event.depositUgnot).
 */

import {
  adenaCallRealm,
  confirmTransaction,
  TxExecutionError,
  TxPendingError,
  type RealmCall,
} from "@/lib/wallet/adena";

export type { RealmCall };

export interface TxResult {
  /** Included in a committed block AND executed successfully. */
  confirmed: boolean;
  hash: string;
  /** Inclusion height (0 when unknown). */
  height: number;
}

/**
 * Execute + confirm a realm call.
 *
 * Wallet approval and broadcast are NOT proof of execution: the wallet
 * merely signed and relayed the transaction. This waits until the
 * transaction is committed in a block and checks its execution result:
 *  - committed + executed  -> resolves with {confirmed: true}
 *  - committed + failed    -> throws TxExecutionError (realm panic message)
 *  - not observed in time  -> throws TxPendingError (may still land;
 *                             callers must not claim success)
 * A rejection inside the wallet propagates as AdenaError.
 */
export async function submitRealmTx(call: RealmCall): Promise<TxResult> {
  const hash = await adenaCallRealm(call);
  if (!hash) {
    throw new TxPendingError(
      "The wallet submitted the transaction but returned no hash to watch. " +
        "Check the event again in a moment.",
    );
  }
  const outcome = await confirmTransaction(hash);
  if (outcome.status === "failed") {
    throw new TxExecutionError(outcome.message);
  }
  if (outcome.status === "pending") {
    throw new TxPendingError(
      "The transaction is still confirming on-chain. It may take a moment - " +
        "check again shortly.",
    );
  }
  return { confirmed: true, hash, height: outcome.height };
}

/* ---- callers (argument strings mirror the Gno signatures) ---- */

/** Reserve: attach exactly the deposit (from realm data) in ugnot. */
export function txReserve(eventId: number, depositUgnot: number): RealmCall {
  return {
    func: "Reserve",
    args: [String(eventId)],
    send: `${depositUgnot}ugnot`,
    gasWanted: 3_000_000,
  };
}

export function txOfferTransfer(eventId: number, toWallet: string): RealmCall {
  return { func: "OfferTransfer", args: [String(eventId), toWallet] };
}

export function txRevokeTransferOffer(eventId: number): RealmCall {
  return { func: "RevokeTransferOffer", args: [String(eventId)] };
}

export function txAcceptTransfer(eventId: number): RealmCall {
  return { func: "AcceptTransfer", args: [String(eventId)] };
}

/** CheckIn: the shared-QR secret from the payload; refund happens on-chain. */
export function txCheckIn(eventId: number, secret: string): RealmCall {
  return { func: "CheckIn", args: [String(eventId), secret], gasWanted: 5_000_000 };
}

export function txActivateCheckIn(eventId: number): RealmCall {
  return { func: "ActivateCheckIn", args: [String(eventId)] };
}

export function txRotateCheckInSecret(eventId: number, newSecret: string): RealmCall {
  return { func: "RotateCheckInSecret", args: [String(eventId), newSecret] };
}

export function txCancelEvent(eventId: number): RealmCall {
  return { func: "CancelEvent", args: [String(eventId)], gasWanted: 5_000_000 };
}

export function txSettle(eventId: number): RealmCall {
  return { func: "Settle", args: [String(eventId)], gasWanted: 5_000_000 };
}

export interface CreateEventArgs {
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
  policy: number;
  beneficiary: string;
  bondUgnot: number;
  /** Organizer-chosen shared QR secret (>= 8 chars, generated client-side). */
  checkInSecret: string;
}

/** CreateEvent with the optional bond attached as the send envelope. */
export function txCreateEvent(a: CreateEventArgs): RealmCall {
  return {
    func: "CreateEvent",
    args: [
      a.name,
      a.description,
      String(a.eventTime),
      a.location,
      a.onlineDetails,
      String(a.depositUgnot),
      String(a.capacity),
      String(a.reservationCutoff),
      String(a.checkInOpen),
      String(a.endTime),
      String(a.policy),
      a.beneficiary,
      a.checkInSecret,
    ],
    send: a.bondUgnot > 0 ? `${a.bondUgnot}ugnot` : undefined,
    gasWanted: 5_000_000,
  };
}

/** Generate a high-entropy shared QR secret (the realm only checks length). */
export function generateCheckInSecret(): string {
  const bytes = new Uint8Array(16);
  crypto.getRandomValues(bytes);
  return (
    "tu-" +
    Array.from(bytes, (b) => b.toString(36).padStart(2, "0")).join("").slice(0, 22)
  );
}
