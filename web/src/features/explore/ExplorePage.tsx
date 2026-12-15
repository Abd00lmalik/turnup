import { useMemo, useState } from "react";
import { Input } from "@/components/ui/Input";
import { SkeletonCard } from "@/components/ui/Skeleton";
import { Badge } from "@/components/ui/Badge";
import { Button } from "@/components/ui/Button";
import { EventCard } from "@/components/app/EventCard";
import { StaleDataNotice } from "@/components/app/QueryStates";
import { useDiscoveryWindow, useShowMoreEvents } from "@/hooks/useEvents";
import { classifyEvent, type EventCategory } from "@/lib/events/categorize";
import { eventsInCategory } from "@/lib/events/prioritize";
import { useNow } from "@/hooks/useNow";
import { usePreviewMode } from "@/lib/preview/PreviewProvider";
import { cn } from "@/lib/cn";

type Filter = EventCategory;

const filters: Array<{ id: Filter; label: string; hint: string }> = [
  { id: "open", label: "Open", hint: "Accepting reservations" },
  { id: "checkin", label: "Check-in live", hint: "At the venue now" },
  { id: "ended", label: "Ended", hint: "Past events and outcomes" },
];

/**
 * Explore - every event, searchable, organized by lifecycle stage.
 * Categories come from the contract state + schedule
 * (see lib/events/categorize): an event past its end time that has not
 * been settled is shown as Ended · awaiting settlement, never as
 * settled; events past their reservation cutoff are never presented as
 * accepting reservations. Within the selected filter the MOST RECENT
 * events come first (creation order), the list pages five at a time,
 * and Show More grows the discovery window on demand - filters and
 * search always work together with the pagination.
 */
export function ExplorePage() {
  const { preview } = usePreviewMode();
  const events = useDiscoveryWindow();
  const [query, setQuery] = useState("");
  const [filter, setFilter] = useState<Filter>("open");
  const nowSec = useNow(1_000) / 1000;

  const visible = useMemo(() => {
    const q = query.trim().toLowerCase();
    const matches = q
      ? events.events.filter(
          (event) =>
            event.name.toLowerCase().includes(q) ||
            event.location.toLowerCase().includes(q) ||
            event.description.toLowerCase().includes(q),
        )
      : events.events;
    /* Newest first within the selected category; priority ordering is
       the same everywhere (see lib/events/prioritize). */
    return eventsInCategory(matches, filter, nowSec);
  }, [events.events, query, filter, nowSec]);

  /* Position resets only when the user changes the filter or the
     search - never on a background refresh or window growth. */
  const pager = useShowMoreEvents(visible, events, `${filter}:${query}`);

  return (
    <div className="space-y-5">
      <div>
        <h1 className="font-display text-2xl font-extrabold tracking-tight text-ink sm:text-3xl">
          Explore events
        </h1>
        <p className="mt-1 text-sm text-ink-muted">
          {preview
            ? "Sample events (preview mode) - not blockchain data."
            : "Every spot is backed by a refundable deposit, on-chain."}
        </p>
      </div>

      <div className="flex flex-col gap-3 sm:flex-row sm:items-center">
        <div className="sm:max-w-sm sm:flex-1">
          <Input
            type="search"
            placeholder="Search events, places…"
            value={query}
            onChange={(e) => setQuery(e.target.value)}
            aria-label="Search events"
            size="sm"
          />
        </div>
        <div
          role="group"
          aria-label="Filter by status"
          className="flex gap-1.5"
        >
          {filters.map((f) => (
            <button
              key={f.id}
              type="button"
              aria-pressed={filter === f.id}
              title={f.hint}
              onClick={() => setFilter(f.id)}
              className={cn(
                "rounded-full border px-3.5 py-1.5 font-display text-[13px] font-semibold transition-colors",
                filter === f.id
                  ? "border-transparent bg-accent-strong text-white"
                  : "border-border-strong bg-surface text-ink-muted hover:text-ink",
              )}
            >
              {f.label}
            </button>
          ))}
        </div>
      </div>

      {(events.isLoading || events.isError) && events.events.length === 0 ? (
        events.isLoading ? (
          <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
            <SkeletonCard />
            <SkeletonCard />
            <SkeletonCard />
          </div>
        ) : (
          <div className="grid gap-4">
            <div className="rounded-2xl border border-error/30 bg-surface p-6" role="alert">
              <p className="font-display text-sm font-bold text-error">
                The chain could not be read
              </p>
              <p className="mt-1 max-w-md text-[13px] leading-relaxed text-ink-muted">
                {events.error instanceof Error
                  ? events.error.message
                  : "Unexpected chain read error."}
              </p>
              <button
                type="button"
                onClick={events.refetch}
                className="mt-3 inline-flex h-9 items-center rounded-lg border border-border-strong bg-surface px-3.5 font-display text-sm font-semibold text-ink shadow-card transition-colors hover:bg-cream"
              >
                Retry
              </button>
            </div>
          </div>
        )
      ) : (
        <>
          {/* A failed background refresh keeps the loaded events. */}
          {events.isError && <StaleDataNotice onRetry={events.refetch} />}
          {visible.length === 0 ? (
            <div className="rounded-2xl border border-dashed border-border-strong bg-surface p-8 text-center">
              <p className="font-display text-[15px] font-bold text-ink">
                {query ? "No events match" : `No ${filters.find((f) => f.id === filter)?.label.toLowerCase()} events`}
              </p>
              <p className="mx-auto mt-1 max-w-sm text-[13px] leading-relaxed text-ink-muted">
                {query
                  ? "Try a different search, or switch the filter."
                  : filter === "open"
                    ? "Nothing is accepting reservations right now. Check back soon or host the next one."
                    : filter === "checkin"
                      ? "No check-in window is live right now. Organizers open them during their events."
                      : "No events have ended yet."}
              </p>
            </div>
          ) : (
            <>
              <p className="text-[13px] text-ink-muted">
                Showing <span className="num font-semibold text-ink">{pager.shown.length}</span>{" "}
                of <span className="num font-semibold text-ink">{visible.length}</span>
                {events.totalKnown !== null && !events.complete ? " loaded" : ""}{" "}
                {filter === "open" && "· reservations open while spots remain"}
              </p>
              <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
                {pager.shown.map((event) => {
                  const cls = classifyEvent(event, nowSec);
                  return (
                    <div key={event.id} className="space-y-2">
                      <EventCard event={event} />
                      {filter === "open" && cls.availability === "full" && (
                        <Badge tone="neutral">Full · transfers may still move spots</Badge>
                      )}
                      {filter === "open" && cls.availability === "closed" && (
                        <Badge tone="neutral">Reservations closed · awaiting the event</Badge>
                      )}
                    </div>
                  );
                })}
              </div>
              {pager.hasMore && (
                <div className="mt-4 flex justify-center">
                  <Button
                    variant="secondary"
                    size="sm"
                    loading={pager.loadingMore}
                    onClick={() => void pager.showMore()}
                  >
                    Show more
                  </Button>
                </div>
              )}
            </>
          )}
        </>
      )}
    </div>
  );
}
