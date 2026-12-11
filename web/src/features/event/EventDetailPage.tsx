import { useMemo, useState } from "react";
import { useNavigate, useParams } from "react-router-dom";
import { Card } from "@/components/ui/Card";
import { Button } from "@/components/ui/Button";
import { Modal } from "@/components/ui/Modal";
import { Input } from "@/components/ui/Input";
import { Badge } from "@/components/ui/Badge";
import { useToast } from "@/components/ui/Toast";
import { EmptyState } from "@/components/ui/EmptyState";
import { SkeletonCard } from "@/components/ui/Skeleton";
import { StaleDataNotice } from "@/components/app/QueryStates";
import { EventStatusBadge, ReservationStatusBadge } from "@/components/ui/StatusBadge";
import { CountdownTimer } from "@/components/app/CountdownTimer";
import { useApp } from "@/lib/wallet/WalletProvider";
import { useConnectWallet } from "@/components/app/ConnectWallet";
import { useEvent, useMySpots } from "@/hooks/useEvents";
import {
  useAcceptTransfer,
  useOfferTransfer,
  useReserve,
  useRevokeTransferOffer,
  describeTxError,
  looksLikeAddress,
} from "@/hooks/useMutations";
import { useIncomingOffer } from "@/hooks/useEvents";
import { useNow } from "@/hooks/useNow";
import { settlementText } from "@/lib/events/categorize";
import {
  EventStatus,
  Policy,
  ReservationState,
} from "@/lib/gno/constants";
import {
  formatDateTime,
  formatGnot,
  shortAddress,
} from "@/lib/format";

const policyText: Record<number, string> = {
  [Policy.Attendees]: "Split equally among everyone who checked in",
  [Policy.Organizer]: "Sent to the organizer",
  [Policy.Beneficiary]: "Sent to a designated beneficiary",
};

