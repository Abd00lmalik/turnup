# TurnUp — Event Lifecycle and States

## Persisted statuses

```go
StatusOpen          = 1 // created and accepting reservations
StatusCheckInActive = 2 // organizer activated check-in; QR is live
StatusCancelled     = 3 // terminal: organizer cancelled; fully paid out
StatusSettled       = 4 // terminal: post-end settlement; fully paid out
```

## Recorded outcomes

```go
OutcomeNone            = 0 // not terminal yet
OutcomeCompleted       = 1 // check-in was activated before the end
OutcomeOrganizerFailed = 2 // check-in was never activated before the end
OutcomeCancelled       = 3 // the organizer cancelled
```

## Mapping to the product specification's states

The specification listed CREATED, OPEN_FOR_RESERVATIONS, FULL, CHECK_IN_ACTIVE,
COMPLETED, CANCELLED, ORGANIZER_FAILED and SETTLED, and allowed refinement.
This contract refines them as follows:

| Spec state | Realization | Rationale |
|---|---|---|
| CREATED | folded into `StatusOpen` | every created event is immediately open for reservations; there is no separate "publish" action, so a distinct CREATED state would be unreachable |
| OPEN_FOR_RESERVATIONS | `StatusOpen` | exact |
| FULL | derived: `IsFull()` == `len(Reservations) >= Capacity` | FULL is a property of the reservation count, not a distinct transition; storing it would add a state that can be recomputed at any time and could drift |
| CHECK_IN_ACTIVE | `StatusCheckInActive` | exact |
| COMPLETED | `OutcomeCompleted`, recorded when `Settle` finalizes an event whose check-in had been activated | an event only "completes" at finalization; between end-time and settlement the event is still `StatusCheckInActive` and un-settled — the outcome records the branch |
| ORGANIZER_FAILED | `OutcomeOrganizerFailed`, recorded when `Settle` finalizes an event whose check-in was never activated | distinct from COMPLETED: deposits refunded, bond distributed to holders instead of returned |
| CANCELLED | `StatusCancelled` + `OutcomeCancelled` | cancellation settles in the same transaction, so the terminal state and the outcome are both recorded |
| SETTLED | `StatusSettled` | terminal post-end settlement |

Zero attendance is `OutcomeCompleted` with `len(Attendees) == 0` — a distinct
outcome from organizer failure, with different payout rules (see
docs/financial-rules.md).

## Valid transitions

```
                 CreateEvent (valid params)
                        │
                        ▼
                 ┌─────────────┐
     first       │ StatusOpen  │  Reserve / OfferTransfer / AcceptTransfer
  reservation ──▶│             │◀─ UpdateEventDetails (descriptive only)
  locks config   └─────────────┘
                   │           │
  ActivateCheckIn  │           │  CancelEvent (before EndTime)
  [CheckInOpen,    │           │  → refunds + bond split, terminal
   EndTime)        ▼           ▼
           ┌────────────────┐  ┌─────────────┐
           │ StatusCheckIn  │  │ StatusCancelled │
           │    Active      │  │ (OutcomeCancelled)│
           └────────────────┘  └─────────────┘
                   │
  EndTime passes   │ anyone calls Settle
                   ▼
           ┌────────────────────────────────────┐
           │ StatusSettled                      │
           │ OutcomeCompleted (possibly zero    │
           │   attendance) or                   │
           │ OutcomeOrganizerFailed             │
           └────────────────────────────────────┘
```

Note: `StatusOpen` past `EndTime` is not a separate status — `Settle` (which
anyone may call once the end time has passed) derives the outcome from whether
check-in had been activated, records it in `Outcome`, performs all payouts and
moves the event to `StatusSettled` in the same transaction.

## Transition guards enforced on-chain

| Action | Preconditions | Rejected when |
|---|---|---|
| `CreateEvent` | valid params (see docs/architecture.md), bond = attached ugnot | any invalid parameter; a non-ugnot or multi-coin attachment |
| `Reserve` | `StatusOpen`, `now <= ReservationCutoff`, not full, caller has no reservation, envelope == deposit | event not open; past cutoff; full; duplicate wallet; wrong amount/denom |
| `OfferTransfer` / `AcceptTransfer` / `RevokeTransferOffer` | `StatusOpen`, `now <= ReservationCutoff`, caller holds an ACTIVE reservation (offer: receiver valid, not self, not a current holder) | after cutoff; after activation; checked-in or refunded reservation |
| `ActivateCheckIn` | organizer, `StatusOpen`, `CheckInOpen <= now < EndTime` | before window; after end; double activation; cancelled/settled event; non-organizer |
| `RotateCheckInSecret` | organizer, `StatusCheckInActive`, `now < EndTime` | any other state |
| `CheckIn` | `StatusCheckInActive`, `now < EndTime`, secret matches current, caller holds ACTIVE reservation | before activation; after end; wrong/rotated secret; no reservation; already checked in |
| `CancelEvent` | organizer, status in {Open, CheckInActive}, `now < EndTime` | after end (settle instead); already terminal; non-organizer |
| `Settle` | `now >= EndTime`, status in {Open, CheckInActive} | before end; already settled; cancelled (already fully paid out) |
| `UpdateEventDetails` | organizer, status in {Open, CheckInActive} | terminal event; non-organizer; empty name; no location/online |

Examples of rejected invalid transitions (all covered by tests): a completed
event cannot accept reservations; a cancelled event cannot activate check-in;
a checked-in guest cannot check in again; a settled event cannot distribute
funds again; an event cannot be settled twice; a cancelled event cannot be
settled; a settled event cannot be cancelled.

## Reservation states

```
            Reserve (deposit attached)
                   │
                   ▼
             ┌──────────┐  CheckIn (window active, secret valid) ──▶ ResCheckedIn
             │ ResActive│  Cancel / organizer failure / zero-attendance ──▶ ResRefunded
             └──────────┘  Settlement with ≥1 attendee ──▶ ResForfeited
                   │
     OfferTransfer / AcceptTransfer move the holder;
     the state and deposit liability stay with the reservation
```

A reservation transitions at most once out of `ResActive`; the deposit moves
exactly with that transition (refunded) or is forfeited at settlement. This
is what makes "every active reservation has exactly one deposit liability"
and "a deposit is refunded at most once" trivially auditable.
