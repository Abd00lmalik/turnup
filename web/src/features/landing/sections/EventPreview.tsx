import { useNavigate } from "react-router-dom";
import { EventCard } from "@/components/app/EventCard";
import { Badge } from "@/components/ui/Badge";
import { Reveal } from "@/components/landing/Reveal";
import { SkeletonCard } from "@/components/ui/Skeleton";
import { useEvents } from "@/hooks/useEvents";
import { EventStatus } from "@/lib/gno/constants";

/**
 * Event preview - what is actually happening on TurnUp, read straight
 * from the realm on Onyx. No simulated fallback exists: while loading
 * skeletons are shown, and if the chain cannot be reached or nothing is
 * scheduled yet, that is stated honestly.
 */
export function EventPreview() {
  const navigate = useNavigate();
  const events = useEvents();

  /* Joinable events first (open or check-in active), newest first; fall
     back to the most recent events whatever their state. */
  const data = events.data ?? [];
  const joinable = data.filter(
    (e) =>
      e.status === EventStatus.Open || e.status === EventStatus.CheckInActive,
  );
  const selection = (joinable.length ? joinable : data).slice(-3).reverse();

  return (
    <section className="bg-surface">
      <div className="mx-auto max-w-6xl px-4 py-16 sm:px-6 sm:py-24">
        <Reveal>
          <div className="flex flex-wrap items-center justify-between gap-3">
            <h2 className="font-display text-3xl font-extrabold tracking-tight text-ink sm:text-4xl">
              What's on TurnUp
            </h2>
            <Badge tone="success" dot>
              Live · Onyx testnet
            </Badge>
          </div>
          <p className="mt-3 max-w-xl text-ink-muted">
            Meetups, classes, game nights: anything where showing up is the
            hard part.
          </p>
          {events.error && (
            <p role="status" className="mt-2 text-[13px] text-ink-muted">
              Onyx is unreachable right now - the events cannot be loaded.
              Retry in a moment.
            </p>
          )}
        </Reveal>
        <div className="mt-10 grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
          {events.isLoading ? (
            <>
              <SkeletonCard />
              <SkeletonCard />
              <SkeletonCard />
            </>
          ) : selection.length > 0 ? (
            selection.map((e, i) => (
              <Reveal key={e.id} delay={i * 100} className="h-full">
                <EventCard event={e} className="h-full" />
              </Reveal>
            ))
          ) : (
            !events.error && (
              <p className="col-span-full rounded-2xl border border-dashed border-border p-8 text-center text-sm text-ink-muted">
                No events are scheduled on the chain yet. Be the first to
                host one.
              </p>
            )
          )}
        </div>
        <Reveal delay={200}>
          <div className="mt-10 text-center">
            <button
              type="button"
              onClick={() => navigate("/app/explore")}
              className="group inline-flex items-center gap-1.5 font-display text-[15px] font-bold text-accent-deep underline decoration-accent/50 decoration-2 underline-offset-4 transition-colors hover:text-accent-strong"
            >
              Browse all events
              <span
                aria-hidden="true"
                className="inline-block transition-transform duration-200 ease-[cubic-bezier(0.22,1,0.36,1)] group-hover:translate-x-1"
              >
                →
              </span>
            </button>
          </div>
        </Reveal>
      </div>
    </section>
  );
}