/** Event detail - guest-first view; the organizer gets a manage shortcut. */
export function EventDetailPage() {
  const { eventId } = useParams();
  const id = Number(eventId);
  const navigate = useNavigate();
  const { toast } = useToast();
  const { wallet } = useApp();
  const { openConnect, connectDialog } = useConnectWallet();
  const eventQuery = useEvent(id);
  const { data: event, isLoading, isError, error, refetch } = eventQuery;
  const { pairs } = useMySpots();
  const nowSec = useNow(1_000) / 1000;

  const [reserveOpen, setReserveOpen] = useState(false);
  const [transferOpen, setTransferOpen] = useState(false);
  const [transferTo, setTransferTo] = useState("");

  const reserve = useReserve();
  const acceptTransfer = useAcceptTransfer();
  const offerTransfer = useOfferTransfer();
  const revokeOffer = useRevokeTransferOffer();

  const myReservation = useMemo(
    () => pairs?.find((p) => p.event.id === id)?.reservation,
    [pairs, id],
  );

  /* Another holder may have offered their spot to this wallet. */
  const incomingOffer = useIncomingOffer(id);

  /* Transaction outcomes carry precise copy: a pending or silent wallet
     is NOT a failure (the tx may still land) - the toast tone says so. */
  const notifyError = (err: unknown) => {
    const { tone, title, description } = describeTxError(err);
    toast({ tone, title, description });
  };

  const idIsInvalid = !Number.isInteger(id) || id <= 0;

  if (idIsInvalid) {
    return (
      <div className="mx-auto max-w-lg pt-10">
        <EmptyState
          title="Invalid event address"
          description="The event address does not contain a valid event ID."
          action={<Button onClick={() => navigate("/app/explore")}>Back to Explore</Button>}
        />
      </div>
    );
  }

  if (isLoading) {
    return (
      <div className="mx-auto max-w-2xl space-y-4">
        <SkeletonCard />
        <SkeletonCard />
      </div>
    );
  }

  if (isError && !event) {
    /* No data at all: a failed read is retryable - never an endless
       skeleton. */
    return (
      <div className="mx-auto max-w-lg pt-10">
        <EmptyState
          title="This event could not be loaded"
          description={
            error instanceof Error
              ? error.message
              : "The Onyx network did not answer. Retry in a moment."
          }
          action={
            <div className="flex gap-2">
              <Button onClick={() => void refetch()}>Retry</Button>
              <Button variant="secondary" onClick={() => navigate("/app/explore")}>
                Back to Explore
              </Button>
            </div>
          }
        />
      </div>
    );
  }

  if (!event) {
    return (
      <div className="mx-auto max-w-lg pt-10">
        <EmptyState
          title="Event not found"
          description="This event ID does not exist on the current data source."
          action={<Button onClick={() => navigate("/app/explore")}>Back to Explore</Button>}
        />
      </div>
    );
  }

  const isOrganizer = wallet.address === event.organizer;
  const spotsLeft = Math.max(0, event.capacity - event.reservedCount);
  const isFull = spotsLeft === 0;
  const cutoffPassed = nowSec > event.reservationCutoff;
  const canReserve =
    event.status === EventStatus.Open && !isFull && !cutoffPassed && !myReservation;
  const checkInLive = event.status === EventStatus.CheckInActive;

  return (
    <div className="mx-auto max-w-2xl space-y-5">
      {/* A failed background refresh keeps the loaded event on screen. */}
      {isError && event && <StaleDataNotice onRetry={() => void refetch()} />}

      {/* ---- header ---- */}
      <div className="flex items-start justify-between gap-3">
        <div className="min-w-0">
          <h1 className="font-display text-2xl font-extrabold tracking-tight text-ink sm:text-3xl">
            {event.name}
          </h1>
          <p className="mt-1 text-sm text-ink-muted">
            Organized by{" "}
            <span className="num font-semibold text-ink">
              {shortAddress(event.organizer)}
            </span>
            {isOrganizer && (
              <span className="ml-2">
                <Badge tone="accent">you</Badge>
              </span>
            )}
          </p>
        </div>
        <EventStatusBadge status={event.status} outcome={event.outcome} className="shrink-0" />
      </div>

      {/* ---- description ---- */}
      {event.description && (
        <Card className="p-5">
          <p className="text-[15px] leading-relaxed text-ink">{event.description}</p>
        </Card>
      )}

      {/* ---- ended outcome (only ever what the contract reports) ---- */}
      {(event.status === EventStatus.Settled ||
        event.status === EventStatus.Cancelled ||
        nowSec >= event.endTime) && (
        <Card className="p-5">
          <h2 className="font-display text-base font-bold text-ink">
            Outcome
          </h2>
          <p className="mt-2 text-[15px] leading-relaxed text-ink-muted">
            {settlementText(event, nowSec)}
          </p>
        </Card>
      )}

      {/* ---- facts ---- */}
      <Card className="p-5">
        <h2 className="font-display text-base font-bold text-ink">Details</h2>
        <dl className="mt-3 space-y-3 text-[15px]">
          <div className="flex items-start gap-3">
            <dt className="w-36 shrink-0 text-ink-muted">When</dt>
            <dd className="num font-medium text-ink">{formatDateTime(event.eventTime)}</dd>
          </div>
          <div className="flex items-start gap-3">
            <dt className="w-36 shrink-0 text-ink-muted">Where</dt>
            <dd className="font-medium text-ink">
              {event.location || "Online"}
              {event.onlineDetails && (
                <span className="block text-[13px] font-normal text-ink-muted">
                  {event.onlineDetails}
                </span>
              )}
            </dd>
          </div>
          <div className="flex items-start gap-3">
            <dt className="w-36 shrink-0 text-ink-muted">Reservation closes</dt>
            <dd className="font-medium text-ink">
              <span className="num">{formatDateTime(event.reservationCutoff)}</span>
              {!cutoffPassed && event.status === EventStatus.Open && (
                <CountdownTimer target={event.reservationCutoff} label="· in" className="ml-1" />
              )}
            </dd>
          </div>
          <div className="flex items-start gap-3">
            <dt className="w-36 shrink-0 text-ink-muted">Check-in window</dt>
            <dd className="num font-medium text-ink">
              {formatDateTime(event.checkInOpen)} → {formatDateTime(event.endTime)}
            </dd>
          </div>
          <div className="flex items-start gap-3">
            <dt className="w-36 shrink-0 text-ink-muted">No-show deposits</dt>
            <dd className="font-medium text-ink">{policyText[event.policy]}</dd>
          </div>
          {event.bondUgnot > 0 && (
            <div className="flex items-start gap-3">
              <dt className="w-36 shrink-0 text-ink-muted">Organizer bond</dt>
              <dd className="num font-medium text-ink">
                {formatGnot(event.bondUgnot)} GNOT
              </dd>
            </div>
          )}
        </dl>
      </Card>

      {/* ---- venue map preview (physical locations only) ---- */}
      {event.location && (
        <Card className="overflow-hidden p-0">
          <iframe
            title={`Map preview: ${event.location}`}
            src={`https://maps.google.com/maps?q=${encodeURIComponent(event.location)}&output=embed`}
            className="h-56 w-full border-0"
            loading="lazy"
            referrerPolicy="no-referrer-when-downgrade"
          />
          <div className="flex flex-wrap items-center justify-between gap-2 px-5 py-3.5">
            <p className="text-[13px] text-ink-muted">
              {event.location}
            </p>
            <a
              href={`https://www.google.com/maps/search/?api=1&query=${encodeURIComponent(event.location)}`}
              target="_blank"
              rel="noreferrer"
              className="font-display text-[13px] font-bold text-accent-deep underline decoration-accent/40 underline-offset-2 hover:text-accent-strong"
            >
              Get directions →
            </a>
          </div>
        </Card>
      )}

      {/* ---- capacity ---- */}
      <Card className="p-5">
        <div className="flex items-end justify-between gap-3">
          <div>
            <h2 className="font-display text-base font-bold text-ink">Capacity</h2>
            <p className="num mt-1 text-sm text-ink-muted">
              {event.reservedCount} of {event.capacity} spots reserved
              {event.attendeesCount > 0 && ` · ${event.attendeesCount} checked in`}
            </p>
          </div>
          <p className="num font-display text-xl font-extrabold text-accent-deep">
            {formatGnot(event.depositUgnot)}
            <span className="ml-1 text-[12px] font-bold text-ink-muted">GNOT</span>
          </p>
        </div>
        <div
          className="mt-3 h-2 w-full overflow-hidden rounded-full bg-cream"
          role="img"
          aria-label={`${event.reservedCount} of ${event.capacity} spots reserved`}
        >
          <div
            className="h-full rounded-full bg-accent transition-[width] duration-500"
            style={{
              width: `${Math.min(100, Math.round((event.reservedCount / event.capacity) * 100))}%`,
            }}
          />
        </div>
        {event.locked && (
          <p className="mt-3 text-[12px] text-ink-muted">
            Financial parameters are locked since the first reservation; they can
            never change.
          </p>
        )}
      </Card>

      {/* ---- incoming transfer offer ---- */}
      {incomingOffer.data && !myReservation && (
        <Card className="flex flex-wrap items-center justify-between gap-3 border-accent-strong/40 p-5">
          <p className="text-[15px] leading-relaxed text-ink">
            <span className="num font-semibold">
              {shortAddress(incomingOffer.data)}
            </span>{" "}
            offered their spot to you, free to accept.
          </p>
          <Button
            loading={acceptTransfer.isPending}
            onClick={() =>
              acceptTransfer.mutate(id, {
                onSuccess: () =>
                  toast({
                    tone: "success",
                    title: "Spot transferred to you",
                    description: "The reservation is now yours.",
                  }),
                onError: notifyError,
              })
            }
          >
            Accept spot
          </Button>
        </Card>
      )}

      {/* ---- guest panel ---- */}
      <Card className="p-5">
        {myReservation ? (
          <div className="space-y-4">
            <div className="flex flex-wrap items-center justify-between gap-3">
              <h2 className="font-display text-base font-bold text-ink">Your spot</h2>
              <ReservationStatusBadge state={myReservation.state} />
            </div>
            {myReservation.state === ReservationState.Active && (
              <>
                {checkInLive && (
                  <div className="flex items-center gap-2 rounded-lg bg-success-soft px-3 py-2.5">
                    <span
                      className="h-2 w-2 rounded-full bg-success animate-[pulse-dot_1.6s_ease-in-out_infinite]"
                      aria-hidden="true"
                    />
                    <p className="text-[13px] font-semibold text-success-strong">
                      Check-in is live: scan the event QR at the venue to get your{" "}
                      {formatGnot(myReservation.depositUgnot)} GNOT back.
                    </p>
                  </div>
                )}
                <div className="flex flex-wrap gap-2">
                  <Button onClick={() => navigate("/app/scan")}>
                    Scan to check in
                  </Button>
                  <Button variant="secondary" onClick={() => setTransferOpen(true)}>
                    {myReservation.offeredTo ? "Manage transfer offer" : "Transfer spot"}
                  </Button>
                </div>
                {myReservation.offeredTo && (
                  <p className="rounded-lg bg-accent-soft px-3 py-2 text-[13px] text-accent-deep">
                    Offer pending to{" "}
                    <span className="num font-semibold">
                      {shortAddress(myReservation.offeredTo)}
                    </span>
                    .{" "}
                    <button
                      type="button"
                      className="font-bold underline underline-offset-2"
                      onClick={() =>
                        revokeOffer.mutate(id, {
                          onSuccess: () =>
                            toast({ tone: "info", title: "Transfer offer revoked" }),
                          onError: notifyError,
                        })
                      }
                    >
                      Revoke offer
                    </button>
                  </p>
                )}
              </>
            )}
            {myReservation.state === ReservationState.CheckedIn && (
              <p className="text-sm text-ink-muted">
                You checked in. The deposit was refunded in the same transaction.
                Nothing left to do.
              </p>
            )}
            {myReservation.state === ReservationState.Refunded && (
              <p className="text-sm text-ink-muted">
                Deposit refunded. This spot is history.
              </p>
            )}
            {myReservation.state === ReservationState.Forfeited && (
              <p className="text-sm text-ink-muted">
                No-show: the deposit was distributed per the event policy.
              </p>
            )}
          </div>
        ) : canReserve ? (
          <div className="flex flex-col items-start gap-4 sm:flex-row sm:items-center sm:justify-between">
            <div>
              <h2 className="font-display text-base font-bold text-ink">
                Reserve this spot
              </h2>
              <p className="mt-1 max-w-sm text-sm leading-relaxed text-ink-muted">
                {formatGnot(event.depositUgnot)} GNOT will be locked until you
                check in, then it returns automatically.
              </p>
            </div>
            {wallet.address ? (
              <Button size="lg" onClick={() => setReserveOpen(true)}>
                Reserve spot
              </Button>
            ) : (
              <Button size="lg" onClick={openConnect}>
                Connect wallet
              </Button>
            )}
          </div>
        ) : (
          <div className="space-y-2">
            <h2 className="font-display text-base font-bold text-ink">
              {isFull
                ? "This event is full"
                : cutoffPassed
                  ? "Reservations are closed"
                  : event.status === EventStatus.CheckInActive
                    ? "Check-in is live"
                    : "Reservations unavailable"}
            </h2>
            <p className="text-sm text-ink-muted">
              {isFull
                ? "All spots are taken. Transfers may still move spots before the cutoff."
                : "The reservation deadline has passed."}
            </p>
          </div>
        )}
      </Card>

      {/* ---- organizer shortcut ---- */}
      {isOrganizer &&
        (event.status === EventStatus.Open || event.status === EventStatus.CheckInActive) && (
          <Card className="flex flex-wrap items-center justify-between gap-3 p-5">
            <p className="font-display text-[15px] font-bold text-ink">
              You run this event
            </p>
            <Button
              variant="secondary"
              onClick={() => navigate(`/app/events/${id}/manage`)}
            >
              Manage event
            </Button>
          </Card>
        )}

      {/* ---- reserve confirmation ---- */}
      <Modal
        open={reserveOpen}
        onClose={() => setReserveOpen(false)}
        title="Reserve this spot?"
        description="You will confirm one transaction in your wallet."
        footer={
          <>
            <Button variant="secondary" onClick={() => setReserveOpen(false)}>
              Cancel
            </Button>
            <Button
              loading={reserve.isPending}
              onClick={() =>
                reserve.mutate(
                  { eventId: id, depositUgnot: event.depositUgnot },
                  {
                  onSuccess: () => {
                    setReserveOpen(false);
                    toast({
                      tone: "success",
                      title: "Spot reserved",
                      description: "Confirmed on-chain. The deposit is refunded when you check in.",
                    });
                  },
                  onError: (e) => {
                    setReserveOpen(false);
                    notifyError(e);
                  },
                },
                )
              }
            >
              {reserve.isPending
                ? "Confirming on-chain…"
                : `Lock ${formatGnot(event.depositUgnot)} GNOT`}
            </Button>
          </>
        }
      >
        <ul className="space-y-2.5 text-sm leading-relaxed text-ink-muted">
          <li>
            <span className="num font-semibold text-ink">
              {formatGnot(event.depositUgnot)} GNOT
            </span>{" "}
            is sent to the TurnUp realm and locked there, never to the organizer.
          </li>
          <li>Check in with the event QR and it returns in the same transaction.</li>
          <li>Miss the event and it is forfeited per the policy shown above.</li>
        </ul>
      </Modal>

      {/* ---- transfer offer ---- */}
      <Modal
        open={transferOpen}
        onClose={() => setTransferOpen(false)}
        title="Transfer your spot"
        description="Give the reservation to another wallet. No payment involved."
        footer={
          <>
            <Button variant="secondary" onClick={() => setTransferOpen(false)}>
              Cancel
            </Button>
            <Button
              loading={offerTransfer.isPending}
              onClick={() =>
                offerTransfer.mutate(
                  { eventId: id, toWallet: transferTo.trim() },
                  {
                    onSuccess: () => {
                      setTransferOpen(false);
                      setTransferTo("");
                      toast({
                        tone: "success",
                        title: "Offer created",
                        description: "The receiver must accept before the cutoff.",
                      });
                    },
                    onError: (e) => {
                      setTransferOpen(false);
                      notifyError(e);
                    },
                  },
                )
              }
            >
              Create offer
            </Button>
          </>
        }
      >
        <Input
          label="Receiver address"
          placeholder="g1…"
          value={transferTo}
          onChange={(e) => setTransferTo(e.target.value)}
          hint="A pending offer can be revoked anytime before it is accepted."
          error={
            transferTo.trim() && !looksLikeAddress(transferTo.trim())
              ? "Enter a valid g1… address (40 characters)"
              : undefined
          }
        />
      </Modal>

      {connectDialog}
    </div>
  );
}
