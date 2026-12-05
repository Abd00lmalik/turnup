import { useMemo, useState } from "react";
import { Input } from "@/components/ui/Input";
import { EmptyState } from "@/components/ui/EmptyState";
import { SkeletonCard } from "@/components/ui/Skeleton";
import { EventCard } from "@/components/app/EventCard";
import { useEvents } from "@/hooks/useEvents";
import { EventStatus } from "@/lib/gno/constants";
import { cn } from "@/lib/cn";

type Filter = "open" | "checkin" | "ended";

const filters: Array<{ id: Filter; label: string }> = [
  { id: "open", label: "Open" },
  { id: "checkin", label: "Check-in live" },
  { id: "ended", label: "Ended" },
];

/** Explore — every event, searchable, filtered by lifecycle stage. */
export function ExplorePage() {
  const { data: events, isLoading } = useEvents();
  const [query, setQuery] = useState("");
  const [filter, setFilter] = useState<Filter>("open");

  const visible = useMemo(() => {
    const q = query.trim().toLowerCase();
    return (events ?? [])
      .filter((e) => {
        if (filter === "open") return e.status === EventStatus.Open;
        if (filter === "checkin") return e.status === EventStatus.CheckInActive;
        return e.status === EventStatus.Settled || e.status === EventStatus.Cancelled;
      })
      .filter((e) =>
        q === ""
          ? true
          : e.name.toLowerCase().includes(q) ||
            e.location.toLowerCase().includes(q) ||
            e.description.toLowerCase().includes(q),
      )
      .sort((a, b) => a.eventTime - b.eventTime);
  }, [events, query, filter]);

  return (
    <div className="space-y-5">
      <div>
        <h1 className="font-display text-2xl font-extrabold tracking-tight text-ink sm:text-3xl">
          Explore events
        </h1>
        <p className="mt-1 text-sm text-ink-muted">
          Every spot is backed by a refundable deposit.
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

      {isLoading ? (
        <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
          <SkeletonCard />
          <SkeletonCard />
          <SkeletonCard />
        </div>
      ) : visible.length === 0 ? (
        <EmptyState
          title="No events match"
          description={
            query
              ? "Try a different search, or switch the filter."
              : "Nothing here yet — check the other filters."
          }
        />
      ) : (
        <>
          <p className="text-[13px] text-ink-muted">
            <span className="num font-semibold text-ink">{visible.length}</span>{" "}
            {visible.length === 1 ? "event" : "events"}
          </p>
          <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
            {visible.map((e) => (
              <EventCard key={e.id} event={e} />
            ))}
          </div>
        </>
      )}
    </div>
  );
}
