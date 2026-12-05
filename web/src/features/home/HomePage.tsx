import { useNavigate } from "react-router-dom";
import { Link } from "react-router-dom";
import { Card } from "@/components/ui/Card";
import { Button } from "@/components/ui/Button";
import { EmptyState } from "@/components/ui/EmptyState";
import { SkeletonCard } from "@/components/ui/Skeleton";
import { EventCard } from "@/components/app/EventCard";
import { ReservationCard } from "@/components/app/ReservationCard";
import { useApp } from "@/lib/wallet/WalletProvider";
import { useEvents, useMySpots } from "@/hooks/useEvents";
import { EventStatus, ReservationState } from "@/lib/gno/constants";
import { formatGnot } from "@/lib/format";

function greeting(): string {
  const h = new Date().getHours();
  if (h < 5) return "Late night, planner";
  if (h < 12) return "Good morning";
  if (h < 18) return "Good afternoon";
  return "Good evening";
}

/** Home — personal starting point: next spot, deposits at a glance, what's on. */
export function HomePage() {
  const navigate = useNavigate();
  const { wallet } = useApp();
  const { data: events, isLoading: eventsLoading } = useEvents();
  const { pairs, isLoading: spotsLoading } = useMySpots();

  const activeSpots =
    pairs?.filter((p) => p.reservation.state === ReservationState.Active) ?? [];
  const upcoming = [...activeSpots].sort((a, b) => a.event.eventTime - b.event.eventTime);
  const nextSpot = upcoming[0];
  const lockedTotal = activeSpots.reduce(
    (sum, p) => sum + p.reservation.depositUgnot,
    0,
  );

  const openEvents = (events ?? [])
    .filter((e) => e.status === EventStatus.Open)
    .sort((a, b) => a.eventTime - b.eventTime)
    .slice(0, 3);

  return (
    <div className="space-y-8">
      {/* ---- greeting + quick actions ---- */}
      <section>
        <div className="flex flex-wrap items-end justify-between gap-3">
          <div>
            <h1 className="font-display text-2xl font-extrabold tracking-tight text-ink sm:text-3xl">
              {greeting()}
              {wallet.address ? "" : " 👋"}
            </h1>
            <p className="mt-1 text-sm text-ink-muted">
              {wallet.address
                ? "Your spots and deposits at a glance."
                : "Connect your wallet to reserve spots and track deposits."}
            </p>
          </div>
          <div className="flex gap-2">
            <Button size="sm" onClick={() => navigate("/app/scan")}>
              Scan to check in
            </Button>
            <Button size="sm" variant="secondary" onClick={() => navigate("/app/create")}>
              Create event
            </Button>
          </div>
        </div>
      </section>

      {/* ---- next spot ---- */}
      <section aria-labelledby="next-spot-heading">
        <h2 id="next-spot-heading" className="font-display text-base font-bold text-ink">
          Your next spot
        </h2>
        {spotsLoading ? (
          <div className="mt-3">
            <SkeletonCard />
          </div>
        ) : nextSpot ? (
          <div className="mt-3">
            <ReservationCard reservation={nextSpot.reservation} event={nextSpot.event} />
            {lockedTotal > 0 && (
              <p className="num mt-2 text-[13px] text-ink-muted">
                {formatGnot(lockedTotal)} GNOT locked across{" "}
                {activeSpots.length} active {activeSpots.length === 1 ? "spot" : "spots"}
              </p>
            )}
          </div>
        ) : (
          <div className="mt-3">
            <EmptyState
              title={wallet.address ? "No active spots" : "Wallet not connected"}
              description={
                wallet.address
                  ? "Reserve a spot — your deposit comes back the moment you check in."
                  : "Connect your wallet to see your reservations and deposits."
              }
              action={
                wallet.address ? (
                  <Button onClick={() => navigate("/app/explore")}>Explore events</Button>
                ) : undefined
              }
            />
          </div>
        )}
      </section>

      {/* ---- what's on ---- */}
      <section aria-labelledby="whats-on-heading">
        <div className="flex items-end justify-between gap-3">
          <h2 id="whats-on-heading" className="font-display text-base font-bold text-ink">
            What's on
          </h2>
          <Link
            to="/app/explore"
            className="font-display text-[13px] font-bold text-accent-deep hover:text-accent-strong"
          >
            See all
          </Link>
        </div>
        {eventsLoading ? (
          <div className="mt-3 grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
            <SkeletonCard />
            <SkeletonCard />
            <SkeletonCard />
          </div>
        ) : (
          <div className="mt-3 grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
            {openEvents.map((e) => (
              <EventCard key={e.id} event={e} />
            ))}
          </div>
        )}
      </section>

      {/* ---- how deposits work (persistent education) ---- */}
      <Card className="flex flex-col items-start gap-4 p-5 sm:flex-row sm:items-center sm:justify-between">
        <div className="max-w-md">
          <h2 className="font-display text-base font-bold text-ink">
            How the deposit works
          </h2>
          <p className="mt-1 text-sm leading-relaxed text-ink-muted">
            Reserve → your GNOT is locked on-chain. Show up and scan the event
            QR → it returns in the same transaction. Miss it → it goes to the
            event's no-show policy.
          </p>
        </div>
      </Card>
    </div>
  );
}
