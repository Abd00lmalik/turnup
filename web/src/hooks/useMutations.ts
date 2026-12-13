import { useMutation, useQueryClient } from "@tanstack/react-query";
import { useApp } from "@/lib/wallet/WalletProvider";
import { looksLikeAddress } from "@/lib/format";
import type { CreateEventInput } from "@/lib/types";
import {
  AdenaError,
  AdenaSilentError,
  TxPendingError,
} from "@/lib/wallet/adena";

/**
 * Mutation hooks - every state-changing user action goes through here.
 *
 * Each action signs the matching realm entry point with Adena and then
 * follows the shared transaction lifecycle (see submitRealmTx): the
 * wallet's commit evidence (Adena broadcasts and waits for the block)
 * confirms the transaction immediately; a hash-only wallet response falls
 * back to the bounded RPC confirmation. Failed execution and confirmation
 * timeouts throw, so the UI can never show success for a failed or
 * unconfirmed transaction.
 *
 * A committed transaction and the data refresh that follows are separate
 * steps: after a commit the caches are invalidated and the wallet balance
 * is re-read; if a read lags, the UI keeps the last known state and the
 * next poll catches up - a committed transaction is never reported as
 * failed because the display refresh was slow.
 *
 * CreateEvent extends that guarantee across the whole success flow: the
 * mutation resolves "ready" once the new event's ID is read back, or
 * "created-unlisted" when the chain (degraded RPC) has not listed it
 * within the bounded discovery budget - NEVER as an error, because the
 * transaction itself is confirmed. The unlisted state carries the tx hash
 * and a read-only retry (useDiscoverCreatedEvent); no code path ever
 * resubmits the creation.
 *
 * The chain - not the wallet's callback - is the source of truth for
 * whether the event exists. A mobile wallet can approve, broadcast and
 * then never report back (the owner-reported Mises freeze: the event WAS
 * on-chain while the app sat on "Creating on-chain…" forever). Two
 * read-only recoveries close that hole (see useCreateEvent): a parallel
 * chain watchdog that starts polling the realm after RECOVERY_GRACE_MS of
 * wallet silence, and a post-error recovery pass for UNKNOWN-outcome
 * wallet failures. Both only ever accept an event that positively
 * matches the submitted parameters AND is new relative to the
 * pre-submit snapshot, and neither ever signs anything.
 */

export interface TxOutcomeToast {
  tone: "error" | "warning" | "info";
  title: string;
  description: string;
}

/**
 * Classify a transaction error into the exact toast copy shown to the
 * user. Unknown outcomes (pending, silent wallet, network timeout) are
 * NEVER phrased as failures - the transaction may still land, and
 * repeating the action before checking could double-book a spot.
 */
export function describeTxError(err: unknown): TxOutcomeToast {
  const name = err instanceof Error ? err.name : "";
  const message = err instanceof Error ? err.message : String(err);
  if (name === "TxPendingError") {
    return {
      tone: "warning",
      title: "Still confirming on-chain",
      description:
        message ||
        "The transaction was submitted but has not been observed in a block yet. " +
          "Check the event page in a moment before retrying.",
    };
  }
  if (name === "AdenaSilentError") {
    return {
      tone: "warning",
      title: "The wallet did not report back",
      description:
        "The approval may still be processing on-chain. Check the event page " +
        "in a moment - do not repeat the action until you know it landed.",
    };
  }
  if (name === "TxExecutionError") {
    return {
      tone: "error",
      title: "The transaction failed on-chain",
      description: message || "The realm rejected the operation.",
    };
  }
  if (/network time|did not answer in time/i.test(message)) {
    return {
      tone: "warning",
      title: "The network was too slow",
      description:
        "The transaction may still go through. Check the event page in a " +
        "moment before retrying, so a spot is not booked twice.",
    };
  }
  return {
    tone: "error",
    title: "Request failed",
    description: message || "Something went wrong.",
  };
}

function useInvalidate() {
  const qc = useQueryClient();
  const { refresh } = useApp();
  return () => {
    void qc.invalidateQueries({ queryKey: ["events"] });
    void qc.invalidateQueries({ queryKey: ["event"] });
    void qc.invalidateQueries({ queryKey: ["event-qr"] });
    void qc.invalidateQueries({ queryKey: ["my-reservations"] });
    void qc.invalidateQueries({ queryKey: ["incoming-offer"] });
    /* The wallet balance moves with every committed transaction. */
    refresh();
  };
}

/** How long the post-commit discovery may poll before the confirmed
 * transaction is preserved as "created-unlisted" (the screen offers a
 * read-only retry). Reads that hang cost their full RPC timeout each,
 * so this budget - not a try count - bounds the user's wait. */
