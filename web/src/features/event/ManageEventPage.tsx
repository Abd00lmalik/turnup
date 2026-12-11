import { useState } from "react";
import { useNavigate, useParams } from "react-router-dom";
import { Card } from "@/components/ui/Card";
import { Button } from "@/components/ui/Button";
import { Modal } from "@/components/ui/Modal";
import { Input } from "@/components/ui/Input";
import { Badge } from "@/components/ui/Badge";
import { useToast } from "@/components/ui/Toast";
import { EmptyState } from "@/components/ui/EmptyState";
import { SkeletonCard } from "@/components/ui/Skeleton";
import { QRDisplay } from "@/components/app/QRDisplay";
import { CountdownTimer } from "@/components/app/CountdownTimer";
import { StatCard } from "@/components/app/StatCard";
import { EventStatusBadge } from "@/components/ui/StatusBadge";
import { useApp } from "@/lib/wallet/WalletProvider";
import { useEvent, useEventQR } from "@/hooks/useEvents";
import {
  useActivateCheckIn,
  useCancelEvent,
  useRotateSecret,
  useSettleEvent,
  describeTxError,
} from "@/hooks/useMutations";
import { useNow } from "@/hooks/useNow";
import { EventStatus } from "@/lib/gno/constants";
import { formatDateTime, formatGnot } from "@/lib/format";

/**
 * Manage event - organizer controls mapped 1:1 to realm entry points:
 * ActivateCheckIn, RotateCheckInSecret, GetEventQR, CancelEvent, Settle.
 */
