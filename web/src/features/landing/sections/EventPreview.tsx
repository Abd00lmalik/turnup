import { useNavigate } from "react-router-dom";
import { EventCard } from "@/components/app/EventCard";
import { Badge } from "@/components/ui/Badge";
import { Reveal } from "@/components/landing/Reveal";
import { showcaseEvents } from "@/features/landing/sections/showcaseEvents";

/**
 * Event preview - the landing page's "What's on TurnUp" section.
 *
 * Owner-approved rule change (2026-12-13): this section renders the
 * curated STATIC showcase dataset ONLY - it never queries the chain.
 * A marketing page must paint instantly and survive Onyx outages
 * (the section previously showed loading skeletons / an error line
 * whenever the RPC was down, which made the product look broken to
 * first-time visitors). The events below are realistic illustrations
 * - plainly labeled as such once in the copy - and never navigable;
 * "Browse all events" opens the app, where every event is the real,
 * live-only Onyx state.
 */
export function EventPreview() {
  const navigate = useNavigate();
  /* Rendered immediately - no query, no loading state, no error state. */
  const selection = showcaseEvents().slice(0, 3);

  return (
    <section className="bg-surface">
      <div className="mx-auto max-w-6xl px-4 py-16 sm:px-6 sm:py-24">
        <Reveal>
          <div className="flex flex-wrap items-center justify-between gap-3">
            <h2 className="font-display text-3xl font-extrabold tracking-tight text-ink sm:text-4xl">
              What's on TurnUp
            </h2>
            <Badge tone="accent" dot>
              Show what hosting looks like
            </Badge>
          </div>
          <p className="mt-3 max-w-xl text-ink-muted">
            Meetups, classes, game nights: anything where showing up is the
            hard part. These are sample events to show you the experience -
            everything inside the app is live and on-chain.
          </p>
        </Reveal>
        <div className="mt-10 grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
          {selection.map((e, i) => (
            <Reveal key={e.id} delay={i * 100} className="h-full">
              {/* Visual showcase cards only - they never navigate to an
                  event page (the samples are not real events). */}
              <EventCard event={e} interactive={false} className="h-full" />
            </Reveal>
          ))}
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