const DISCOVERY_BUDGET_MS = 15_000;
/** How long the user-triggered "Find my event" retry may poll. */
const DISCOVERY_RETRY_BUDGET_MS = 8_000;
const DISCOVERY_INTERVAL_MS = 2_000;

/** Silence before the parallel chain watchdog starts asking the realm
 * (read-only) whether the creation already landed while the wallet
 * still has not reported back. A healthy wallet answers within a few
 * seconds; silence beyond this usually means the wallet approved and
 * broadcast but will never call back (the owner-reported mobile-wallet
 * freeze) - so the realm itself is asked instead. */
export const RECOVERY_GRACE_MS = 25_000;
/** Pause between chain-watchdog passes. */
const RECOVERY_PASS_PAUSE_MS = 2_000;

const sleep = (ms: number) => new Promise<void>((resolve) => setTimeout(resolve, ms));

/**
 * True when a wallet/transaction error means the outcome is UNKNOWN -
 * the transaction may have been signed, broadcast or even committed
 * despite the error (a silent wallet, a submitted-but-unobserved tx, or
 * the wallet's generic "unexpected error"). Such errors earn a read-only
 * recovery pass; definite outcomes (a user rejection, an on-chain
 * execution failure - nothing was created) do not and surface as-is.
 */
function isUnknownTxOutcome(err: unknown): boolean {
  if (err instanceof AdenaSilentError) return true;
  if (err instanceof TxPendingError) return true;
  return err instanceof AdenaError && err.code >= 9000;
}

/**
 * After a committed CreateEvent transaction, find the new event's ID.
 * The wallet flow does not return CreateEvent's return value, so the
 * realm is read back and the new event identified by a POSITIVE match
 * (same organizer, name, event time, capacity and deposit - the exact
 * parameters that were just submitted). Only an event that positively
 * matches is accepted, so a missing pre-submission snapshot can never
 * resolve to an older, unrelated event (which would show the wrong
 * QR). Identical duplicates (the same wallet re-creating the same
 * event) resolve to the highest matching ID - the newest one.
 *
 * `knownIds` (the pre-submission snapshot) only narrows the candidates;
 * null means the snapshot read failed and every organizer event is a
 * candidate. Returns undefined when the event is not listed within the
 * budget - the caller keeps the confirmed transaction and retries reads.
 */
async function discoverCreatedEventId(
  organizer: string,
  knownIds: ReadonlySet<number> | null,
  input: CreateEventInput,
  budgetMs: number = DISCOVERY_BUDGET_MS,
): Promise<number | undefined> {
  const { fetchOrganizerEventIdsLive, fetchEventLive } = await import("@/lib/gno/views");

  const matches = (id: number) =>
    fetchEventLive(id).then((ev) =>
      ev &&
      ev.organizer === organizer &&
      ev.name === input.name &&
      ev.eventTime === input.eventTime &&
      ev.capacity === input.capacity &&
      ev.depositUgnot === input.depositUgnot
        ? id
        : undefined,
    );

  const check = async (): Promise<number | undefined> => {
    const ids = await fetchOrganizerEventIdsLive(organizer).catch(() => undefined);
    if (!ids) return undefined; /* this read failed - retry in budget */
    const candidates = knownIds ? ids.filter((id) => !knownIds.has(id)) : ids;
    let best: number | undefined;
    for (const id of candidates) {
      const hit = await matches(id);
      if (hit !== undefined && (best === undefined || hit > best)) best = hit;
    }
    return best;
  };

  const deadline = Date.now() + budgetMs;
  for (;;) {
    let found: number | undefined;
    try {
      found = await check();
    } catch {
      found = undefined; /* transient read error - retry in budget */
    }
    if (found !== undefined) return found;
    if (Date.now() + DISCOVERY_INTERVAL_MS >= deadline) return undefined;
    await new Promise((r) => setTimeout(r, DISCOVERY_INTERVAL_MS));
  }
}

/**
 * The post-commit outcome of a CreateEvent transaction.
 *
 * - "ready": the transaction committed AND the new event's ID was read
 *   back from the realm; the success screen can show the check-in QR.
 * - "created-unlisted": the transaction committed (it is on-chain - do
 *   not resubmit!), but the event could not be listed within the bounded
 *   discovery budget (degraded RPC). The UI keeps the confirmed result
 *   and offers a read-only retry (useDiscoverCreatedEvent).
 */
export type CreateEventResult =
  | { kind: "ready"; eventId: number; txHash: string }
  | { kind: "created-unlisted"; txHash: string };

/**
 * txHash "" marks a recovery: the event was proven to exist by reading
 * the realm (the chain watchdog or a post-error pass), but the wallet
 * never reported a hash to display. The success screen shows the QR and
 * simply omits the transaction line in that case.
 */

