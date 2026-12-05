import { Link, useNavigate } from "react-router-dom";
import { Card } from "@/components/ui/Card";
import { Button } from "@/components/ui/Button";
import { ReservationStatusBadge } from "@/components/ui/StatusBadge";
import { CountdownTimer } from "@/components/app/CountdownTimer";
import { formatDateTime, formatGnot, shortAddress } from "@/lib/format";
import { EventStatus, ReservationState } from "@/lib/gno/constants";
import type { EventInfo, MyReservationInfo } from "@/lib/types";
import { cn } from "@/lib/cn";

/**
 * ReservationCard — how "one of my spots" looks anywhere it is listed.
 * All financial states come from the reservation record itself.
 */
export function ReservationCard({
  reservation,
  event,
  className,
}: {
  reservation: MyReservationInfo;
  event: EventInfo;
  className?: string;
}) {
  const navigate = useNavigate();
  const active = reservation.state === ReservationState.Active;
  const offered = Boolean(reservation.offeredTo);

  return (
    <Card className={cn("p-4 sm:p-5", className)}>
      <div className="flex items-start justify-between gap-3">
        <Link
          to={`/app/events/${event.id}`}
          className="min-w-0 focus:outline-none"
        >
          <h3 className="truncate font-display text-[17px] font-bold text-ink hover:text-accent-deep">
            {event.name}
          </h3>
          <p className="num mt-0.5 text-[13px] text-ink-muted">
            {formatDateTime(event.eventTime)}
          </p>
        </Link>
        <ReservationStatusBadge state={reservation.state} className="shrink-0" />
      </div>

      <div className="mt-4 flex flex-wrap items-center justify-between gap-3">
        <p className="num text-[15px] font-semibold text-ink">
          {formatGnot(reservation.depositUgnot)}
          <span className="ml-1 text-[12px] font-bold text-ink-muted">GNOT</span>
        </p>

        {active && (
          <div className="flex items-center gap-3">
            {event.status === EventStatus.Open && (
              <CountdownTimer
                target={event.reservationCutoff}
                label="transferable"
              />
            )}
            <Button
              size="sm"
              variant="secondary"
              onClick={() => navigate(`/app/events/${event.id}`)}
            >
              {offered ? "Manage offer" : "View spot"}
            </Button>
          </div>
        )}
      </div>

      {offered && (
        <p className="mt-3 rounded-lg bg-accent-soft px-3 py-2 text-[13px] text-accent-deep">
          Offer pending to{" "}
          <span className="num font-semibold">
            {shortAddress(reservation.offeredTo!)}
          </span>{" "}
          — they must accept before the cutoff.
        </p>
      )}

      {reservation.state === ReservationState.CheckedIn && (
        <p className="mt-3 text-[13px] text-ink-muted">
          Checked in{" "}
          {reservation.checkedInAt
            ? formatDateTime(reservation.checkedInAt)
            : ""}{" "}
          — deposit refunded in the same transaction.
        </p>
      )}
      {reservation.state === ReservationState.Refunded && (
        <p className="mt-3 text-[13px] text-ink-muted">
          Deposit returned to your wallet.
        </p>
      )}
      {reservation.state === ReservationState.Forfeited && (
        <p className="mt-3 text-[13px] text-ink-muted">
          No-show — deposit forfeited and distributed per the event policy.
        </p>
      )}
    </Card>
  );
}
