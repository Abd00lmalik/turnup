import { useEffect, useMemo, useState } from "react";
import { useNavigate } from "react-router-dom";
import { EventCard } from "@/components/app/EventCard";
import { Badge } from "@/components/ui/Badge";
import { Reveal } from "@/components/landing/Reveal";
import { cn } from "@/lib/cn";
import { showcaseEvents } from "@/features/landing/sections/showcaseEvents";

/**
 * Event preview - the landing page's "What's on TurnUp" section.
 *
 * STATIC SHOWCASE (owner-approved rule change, 2026-12-13): this
 * section never queries the chain - a marketing page must paint
 * instantly and survive Onyx outages. The events are realistic
 * illustrations, plainly labeled once in the copy, and never
 * navigable; "Browse all events" opens the app, where every event
 * is the real, live-only Onyx state.
 *
 * The section rotates through the full showcase dataset in small
 * carousel pages (3 cards at a time) so visitors see more of the
 * product. Rotation is decorative: it auto-advances slowly, pauses on
 * hover/focus, is disabled entirely for prefers-reduced-motion users,
 * and the arrows/dots always work as plain buttons.
 */

const PER_PAGE = 3;
const ROTATE_MS = 6_000;

/** Safe matchMedia probe (jsdom and older engines have none). */
function prefersReducedMotion(): boolean {
  try {
    return (
      typeof window.matchMedia === "function" &&
      window.matchMedia("(prefers-reduced-motion: reduce)").matches
    );
  } catch {
    return false;
  }
}

/* Inline mini-arrows (stroke style, currentColor). */
function IconChevronLeft() {
  return (
    <svg viewBox="0 0 16 16" width="15" height="15" aria-hidden="true">
      <path
        d="M10 3 5 8l5 5"
        fill="none"
        stroke="currentColor"
        strokeWidth="1.6"
        strokeLinecap="round"
        strokeLinejoin="round"
      />
    </svg>
  );
}

function IconChevronRight() {
  return (
    <svg viewBox="0 0 16 16" width="15" height="15" aria-hidden="true">
      <path
        d="M6 3l5 5-5 5"
        fill="none"
        stroke="currentColor"
        strokeWidth="1.6"
        strokeLinecap="round"
        strokeLinejoin="round"
      />
    </svg>
  );
}

export function EventPreview() {
  const navigate = useNavigate();

  const all = useMemo(() => showcaseEvents(), []);
  const pages = Math.max(1, Math.ceil(all.length / PER_PAGE));

  const [page, setPage] = useState(0);
  const [paused, setPaused] = useState(false);
  const [reducedMotion] = useState(prefersReducedMotion);

  /* Slow decorative auto-rotation: off entirely for reduced-motion
     users, pauses while the visitor is interacting (hover/focus). */
  useEffect(() => {
    if (pages <= 1 || paused || reducedMotion) return;
    const t = window.setInterval(
      () => setPage((p) => (p + 1) % pages),
      ROTATE_MS,
    );
    return () => window.clearInterval(t);
  }, [pages, paused, reducedMotion]);

  const pageEvents = all.slice(page * PER_PAGE, page * PER_PAGE + PER_PAGE);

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
          <p className="mt-2 max-w-xl font-display text-[15px] font-bold text-ink">
            Hosted by people like you - students, founders, and community
            builders who would rather their guests actually showed up.
          </p>
        </Reveal>

        <Reveal className="mt-10">
          <div
            role="region"
            aria-roledescription="carousel"
            aria-label="Sample events"
            onMouseEnter={() => setPaused(true)}
            onMouseLeave={() => setPaused(false)}
            onFocus={() => setPaused(true)}
            onBlur={() => setPaused(false)}
          >
            {/* Keyed by page so each rotation re-runs the soft fade-up
                (the global reduced-motion contract disables it for
                reduced-motion users). */}
            <div
              key={page}
              className="grid gap-4 sm:grid-cols-2 lg:grid-cols-3 animate-[fade-up_500ms_cubic-bezier(0.22,1,0.36,1)_both]"
            >
              {pageEvents.map((e) => (
                /* Visual showcase cards only - they never navigate to
                    an event page (the samples are not real events). */
                <EventCard event={e} interactive={false} className="h-full" />
              ))}
            </div>

            {pages > 1 && (
              <div className="mt-6 flex items-center justify-center gap-4">
                <button
                  type="button"
                  aria-label="Previous sample events"
                  onClick={() => setPage((p) => (p - 1 + pages) % pages)}
                  className="flex h-9 w-9 items-center justify-center rounded-full border border-border-strong text-ink-muted transition-colors hover:border-accent hover:text-accent-deep focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-accent-strong"
                >
                  <IconChevronLeft />
                </button>
                <div className="flex items-center gap-2">
                  {Array.from({ length: pages }, (_, i) => (
                    <button
                      key={i}
                      type="button"
                      aria-label={`Show sample events, page ${i + 1}`}
                      aria-current={i === page ? "true" : undefined}
                      onClick={() => setPage(i)}
                      className={cn(
                        "h-2 rounded-full transition-all",
                        i === page
                          ? "w-5 bg-accent"
                          : "w-2 bg-ink-muted/30 hover:bg-ink-muted/60",
                      )}
                    />
                  ))}
                </div>
                <button
                  type="button"
                  aria-label="Next sample events"
                  onClick={() => setPage((p) => (p + 1) % pages)}
                  className="flex h-9 w-9 items-center justify-center rounded-full border border-border-strong text-ink-muted transition-colors hover:border-accent hover:text-accent-deep focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-accent-strong"
                >
                  <IconChevronRight />
                </button>
              </div>
            )}
          </div>
        </Reveal>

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