/** Submit + strict confirmation gate (see submitRealmTx). */
async function liveTx(
  build: () => import("@/lib/gno/tx").RealmCall,
): Promise<import("@/lib/gno/tx").TxResult> {
  const { submitRealmTx } = await import("@/lib/gno/tx");
  return submitRealmTx(build());
}

/** Reserve a spot: attach exactly the deposit the realm reports. */
export function useReserve() {
  const invalidate = useInvalidate();
  return useMutation({
    mutationFn: async ({
      eventId,
      depositUgnot,
    }: {
      eventId: number;
      /** The deposit as read from the realm; sent as the coin envelope. */
      depositUgnot: number;
    }) => {
      const { txReserve } = await import("@/lib/gno/tx");
      /* Commit evidence (or the bounded RPC confirmation) decides the
         outcome; the success feedback is immediate. The UI refresh is a
         separate step (invalidate + periodic refetch) - a slow read can
         never delay or fail a committed transaction. */
      await liveTx(() => txReserve(eventId, depositUgnot));
    },
    onSuccess: invalidate,
  });
}

export function useOfferTransfer() {
  const invalidate = useInvalidate();
  return useMutation({
    mutationFn: async ({
      eventId,
      toWallet,
    }: {
      eventId: number;
      toWallet: string;
    }) => {
      const { txOfferTransfer } = await import("@/lib/gno/tx");
      await liveTx(() => txOfferTransfer(eventId, toWallet));
    },
    onSuccess: invalidate,
  });
}

export function useRevokeTransferOffer() {
  const invalidate = useInvalidate();
  return useMutation({
    mutationFn: async (eventId: number) => {
      const { txRevokeTransferOffer } = await import("@/lib/gno/tx");
      await liveTx(() => txRevokeTransferOffer(eventId));
    },
    onSuccess: invalidate,
  });
}

/** Accept a reservation offered to the connected wallet. */
export function useAcceptTransfer() {
  const invalidate = useInvalidate();
  return useMutation({
    mutationFn: async (eventId: number) => {
      const { txAcceptTransfer } = await import("@/lib/gno/tx");
      await liveTx(() => txAcceptTransfer(eventId));
    },
    onSuccess: invalidate,
  });
}

/** Guest check-in: payload = turnup://checkin/<eventID>/<secret> or raw secret. */
export function useCheckIn() {
  const invalidate = useInvalidate();
  return useMutation({
    mutationFn: async (payload: { eventId: number; secret: string }) => {
      const { txCheckIn } = await import("@/lib/gno/tx");
      /* Commit evidence decides the outcome; the deposit refund happened
         in that committed transaction. The UI refresh follows separately
         (invalidate + periodic refetch) - a slow read never delays the
         check-in success feedback. */
      await liveTx(() => txCheckIn(payload.eventId, payload.secret));
    },
    onSuccess: invalidate,
  });
}

export function useActivateCheckIn() {
  const invalidate = useInvalidate();
  return useMutation({
    mutationFn: async (eventId: number) => {
      const { txActivateCheckIn } = await import("@/lib/gno/tx");
      await liveTx(() => txActivateCheckIn(eventId));
    },
    onSuccess: invalidate,
  });
}

export function useRotateSecret() {
  const invalidate = useInvalidate();
  return useMutation({
    mutationFn: async ({
      eventId,
      newSecret,
    }: {
      eventId: number;
      newSecret: string;
    }) => {
      const { txRotateCheckInSecret } = await import("@/lib/gno/tx");
      await liveTx(() => txRotateCheckInSecret(eventId, newSecret));
    },
    onSuccess: invalidate,
  });
}

export function useCancelEvent() {
  const invalidate = useInvalidate();
  return useMutation({
    mutationFn: async (eventId: number) => {
      const { txCancelEvent } = await import("@/lib/gno/tx");
      await liveTx(() => txCancelEvent(eventId));
    },
    onSuccess: invalidate,
  });
}

export function useSettleEvent() {
  const invalidate = useInvalidate();
  return useMutation({
    mutationFn: async (eventId: number) => {
      const { txSettle } = await import("@/lib/gno/tx");
      await liveTx(() => txSettle(eventId));
    },
    onSuccess: invalidate,
  });
}

