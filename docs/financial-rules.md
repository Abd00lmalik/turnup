# TurnUp — Financial Rules

This document defines every rule that moves or locks money, including the
product interpretations taken where the specification allowed refinement.
Interpretations are marked **[interpretation]** and should be confirmed by the
product owner (they are also listed in handoff.md under "Current blockers").

All amounts are integer ugnot (1 GNOT = 1,000,000 ugnot). All times are unix
seconds compared against block time.

## 1. Accounts and holdings

- Guest deposits are held by the realm account, never by the organizer. The
  organizer's balance only ever changes by paying the bond, receiving
  forfeits (policy ORGANIZER), or receiving their bond back.
- The optional organizer bond is attached to the `CreateEvent` call and held
  separately from guest deposits in the accounting
  (`totalTrackedLiabilities` sums active deposits plus unreturned bonds).
- The realm-wide invariant is: **sum of active deposit liabilities + sum of
  unreturned bonds == realm account ugnot balance** at every point in time
  (exposed as `TotalTrackedLiabilities()` vs the bank balance; verified by
  the test suite after every scenario).

## 2. Reservations

- A reservation is bought by attaching **exactly** the event deposit in ugnot
  to `Reserve`. Any other amount, any other denomination, or multiple coins
  is rejected and (on-chain) the whole transaction rolls back — nothing moves.
- One active reservation per wallet per event. Re-reserving after
  transferring away is allowed (the wallet then holds no reservation).
- Reservations close at `min(capacity reached, ReservationCutoff)`.
- **[interpretation]** The specification requires rejecting "reservations
  after the reservation deadline" but defines no separate reservation
  deadline parameter; the only guest-list deadline in the parameter set is
  the *reservation cancellation cutoff*. The contract therefore uses the
  cancellation cutoff as the reservation deadline: **the guest list is final
  at the cutoff**. This also gives a single, auditable deadline.
- **[interpretation]** Creation validates `ReservationCutoff <= CheckInOpen`.
  Rationale: once check-in can start, the guest list must be frozen; this
  structurally removes the transfer/check-in race where a reservation could
  change hands while guests are already checking in.

## 3. Check-in and refunds

- The organizer turns on the shared QR with `ActivateCheckIn`, allowed only
  inside `[CheckInOpen, EndTime)`. `CheckIn` is rejected outside the window
  regardless of any frontend behaviour.
- A successful `CheckIn` records attendance and **refunds the deposit in the
  same transaction**. A reservation can never be checked in twice.
- The QR itself proves nothing: `CheckIn` requires a valid reservation and
  the current secret (see docs/security.md for the security model and its
  limits).

## 4. No-show distribution (at settlement)

Policies are selected at creation and become immutable with the first
reservation (by construction — there is no setter). For an event that
activated check-in, had at least one attendee, and ended:

- **ATTENDEES**: the total forfeited pool is split equally among wallets
  that checked in. Remainder: the indivisible remainder `r = total % n`
  ugnot is paid one ugnot each to the `r` earliest attendees in check-in
  order. No ugnot is lost or stranded by rounding.
- **ORGANIZER**: the whole pool goes to the organizer.
- **BENEFICIARY**: the whole pool goes to the designated wallet (a valid
  address, required iff the policy is BENEFICIARY).

The organizer bond is returned to the organizer at settlement in all
successful cases.

## 5. Zero-attendance protection

If check-in was activated but nobody checked in before the end:

- every outstanding deposit is refunded,
- the no-show distribution policy is **overridden** (nobody forfeits),
- the bond is returned to the organizer.

This outcome is recorded as `OutcomeCompleted` with zero attendees and is
distinct from organizer failure below (different payout rules, different
recorded outcome).

## 6. Organizer failure

If check-in was **never activated** before the end time:

- every outstanding deposit is refunded,
- the bond is distributed equally among **current reservation holders**,
  with the same remainder rule as above (earliest holders in holder order),
  or returned to the organizer when there are no holders,
- the event records `OutcomeOrganizerFailed`.

**[interpretation]** "Current reservation holders" means wallets holding an
ACTIVE reservation at that moment. A wallet that already checked in holds a
consumed reservation and no outstanding deposit, so it receives no
compensation. A transferred reservation compensates only the receiving
wallet; the original holder retains nothing.

## 7. Cancellation

The organizer may cancel while the status is OPEN or CHECK_IN_ACTIVE and
before the end time. Cancellation settles every payout in the same
transaction:

- every ACTIVE reservation is refunded its deposit (pending transfer offers
  are voided — their reservations are refunded, so acceptance is impossible);
- checked-in guests keep the refunds they already received at check-in and
  receive no further payout **[interpretation — same active-holder rule as
  organizer failure]**;
- the bond is distributed equally among the active holders (earliest-first
  remainder; back to the organizer when there are none);
- no-show distribution never applies to a cancelled event — there are no
  forfeits because every outstanding deposit is refunded.

An organizer can therefore never cancel an event and keep guest deposits,
and can never cancel after the end (the outcome is then determined by
attendance / failure as above).

## 8. Transfers

- Transfers are a two-step offer/accept between the holder and the receiving
  wallet; both steps must happen before the cancellation cutoff while the
  event is open.
- The receiving wallet inherits the reservation and its existing deposit
  liability; **no additional deposit is paid** and the original deposit
  stays locked in the realm.
- The original wallet loses all rights (cannot check in, is not compensated).
- A checked-in reservation cannot be transferred (the offer is void once the
  holder checks in; acceptance is rejected).
- There is deliberately **no sale mechanism**: no price parameter, no
  payment path between wallets, and any off-chain side deals are outside the
  system's blast radius (the deposit liability never changes hands for money).
- A new offer replaces the previous one; `RevokeTransferOffer` lets the
  holder clear it **[addition to the approved rules — flagged in
  handoff.md for confirmation]**. If two holders simultaneously offer to the
  same wallet, acceptance is rejected as ambiguous until a holder revokes.

## 9. Locked event conditions

After the first reservation (`Locked == true`), the following can never
change — the contract has no code path that writes them: deposit amount,
capacity, reservation cutoff, check-in open time, end time, distribution
policy, beneficiary address, bond amount. Descriptive fields (name,
description, location/online details, event time) remain editable until
settlement because they cannot affect financial commitments.

## 10. Settlement

- `Settle` is permissionless and callable by anyone once the end time has
  passed; nobody can hold guest funds hostage.
- Terminal events (`StatusCancelled`, `StatusSettled`) reject every money
  action, including `Settle` itself: no double payout is possible.
- All payouts in a settlement are pushed in the settlement transaction, so
  there are no unclaimed per-wallet claims to track or lose.
