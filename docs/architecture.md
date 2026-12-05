# TurnUp — Architecture

Phase 3B design, as implemented.

## Design goals and constraints

- Correctness and auditability of every fund movement before anything else.
- Gno-native: realms for state, native ugnot payments through the message send
  envelope and the banker, Gno testing tools. No EVM concepts, no external
  database, no external infrastructure.
- Simplicity: avoid unnecessary abstraction. One realm manages all events; no
  per-event realms, no token, no oracle.

## Why a single realm

All events live in one realm at `gno.land/r/turnup` rather than one realm per
event:

1. **Atomic global accounting.** The realm-wide invariant "tracked liabilities
   == realm balance" (see docs/security.md) is only checkable in one place.
   Splitting events across realms would fragment the bank accounting and add
   cross-realm trust assumptions for every refund.
2. **Deployment and addressing.** A per-event realm would require the factory
   realm to deploy code dynamically or replicate identical packages at
   generated paths; gno.land addresses packages by path, so this adds moving
   parts with no product benefit.
3. **Cost.** Guests reserve with a plain `MsgCall` to one package path. No
   indirection through a factory on the critical payment path.

The cost of this choice is that settlement is a loop over the event's
reservations in a single transaction, bounded by capacity (see "Gas
considerations" below).

## Package layout

```
gno.land/r/turnup (module "turnup", package turnup)
├── types.gno        constants, Event/Reservation structs, address validation
├── state.gno        realm state vars, time/banker/accounting helpers
├── events.gno       CreateEvent, UpdateEventDetails, ActivateCheckIn,
│                    RotateCheckInSecret, CancelEvent, distributeBond
├── reservations.gno Reserve, OfferTransfer, RevokeTransferOffer, AcceptTransfer
├── checkin.gno      CheckIn
├── settlement.gno   Settle, refundOutstanding, distributeForfeits
└── views.gno        read-only views + Render
```

All files are one package on purpose: state and invariants are local, there
is exactly one place money moves (`sendUGNOT` in state.gno), and deploy is a
single `addpkg`. A pure `/p/` package for the structs was considered and
rejected — it would add a deploy-order dependency without removing any
logic, since every rule needs realm state anyway.

## State model

```go
var events = map[uint64]*Event{}
var nextEventID uint64 = 1
var organizerIndex = map[address][]uint64{}
```

Event IDs come from a monotonic counter, so they are unique, never reused and
safe to reference off-chain (QR payload = `turnup://checkin/<id>/<secret>`).

### Event (selected fields)

| Field | Role |
|---|---|
| `Organizer` | only wallet allowed to edit/activate/cancel |
| `Name, Description, EventTime, Location, OnlineDetails` | descriptive; editable until settlement |
| `DepositAmount, Capacity, ReservationCutoff, CheckInOpen, EndTime, Policy, Beneficiary, BondAmount` | financial/schedule; **immutable by construction after the first reservation: there is no code path that writes them after creation**. `Locked` documents the transition. |
| `Status, Outcome` | lifecycle; see docs/lifecycle.md |
| `CheckInSecret` | shared QR secret; effective only while `Status == StatusCheckInActive` |
| `Reservations map[address]*Reservation` | one entry per current holder |
| `HolderOrder []address` | wallets currently holding reservations in first-acquisition order; transfers replace the holder in place |
| `Attendees []address` | wallets that checked in, in check-in order |

### Reservation

| Field | Role |
|---|---|
| `Holder` | current owner; exactly one at any time |
| `DepositAmount` | locked deposit in ugnot; never changes |
| `Status` | `ResActive` → `ResCheckedIn` / `ResRefunded` / `ResForfeited` |
| `OfferedTo` | pending transfer target; empty = none |
| `CreatedAt, CheckedInAt` | audit trail |

### Why the ordered slices exist

Gno maps have no iteration order guarantee useful for on-chain determinism of
*outputs* (any order is consensus-safe, but the distribution of remainder
ugnot must be predictable and reviewable). `HolderOrder` and `Attendees`
give every split a deterministic, explainable order: remainder ugnot always
goes to the earliest holders/attendees. Distributions never iterate a map.

## Caller and payment mechanics (gno v1.8.x)

- Every mutating entry point is a crossing function: `func Foo(cur realm, ...)`.
  The caller is `cur.Previous().Address()` after `runtime.AssertOriginCall()`,
  which rejects calls that arrive through an intermediary realm — the pattern
  the official wugnot example uses to prevent cross-realm MITM on payments.
- Deposits arrive through the message **send envelope**: a guest attaches
  exactly the deposit in ugnot to the `MsgCall`. The chain credits the coins
  to the realm account before the realm function runs; the realm verifies the
  envelope with `unsafe.OriginSend()` and records the liability. The realm
  never needs — and never has — the ability to pull coins from a wallet.
- All outbound payments go through a single choke point:

```go
func sendUGNOT(cur realm, to address, amount int64) {
    if amount <= 0 { return }
    b := banker.NewBanker(banker.BankerTypeRealmSend, cur)
    b.SendCoins(cur.Address(), to, chain.NewCoins(chain.NewCoin("ugnot", amount)))
}
```

  A `BankerTypeRealmSend` banker can only send from the realm's own account,
  so no code path can ever move another wallet's funds.
- Time is `time.Now().Unix()` (block time, unix seconds). All public time
  parameters and stored timestamps are unix seconds. The contract never
  trusts a client clock: every window check compares against block time.

## Function inventory

See README.md for the public API table. Internal helpers:

- `attachedUGNOT()` — parse/validate the send envelope (0 or exactly 1 ugnot
  coin).
- `sendUGNOT(cur, to, amount)` — single outbound payment choke point.
- `mustGetEvent(id)` — lookup or descriptive panic.
- `refundOutstanding(cur, ev, holders)` — refund + void pending offers.
- `distributeBond(cur, ev, recipients)` — equal split, remainder to earliest,
  or back to the organizer when there are no recipients.
- `distributeForfeits(cur, ev, total)` — policy switch for forfeited deposits.
- `totalTrackedLiabilities()` — deterministic sum of outstanding deposits +
  unreturned bonds, exposed as `TotalTrackedLiabilities()`.

## Gas considerations

Settlement, cancellation and zero-attendance refunds loop over all active
reservations in one transaction. The caller of `Settle` (permissionless —
typically the organizer, a beneficiary or a relayer, all of whom are
economically incentivized) pays gas proportional to the number of
reservations. Capacity is validated against `capacity * deposit < 2^62` at
creation, which bounds the loop and total liability per event. If very large
events become a product requirement, the smallest viable change is
chunked settlement (a `SettleContinue` that processes N reservations per
call, keeping the same single-settlement flag); it is deliberately not
implemented now to keep settlement atomic.

## What is intentionally NOT in the contract

- No per-guest QR codes (product decision: one shared QR per event).
- No cancellation-for-refund by guests; a guest who cannot attend transfers
  the reservation or forfeits.
- No marketplace, price, or any payment between wallets for reservations.
- No frontend; no deployment during Phase 3 beyond local testing.
