import { useMemo } from "react";
import { useNavigate } from "react-router-dom";
import { Tabs } from "@/components/ui/Tabs";
import { Card } from "@/components/ui/Card";
import { Button } from "@/components/ui/Button";
import { EmptyState } from "@/components/ui/EmptyState";
import { SkeletonCard } from "@/components/ui/Skeleton";
import { StatCard } from "@/components/app/StatCard";
import { ReservationCard } from "@/components/app/ReservationCard";
import { StaleDataNotice } from "@/components/app/QueryStates";
import { Badge } from "@/components/ui/Badge";
import { useApp } from "@/lib/wallet/WalletProvider";
import { useEvents, useMySpots } from "@/hooks/useEvents";
import { byStatusPriority } from "@/lib/events/prioritize";
import { useNow } from "@/hooks/useNow";
import {
  EventStatus,
  Policy,
  ReservationState,
} from "@/lib/gno/constants";
import { formatDateTime, formatGnot, shortAddress } from "@/lib/format";

/**
 * Dashboard - both roles of one wallet.
 * Guest view: deposit states exactly as the contract records them.
 * Organizer view: events this wallet created, with capacity/attendance.
 */
export function DashboardPage() {
  const navigate = useNavigate();
  const { wallet } = useApp();
  const eventsQuery = useEvents();
  const { data: events, isLoading: eventsLoading } = eventsQuery;
  const { pairs, isLoading: spotsLoading, error: spotsError } = useMySpots();
  const nowSec = useNow(60_000) / 1000;
  /* A failed background refresh keeps both panels rendering; only a first
     load with nothing loaded shows the retry error. */
  const anyError = eventsQuery.isError || spotsError;
  const nothingLoaded = !events && !pairs;

  /* ---- guest aggregates (display-only sums of contract-reported states) ---- */
  const guest = useMemo(() => {
    const active = pairs?.filter((p) => p.reservation.state === ReservationState.Active) ?? [];
    const locked = active.reduce((s, p) => s + p.reservation.depositUgnot, 0);
    /* Ended but not settled = awaiting settlement. */
    const pendingSettlement = active
      .filter(
        (p) =>
          p.event.status !== EventStatus.Open &&
          p.event.status !== EventStatus.CheckInActive &&
          p.event.endTime < nowSec,
      )
      .reduce((s, p) => s + p.reservation.depositUgnot, 0);
    const refunded = pairs
      ?.filter((p) =>
        p.reservation.state === ReservationState.Refunded ||
        p.reservation.state === ReservationState.CheckedIn,
      )
      .reduce((s, p) => s + p.reservation.depositUgnot, 0) ?? 0;
    const forfeited = pairs
      ?.filter((p) => p.reservation.state === ReservationState.Forfeited)
      .reduce((s, p) => s + p.reservation.depositUgnot, 0) ?? 0;
    return { locked, pendingSettlement, refunded, forfeited };
  }, [pairs, nowSec]);

  /* ---- organizer events ---- */
  /* Same priority rule as discovery (see lib/events/prioritize): open
     events first, then check-in-live, then ended - most recent first
     within each status. */
  const myEvents = useMemo(
    () =>
      byStatusPriority(
        (events ?? []).filter((e) => e.organizer === wallet.address),
        nowSec,
      ),
    [events, wallet.address, nowSec],
  );
  const organizerStats = useMemo(() => {
    const outstanding = myEvents.reduce(
      (s, e) =>
        s +
        e.depositUgnot *
          Math.max(0, e.reservedCount - e.attendeesCount) *
          /* visible-only approximation: settled events have no outstanding */ (e.status === EventStatus.Open || e.status === EventStatus.CheckInActive ? 1 : 0),
      0,
    );
    const bonds = myEvents
      .filter((e) => e.status === EventStatus.Open || e.status === EventStatus.CheckInActive)
      .reduce((s, e) => s + e.bondUgnot, 0);
    return { outstanding, bonds };
  }, [myEvents]);

  if (!wallet.address) {
    return (
      <div className="mx-auto max-w-lg pt-10">
        <EmptyState
          title="Wallet not connected"
          description="Connect a wallet to see your guest and organizer dashboards."
          action={
            <Button onClick={() => navigate("/app/profile")}>
              Go to profile
            </Button>
          }
        />
      </div>
    );
  }

  const guestPanel = (
    <div className="space-y-6">
      <div className="grid grid-cols-2 gap-3 lg:grid-cols-4">
        <StatCard label="Locked in spots" valueUgnot={guest.locked} tone="accent" />
        <StatCard
          label="Awaiting settlement"
          valueUgnot={guest.pendingSettlement}
          tone="warning"
          sub="Event ended · settle to release"
        />
        <StatCard label="Refunded" valueUgnot={guest.refunded} tone="success" />
        <StatCard label="Forfeited" valueUgnot={guest.forfeited} tone="error" />
      </div>
      <section aria-labelledby="dash-guest-list">
        <h2 id="dash-guest-list" className="font-display text-base font-bold text-ink">
          Recent spots
        </h2>
        <div className="mt-3 space-y-3">
          {spotsLoading ? (
            <SkeletonCard />
          ) : pairs && pairs.length > 0 ? (
            byStatusPriority(
              pairs.map((p) => p.event),
              nowSec,
            )
              .map((event) => pairs.find((p) => p.event.id === event.id)!)
              .slice(0, 4)
              .map((p) => (
                <ReservationCard
                  key={`${p.event.id}-${p.reservation.state}`}
                  reservation={p.reservation}
                  event={p.event}
                />
              ))
          ) : (
            <p className="text-sm text-ink-muted">No reservations yet.</p>
          )}
        </div>
      </section>
    </div>
  );

  const organizerPanel = (
    <div className="space-y-6">
      <div className="grid grid-cols-2 gap-3 lg:grid-cols-4">
        <StatCard
          label="Events created"
          valueText={String(myEvents.length)}
          sub={myEvents.length === 1 ? "one event" : "total"}
        />
        <StatCard
          label="Outstanding deposits"
          valueUgnot={organizerStats.outstanding}
          sub="Held by the realm, not by you"
        />
        <StatCard label="Active bonds" valueUgnot={organizerStats.bonds} tone="warning" />
        <StatCard
          label="Check-ins"
          valueText={String(myEvents.reduce((s, e) => s + e.attendeesCount, 0))}
          sub="across all your events"
        />
      </div>

      <section aria-labelledby="dash-org-list">
        <div className="flex items-center justify-between gap-3">
          <h2 id="dash-org-list" className="font-display text-base font-bold text-ink">
            Your events
          </h2>
          <Button size="sm" onClick={() => navigate("/app/create")}>
            New event
          </Button>
        </div>
        {eventsLoading ? (
          <div className="mt-3">
            <SkeletonCard />
          </div>
        ) : myEvents.length > 0 ? (
          <div className="mt-3 space-y-3">
            {myEvents.map((e) => (
              <Card key={e.id} className="p-4">
                <div className="flex flex-wrap items-start justify-between gap-3">
                  <div className="min-w-0">
                    <p className="truncate font-display text-[15px] font-bold text-ink">
                      {e.name}
                    </p>
                    <p className="num mt-0.5 text-[13px] text-ink-muted">
                      {formatDateTime(e.eventTime)} ·{" "}
                      {e.location || e.onlineDetails}
                    </p>
                  </div>
                  <div className="flex items-center gap-2">
                    {e.policy === Policy.Beneficiary && (
                      <Badge tone="neutral">
                        beneficiary {shortAddress(e.beneficiary)}
                      </Badge>
                    )}
                    <Button
                      size="sm"
                      variant="secondary"
                      onClick={() => navigate(`/app/events/${e.id}/manage`)}
                    >
                      Manage
                    </Button>
                  </div>
                </div>
                <div className="mt-3 grid grid-cols-3 gap-3 text-center">
                  <div className="rounded-lg bg-cream px-2 py-2">
                    <p className="num text-sm font-bold text-ink">
                      {e.reservedCount}/{e.capacity}
                    </p>
                    <p className="text-[11px] text-ink-muted">reserved</p>
                  </div>
                  <div className="rounded-lg bg-cream px-2 py-2">
                    <p className="num text-sm font-bold text-ink">
                      {e.attendeesCount}
                    </p>
                    <p className="text-[11px] text-ink-muted">checked in</p>
                  </div>
                  <div className="rounded-lg bg-cream px-2 py-2">
                    <p className="num text-sm font-bold text-ink">
                      {formatGnot(e.depositUgnot)}
                    </p>
                    <p className="text-[11px] text-ink-muted">deposit</p>
                  </div>
                </div>
              </Card>
            ))}
          </div>
        ) : (
          <div className="mt-3">
            <EmptyState
              title="No events yet"
              description="Create your first event in under two minutes."
              action={
                <Button onClick={() => navigate("/app/create")}>
                  Create an event
                </Button>
              }
            />
          </div>
        )}
      </section>
    </div>
  );

  return (
    <div className="space-y-6">
      <div>
        <h1 className="font-display text-2xl font-extrabold tracking-tight text-ink sm:text-3xl">
          Dashboard
        </h1>
        <p className="mt-1 text-sm text-ink-muted">
          One wallet, both sides: what you reserved and what you run.
        </p>
      </div>
      {anyError && !nothingLoaded && (
        <StaleDataNotice
          onRetry={() => {
            void eventsQuery.refetch();
          }}
        />
      )}
      {anyError && nothingLoaded ? (
        <div className="rounded-2xl border border-error/30 bg-surface p-6" role="alert">
          <p className="font-display text-sm font-bold text-error">
            The chain could not be read
          </p>
          <p className="mt-1 max-w-md text-[13px] leading-relaxed text-ink-muted">
            Your wallet and the chain are fine - this is a connection problem.
            Retry in a moment.
          </p>
          <Button
            className="mt-3"
            size="sm"
            variant="secondary"
            onClick={() => void eventsQuery.refetch()}
          >
            Retry
          </Button>
        </div>
      ) : (
        <Tabs
          items={[
            { id: "guest", label: "Guest view", content: guestPanel },
            { id: "organizer", label: "Organizer view", content: organizerPanel },
          ]}
        />
      )}
    </div>
  );
}
