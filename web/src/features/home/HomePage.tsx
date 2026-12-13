import { useMemo } from "react";
import { useNavigate } from "react-router-dom";
import { Link } from "react-router-dom";
import { Card } from "@/components/ui/Card";
import { Button } from "@/components/ui/Button";
import { EmptyState } from "@/components/ui/EmptyState";
import { SkeletonCard } from "@/components/ui/Skeleton";
import { EventCard } from "@/components/app/EventCard";
import { ReservationCard } from "@/components/app/ReservationCard";
import {
  SectionErrorState,
  SectionEmptyState,
  StaleDataNotice,
  queryErrorMessage,
} from "@/components/app/QueryStates";
import { useApp } from "@/lib/wallet/WalletProvider";
import { usePreviewMode } from "@/lib/preview/PreviewProvider";
import { landingDemoEvents } from "@/lib/preview/demoEvents";
import { useDiscovery, useMySpots } from "@/hooks/useEvents";
import { classifyEvent } from "@/lib/events/categorize";
import { useNow } from "@/hooks/useNow";
import { ReservationState } from "@/lib/gno/constants";
import { formatGnot } from "@/lib/format";

function greeting(): string {
  const h = new Date().getHours();
  if (h < 5) return "Late night, planner";
  if (h < 12) return "Good morning";
  if (h < 18) return "Good afternoon";
  return "Good evening";
}

/**
 * The landing-page demo grid (owner-approved 2026-12-13): the labeled
 * sample events, shown ONLY when "What's on" has no real open events -
 * either the realm lists none or Onyx is unreachable. Opening one turns
 * on the ordinary Preview mode (unmistakable banner included) so the
 * sample is explorable but never mistaken for chain state.
 */
function DemoEventsSection({
  demoEvents,
  intro,
}: {
  demoEvents: import("@/lib/types").EventInfo[];
  intro: string;
}) {
  const { setPreview } = usePreviewMode();
  const navigate = useNavigate();

  if (demoEvents.length === 0) return null;

  const openDemo = (id: number) => {
    setPreview(true);
    navigate(`/app/events/${id}`);
  };

  return (
    <div>
      <p className="text-[13px] font-semibold leading-relaxed text-ink-muted">
        {intro}{" "}
        <span className="font-bold text-ink">Sample events - not on the
          blockchain.</span>{" "}
        Tap one to explore it in Preview mode.
      </p>
      <div className="mt-3 grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
        {demoEvents.map((event) => (
          <button
            key={event.id}
            type="button"
            onClick={() => openDemo(event.id)}
            className="block cursor-pointer rounded-2xl text-left focus:outline-none focus-visible:ring-2 focus-visible:ring-accent-strong"
            aria-label={`Open sample event: ${event.name} (enters Preview mode)`}
          >
            <EventCard event={event} interactive={false} className="h-full transition-shadow hover:shadow-md" />
          </button>
        ))}
      </div>
    </div>
  );
}

/** Home - personal starting point: next spot, deposits at a glance, what's on. */
export function HomePage() {
  const navigate = useNavigate();
  const { wallet } = useApp();
  const events = useDiscovery();
  const { pairs, isLoading: spotsLoading } = useMySpots();
  const nowSec = useNow(1_000) / 1000;

  const demoEvents = useMemo(() => landingDemoEvents(nowSec), [nowSec]);

  const activeSpots =
    pairs?.filter((p) => p.reservation.state === ReservationState.Active) ?? [];
  const upcoming = [...activeSpots].sort((a, b) => a.event.eventTime - b.event.eventTime);
  const nextSpot = upcoming[0];
  const lockedTotal = activeSpots.reduce(
    (sum, p) => sum + p.reservation.depositUgnot,
    0,
  );

  /* What's on = genuinely reservable events first (contract status +
     cutoff + capacity), then anything upcoming in the open phase. */
  const openPhase = (events.data ?? [])
    .map((e) => ({ event: e, cls: classifyEvent(e, nowSec) }))
    .filter(({ cls }) => cls.category === "open" || cls.category === "checkin")
    .sort((a, b) => {
      const rank = (x: typeof a) =>
        x.cls.category === "open" && x.cls.availability === "accepting" ? 0 : 1;
      return rank(a) - rank(b) || a.event.eventTime - b.event.eventTime;
    })
    .slice(0, 6);
  const acceptingCount = openPhase.filter(
    ({ cls }) => cls.availability === "accepting",
  ).length;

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
                  ? "Reserve a spot: your deposit comes back the moment you check in."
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

        {(events.isLoading || events.isError) && !events.data ? (
          /* Initial load only: a cached read (staleTime window) shows
             content immediately instead of skeletons. */
          events.isLoading ? (
            <div className="mt-3 grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
              <SkeletonCard />
              <SkeletonCard />
              <SkeletonCard />
            </div>
          ) : (
            /* First load failed with nothing to show: an honest error with
               a retry - never an endless skeleton - plus the clearly
               labeled samples so the landing page is never dead while
               Onyx is unreachable (owner-approved 2026-12-13). */
            <div className="mt-3 space-y-4">
              <SectionErrorState
                description={queryErrorMessage(events.error)}
                hint="No need to reload - the app keeps retrying every 20 seconds and clears itself as soon as Onyx answers."
                onRetry={() => void events.refetch()}
              />
              <DemoEventsSection
                demoEvents={demoEvents}
                intro="While the chain is unreachable, here is what hosting on TurnUp looks like."
              />
            </div>
          )
        ) : (
          <>
            {/* A failed background refresh keeps the loaded events. */}
            {events.isError && (
              <div className="mt-3">
                <StaleDataNotice onRetry={() => void events.refetch()} />
              </div>
            )}
            {openPhase.length === 0 ? (
              <div className="mt-3 space-y-4">
                <SectionEmptyState
                  title="No open events right now"
                  description="Nothing is accepting reservations at the moment. Be the first to host the next one - or browse the samples below to see how a TurnUp event looks."
                  action={
                    <Button size="sm" onClick={() => navigate("/app/create")}>
                      Create an event
                    </Button>
                  }
                />
                <DemoEventsSection
                  demoEvents={demoEvents}
                  intro="Here is what your event could look like."
                />
              </div>
            ) : (
              <div className="mt-3 grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
                {openPhase.map(({ event }) => (
                  <EventCard key={event.id} event={event} />
                ))}
              </div>
            )}
          </>
        )}
        {!events.isLoading && !events.isError && acceptingCount > 0 && (
          <p className="mt-3 text-[13px] text-ink-muted">
            <span className="num font-semibold text-ink">{acceptingCount}</span>{" "}
            {acceptingCount === 1 ? "event is" : "events are"} accepting reservations right
            now.
          </p>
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
