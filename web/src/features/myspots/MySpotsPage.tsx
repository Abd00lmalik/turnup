import { useMemo } from "react";
import { useNavigate } from "react-router-dom";
import { Button } from "@/components/ui/Button";
import { EmptyState } from "@/components/ui/EmptyState";
import { SkeletonCard } from "@/components/ui/Skeleton";
import { ReservationCard } from "@/components/app/ReservationCard";
import {
  SectionErrorState,
  StaleDataNotice,
  queryErrorMessage,
} from "@/components/app/QueryStates";
import { useApp } from "@/lib/wallet/WalletProvider";
import { useMyReservations, useMySpots } from "@/hooks/useEvents";
import { byStatusPriority } from "@/lib/events/prioritize";
import { ReservationState } from "@/lib/gno/constants";
import { useNow } from "@/hooks/useNow";

/** My Spots - every reservation this wallet holds or held. */
export function MySpotsPage() {
  const navigate = useNavigate();
  const { wallet } = useApp();
  const reservations = useMyReservations();
  const { pairs, isLoading } = useMySpots();
  const nowSec = useNow(1_000) / 1000;

  /* Same priority rule as discovery (see lib/events/prioritize): open
     events first, then check-in-live, then ended - most recent first
     within each status. */
  const orderedPairs = useMemo(() => {
    if (!pairs) return undefined;
    return byStatusPriority(
      pairs.map((p) => p.event),
      nowSec,
    ).map((event) => pairs.find((p) => p.event.id === event.id)!);
  }, [pairs, nowSec]);

  if (!wallet.address) {
    return (
      <div className="mx-auto max-w-lg pt-10">
        <EmptyState
          title="Wallet not connected"
          description="Connect a wallet to see your reservations and deposit states."
          action={
            <Button onClick={() => navigate("/app/profile")}>
              Go to profile
            </Button>
          }
        />
      </div>
    );
  }

  const active = (orderedPairs ?? []).filter(
    (p) => p.reservation.state === ReservationState.Active,
  );
  const past = (orderedPairs ?? []).filter(
    (p) => p.reservation.state !== ReservationState.Active,
  );

  return (
    <div className="space-y-8">
      <div>
        <h1 className="font-display text-2xl font-extrabold tracking-tight text-ink sm:text-3xl">
          My spots
        </h1>
        <p className="mt-1 text-sm text-ink-muted">
          One wallet, guest side: reserved spots and deposit history.
        </p>
      </div>

      {/* First load failure with nothing to show: retryable error. A
          failed background refresh keeps the list below. */}
      {reservations.isError && !reservations.data ? (
        <SectionErrorState
          description={queryErrorMessage(reservations.error)}
          onRetry={() => void reservations.refetch()}
        />
      ) : isLoading ? (
        <div className="space-y-4">
          <SkeletonCard />
          <SkeletonCard />
        </div>
      ) : pairs && pairs.length > 0 ? (
        <>
          {reservations.isError && (
            <StaleDataNotice onRetry={() => void reservations.refetch()} />
          )}
          <section aria-labelledby="active-spots">
            <h2
              id="active-spots"
              className="font-display text-base font-bold text-ink"
            >
              Active spots{" "}
              <span className="num text-ink-muted">({active.length})</span>
            </h2>
            {active.length > 0 ? (
              <div className="mt-3 space-y-3">
                {active.map((p) => (
                  <ReservationCard
                    key={`${p.event.id}-${p.reservation.state}`}
                    reservation={p.reservation}
                    event={p.event}
                  />
                ))}
              </div>
            ) : (
              <p className="mt-2 text-sm text-ink-muted">
                No active reservations right now.
              </p>
            )}
          </section>

          {past.length > 0 && (
            <section aria-labelledby="past-spots">
              <h2
                id="past-spots"
                className="font-display text-base font-bold text-ink"
              >
                Past spots{" "}
                <span className="num text-ink-muted">({past.length})</span>
              </h2>
              <div className="mt-3 space-y-3">
                {past.map((p) => (
                  <ReservationCard
                    key={`${p.event.id}-${p.reservation.state}`}
                    reservation={p.reservation}
                    event={p.event}
                  />
                ))}
              </div>
            </section>
          )}
        </>
      ) : (
        <EmptyState
          title="No reservations yet"
          description="When you reserve a spot it appears here with its deposit state."
          action={
            <Button onClick={() => navigate("/app/explore")}>
              Explore events
            </Button>
          }
        />
      )}
    </div>
  );
}