export function ManageEventPage() {
  const { eventId } = useParams();
  const id = Number(eventId);
  const navigate = useNavigate();
  const { toast } = useToast();
  const { wallet } = useApp();
  const { data: event, isLoading } = useEvent(id);
  const qrQuery = useEventQR(id);
  const nowSec = useNow(1_000) / 1000;

  const [cancelOpen, setCancelOpen] = useState(false);
  const [rotateOpen, setRotateOpen] = useState(false);
  const [newSecret, setNewSecret] = useState("");

  const activate = useActivateCheckIn();
  const rotate = useRotateSecret();
  const cancel = useCancelEvent();
  const settle = useSettleEvent();

  /* Transaction outcomes carry precise copy: a pending or silent wallet
     is NOT a failure (the tx may still land) - the toast tone says so. */
  const notifyError = (err: unknown) => {
    const { tone, title, description } = describeTxError(err);
    toast({ tone, title, description });
  };

  if (isLoading) {
    return (
      <div className="mx-auto max-w-2xl space-y-4">
        <SkeletonCard />
        <SkeletonCard />
      </div>
    );
  }

  if (!event) {
    return (
      <div className="mx-auto max-w-lg pt-10">
        <EmptyState
          title="Event not found"
          action={<Button onClick={() => navigate("/app/explore")}>Back to Explore</Button>}
        />
      </div>
    );
  }

  const isOrganizer = wallet.address === event.organizer;
  if (!isOrganizer) {
    return (
      <div className="mx-auto max-w-lg pt-10">
        <EmptyState
          title="Organizer access only"
          description="This event is managed by another wallet."
          action={
            <Button onClick={() => navigate(`/app/events/${id}`)}>
              View as guest
            </Button>
          }
        />
      </div>
    );
  }

  const open = event.status === EventStatus.Open;
  const live = event.status === EventStatus.CheckInActive;
  const ended = nowSec >= event.endTime;
  const inWindow = nowSec >= event.checkInOpen && !ended;
  const qrPayload = qrQuery.data ?? "";

  return (
    <div className="mx-auto max-w-2xl space-y-5">
      <div className="flex items-start justify-between gap-3">
        <div className="min-w-0">
          <p className="text-[12px] font-semibold uppercase tracking-wider text-accent-strong">
            Organizer view
          </p>
          <h1 className="mt-1 font-display text-2xl font-extrabold tracking-tight text-ink">
            {event.name}
          </h1>
        </div>
        <EventStatusBadge status={event.status} outcome={event.outcome} className="shrink-0" />
      </div>

      {/* ---- stats ---- */}
      <div className="grid grid-cols-2 gap-3 sm:grid-cols-4">
        <StatCard
          label="Reserved"
          valueText={`${event.reservedCount}/${event.capacity}`}
        />
        <StatCard label="Checked in" valueText={String(event.attendeesCount)} />
        <StatCard label="Deposit" valueUgnot={event.depositUgnot} tone="accent" />
        <StatCard label="Bond" valueUgnot={event.bondUgnot} tone="warning" />
      </div>

      {/* ---- check-in control ---- */}
      {(open || live) && (
        <Card className="space-y-4 p-5">
          <div className="flex flex-wrap items-center justify-between gap-3">
            <div>
              <h2 className="font-display text-base font-bold text-ink">
                Check-in QR
              </h2>
              <p className="mt-0.5 text-sm text-ink-muted">
                One shared QR for every reservation holder.
              </p>
            </div>
            {open ? (
              <div className="text-right">
                {inWindow ? (
                  <Button
                    loading={activate.isPending}
                    onClick={() =>
                      activate.mutate(id, {
                        onSuccess: () =>
                          toast({ tone: "success", title: "Check-in is live" }),
                        onError: notifyError,
                      })
                    }
                  >
                    Activate check-in
                  </Button>
                ) : (
                  <div className="text-[13px] text-ink-muted">
                    Opens {formatDateTime(event.checkInOpen)}
                    <CountdownTimer target={event.checkInOpen} label="· in" className="block" />
                  </div>
                )}
              </div>
            ) : (
              <Badge tone="accent" dot>
                Live
              </Badge>
            )}
          </div>

          {qrPayload && (
            <div className="flex flex-col items-center gap-2 rounded-xl bg-cream p-5">
              <QRDisplay
                payload={qrPayload}
                eventId={id}
                size={200}
                caption={
                  live
                    ? "Display this at the door or in the meeting room. Guests scan it with TurnUp."
                    : "Save or share this QR now. It becomes scannable for guests once check-in is active during the event window."
                }
              />
              {live && (
                <Button
                  variant="secondary"
                  size="sm"
                  onClick={() => setRotateOpen(true)}
                >
                  Rotate secret (revoke this QR)
                </Button>
              )}
            </div>
          )}
          {open && !inWindow && !qrPayload && (
            <p className="text-[13px] leading-relaxed text-ink-muted">
              The check-in QR is issued with the event; it can be viewed
              once the realm returns it for this event.
            </p>
          )}
        </Card>
      )}

      {/* ---- terminal actions ---- */}
      <Card className="space-y-4 p-5">
        <h2 className="font-display text-base font-bold text-ink">Event actions</h2>

        {ended && (open || live) && (
          <div className="rounded-lg bg-warning-soft p-4">
            <p className="text-sm font-semibold text-warning-strong">
              This event has ended but is not settled yet.
            </p>
            <p className="mt-1 text-[13px] leading-relaxed text-warning-strong/90">
              Settlement pays out refunds, forfeits and the bond. Anyone can
              trigger it; you do not have to wait for a guest.
            </p>
            <Button
              className="mt-3"
              loading={settle.isPending}
              onClick={() =>
                settle.mutate(id, {
                  onSuccess: () =>
                    toast({ tone: "success", title: "Event settled", description: "All payouts are done." }),
                  onError: notifyError,
                })
              }
            >
              Settle now
            </Button>
          </div>
        )}

        {(open || live) && !ended && (
          <div className="rounded-lg border border-border-strong p-4">
            <p className="text-sm font-semibold text-ink">Need to cancel?</p>
            <p className="mt-1 text-[13px] leading-relaxed text-ink-muted">
              Cancelling refunds every outstanding deposit in the same
              transaction and splits your bond among active holders. It cannot
              be undone.
            </p>
            <Button
              className="mt-3"
              variant="destructive"
              onClick={() => setCancelOpen(true)}
            >
              Cancel event
            </Button>
          </div>
        )}

        {event.status === EventStatus.Cancelled && (
          <p className="text-sm text-ink-muted">
            This event was cancelled: every outstanding deposit was refunded.
          </p>
        )}
        {event.status === EventStatus.Settled && (
          <p className="text-sm text-ink-muted">
            This event is settled; all payouts are final.
          </p>
        )}
      </Card>

      {/* ---- rotate secret modal ---- */}
      <Modal
        open={rotateOpen}
        onClose={() => setRotateOpen(false)}
        title="Rotate check-in secret"
        description="The current QR stops working immediately. A new one is generated."
        footer={
          <>
            <Button variant="secondary" onClick={() => setRotateOpen(false)}>
              Keep current QR
            </Button>
            <Button
              loading={rotate.isPending}
              disabled={newSecret.trim().length < 8}
              onClick={() =>
                rotate.mutate(
                  { eventId: id, newSecret: newSecret.trim() },
                  {
                    onSuccess: () => {
                      setRotateOpen(false);
                      setNewSecret("");
                      toast({ tone: "success", title: "Secret rotated", description: "Old QR is revoked." });
                    },
                    onError: (e) => {
                      setRotateOpen(false);
                      notifyError(e);
                    },
                  },
                )
              }
            >
              Rotate secret
            </Button>
          </>
        }
      >
        <Input
          label="New secret"
          placeholder="at least 8 characters"
          value={newSecret}
          onChange={(e) => setNewSecret(e.target.value)}
          error={
            newSecret.length > 0 && newSecret.trim().length < 8
              ? "The secret must be at least 8 characters"
              : undefined
          }
          hint="Use when a QR photo circulates too widely."
        />
      </Modal>

      {/* ---- cancel confirm modal ---- */}
      <Modal
        open={cancelOpen}
        onClose={() => setCancelOpen(false)}
        title="Cancel this event?"
        description="Every outstanding deposit is refunded in the same transaction."
        persistent
        footer={
          <>
            <Button variant="secondary" onClick={() => setCancelOpen(false)}>
              Keep event
            </Button>
            <Button
              variant="destructive"
              loading={cancel.isPending}
              onClick={() =>
                cancel.mutate(id, {
                  onSuccess: () => {
                    setCancelOpen(false);
                    toast({ tone: "info", title: "Event cancelled", description: "Deposits refunded on-chain." });
                  },
                  onError: (e) => {
                    setCancelOpen(false);
                    notifyError(e);
                  },
                })
              }
            >
              Cancel event
            </Button>
          </>
        }
      >
        <ul className="space-y-2.5 text-sm leading-relaxed text-ink-muted">
          <li>
            <span className="num font-semibold text-ink">
              {event.reservedCount - event.attendeesCount}
            </span>{" "}
            active reservation{event.reservedCount - event.attendeesCount === 1 ? "" : "s"}{" "}
            will be refunded immediately.
          </li>
          <li>
            Your{" "}
            <span className="num font-semibold text-ink">
              {formatGnot(event.bondUgnot)} GNOT
            </span>{" "}
            bond is split equally among them.
          </li>
          <li>Checked-in guests already have their refunds; nothing changes for them.</li>
        </ul>
      </Modal>
    </div>
  );
}
