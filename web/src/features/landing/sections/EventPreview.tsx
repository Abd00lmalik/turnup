import { useNavigate } from "react-router-dom";
import { EventCard } from "@/components/app/EventCard";
import { Badge } from "@/components/ui/Badge";
import { Reveal } from "@/components/landing/Reveal";
import { DEMO_EVENTS } from "@/lib/demo/events";

/**
 * Event preview - shows what events look like on TurnUp.
 *
 * NOTE: while the realm is not deployed, this section renders the
 * clearly-labeled DEMO dataset. The label is shown next to the heading.
 */
export function EventPreview() {
  const navigate = useNavigate();
  const preview = DEMO_EVENTS.filter((e) => e.status === 1).slice(0, 3);

  return (
    <section className="bg-surface">
      <div className="mx-auto max-w-6xl px-4 py-16 sm:px-6 sm:py-24">
        <Reveal>
          <div className="flex flex-wrap items-center justify-between gap-3">
            <h2 className="font-display text-3xl font-extrabold tracking-tight text-ink sm:text-4xl">
              What's on TurnUp
            </h2>
            <Badge tone="warning">Demo data · realm not deployed yet</Badge>
          </div>
          <p className="mt-3 max-w-xl text-ink-muted">
            Meetups, classes, game nights: anything where showing up is the
            hard part.
          </p>
        </Reveal>
        <div className="mt-10 grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
          {preview.map((e, i) => (
            <Reveal key={e.id} delay={i * 100} className="h-full">
              <EventCard event={e} className="h-full" />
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