export function useCreateEvent() {
  const { wallet } = useApp();
  const invalidate = useInvalidate();
  return useMutation({
    mutationFn: async (input: CreateEventInput): Promise<CreateEventResult> => {
      const { txCreateEvent, generateCheckInSecret } = await import("@/lib/gno/tx");
      const { fetchOrganizerEventIdsLive } = await import("@/lib/gno/views");
      if (!wallet.address) {
        throw new Error("No connected wallet to sign the creation.");
      }
      const organizer = wallet.address;
      /* Snapshot this organizer's event IDs before the transaction so
         the new event can be identified afterwards. A failed snapshot
         read is null (UNKNOWN), never an empty list: "empty" would make
         every older event look fresh. */
      const before = await fetchOrganizerEventIdsLive(organizer).catch(() => null);
      const beforeSet = before === null ? null : new Set(before);

      const txPromise = liveTx(() =>
        txCreateEvent({ ...input, checkInSecret: generateCheckInSecret() }),
      );

      /* The transaction evidence decides the outcome; the reads below
         only smooth the transition to the QR screen and can never turn a
         *proven* creation into a reported failure. Because a mobile
         wallet can approve, broadcast and then never call back (the
         owner-reported freeze: the event existed on-chain while the UI
         sat on "Creating on-chain…" forever), the realm itself is also
         asked - first evidence wins:

           wallet path    commit evidence / RPC confirmation -> discovery
           watchdog       after RECOVERY_GRACE_MS of wallet silence,
                          read-only passes for an event that is NEW
                          relative to the snapshot and positively matches

         Both recoveries (watchdog + post-error pass) REQUIRE the
         pre-submit snapshot: without it a fresh event cannot be told
         apart from an older identical one (duplicate events are real on
         the realm), so the honest UNKNOWN error wins over a potentially
         wrong QR. Read-only by construction - nothing is ever signed,
         resubmitted or double-created here. */
      return await new Promise<CreateEventResult>((resolve, reject) => {
        let done = false;
        const finish = (settle: () => void) => {
          if (done) return;
          done = true;
          settle();
        };

        /* Wallet path: the transaction committed - find the new event
           (or preserve the confirmed hash as created-unlisted). */
        txPromise.then(
          (sent) =>
            finish(async () => {
              try {
                const eventId = await discoverCreatedEventId(
                  organizer,
                  beforeSet,
                  input,
                );
                resolve(
                  eventId !== undefined
                    ? { kind: "ready", eventId, txHash: sent.hash }
                    : { kind: "created-unlisted", txHash: sent.hash },
                );
              } catch (e) {
                reject(e);
              }
            }),
          (err) =>
            finish(async () => {
              if (!isUnknownTxOutcome(err) || beforeSet === null) {
                reject(err);
                return;
              }
              /* UNKNOWN outcome: the wallet may still have broadcast.
                 One read-only recovery pass before surfacing the error. */
              try {
                const eventId = await discoverCreatedEventId(
                  organizer,
                  beforeSet,
                  input,
                  DISCOVERY_RETRY_BUDGET_MS,
                );
                if (eventId !== undefined) {
                  resolve({ kind: "ready", eventId, txHash: "" });
                } else {
                  reject(err);
                }
              } catch {
                reject(err);
              }
            }),
        );

        /* Chain watchdog: read-only, parallel to the wallet call. */
        if (beforeSet !== null) {
          (async () => {
            await sleep(RECOVERY_GRACE_MS);
            while (!done) {
              let found: number | undefined;
              try {
                found = await discoverCreatedEventId(
                  organizer,
                  beforeSet,
                  input,
                  DISCOVERY_RETRY_BUDGET_MS,
                );
              } catch {
                found = undefined; /* transient read error - retry */
              }
              if (done) return;
              if (found !== undefined) {
                const eventId = found;
                finish(() => resolve({ kind: "ready", eventId, txHash: "" }));
                return;
              }
              await sleep(RECOVERY_PASS_PAUSE_MS);
            }
          })().catch(() => {
            /* background read-only passes must never break the flow */
          });
        }
      });
    },
    onSuccess: invalidate,
  });
}

/**
 * Read-only retry for a "created-unlisted" event: re-runs the same
 * positive-match discovery pass against the realm. It NEVER signs or
 * broadcasts anything - the creation transaction already committed, and
 * repeating it would create a duplicate event. Resolves with the event
 * ID once the chain lists it; throws an honest still-not-listed error
 * otherwise (the caller can retry again).
 */
export function useDiscoverCreatedEvent() {
  const invalidate = useInvalidate();
  return useMutation({
    mutationFn: async ({
      organizer,
      input,
    }: {
      organizer: string;
      input: CreateEventInput;
    }): Promise<number> => {
      const eventId = await discoverCreatedEventId(
        organizer,
        null,
        input,
        DISCOVERY_RETRY_BUDGET_MS,
      );
      if (eventId === undefined) {
        throw new Error(
          "The chain still hasn't listed the event. It is confirmed " +
            "on-chain - try again in a moment or find it on your dashboard.",
        );
      }
      return eventId;
    },
    onSuccess: invalidate,
  });
}

export { looksLikeAddress };
