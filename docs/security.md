# TurnUp — Security Model and Known Limitations

## Accounting invariants (all enforced by code and tested)

1. **Every active reservation has exactly one associated deposit liability.**
   A reservation is created only together with a verified deposit envelope,
   and the stored `DepositAmount` never changes.
2. **A deposit is refunded at most once.** Reservation states move
   `ResActive → {CheckedIn, Refunded, Forfeited}` and terminal reservation
   states reject every further transition, including check-in.
3. **A reservation is checked in at most once** — the same state machine.
4. **A reservation has only one current owner.** The holder map holds the
   unique key; transfers move it atomically; the receiver must not already
   hold one.
5. **Transfers cannot create additional deposit claims.** The deposit amount
   is a property of the reservation, never of the holder; transfers change
   only the holder.
6. **Bonds are never confused with deposits.** They are recorded and summed
   separately in the liability accounting.
7. **No-show distributions never exceed forfeited deposits.** The
   distribution total is exactly the sum of forfeited amounts; the split is
   computed from that sum.
8. **Bond distributions never exceed the available bond.** The bond amount is
   fixed at creation and distributed at most once.
9. **Terminal events never distribute again.** `StatusCancelled` and
   `StatusSettled` reject all money paths; both are written only after the
   final payout in the same transaction.
10. **No unauthorized withdrawals.** All outbound funds flow through
    `sendUGNOT`, whose banker can only send from the realm's own account;
    every entry point re-derives the caller and checks state.
11. **The organizer cannot withdraw locked guest deposits.** There is no
    organizer withdrawal path at all; deposits move only via check-in refund,
    cancellation/failure/zero-attendance refunds, or no-show distribution.
12. **All fund movements follow valid event states.** Every state check is a
    precondition guard before any mutation (see "Guard ordering" below).

The umbrella invariant: `TotalTrackedLiabilities() == realm ugnot balance`
at all times. The test suite verifies it after every scenario.

## Caller and execution security (Gno-native)

- **Cross-realm MITM**: every mutating entry point calls
  `runtime.AssertOriginCall()`. An intermediary realm cannot call
  `Reserve`/`CheckIn`/... on behalf of a user; the caller is always the
  signing wallet. This follows the official wugnot example's anti-MITM
  pattern.
- **Reentrancy**: Gno has no callback hooks during a banker transfer — the
  banker is a native operation, not a realm call into attacker code. A panic
  anywhere aborts the whole transaction on-chain, rolling back state *and*
  coins together. The classic EVM reentrancy surface does not exist here;
  the equivalent Gno risks are cross-realm calls (closed by
  `AssertOriginCall`) and capability leakage (none exist: no banker is ever
  stored or passed out of the realm; each `NewBanker` is created fresh inside
  the realm's own call frame).
- **Guard ordering**: every entry point runs *all* guards before the first
  state mutation. This is the discipline that makes even a hypothetical
  partial-failure irrelevant on-chain (the transaction would roll back
  atomically) and keeps the test environment (which does not roll back
  caught panics — see docs/testing.md) honest about expectations.
- **Integer safety**: amounts are int64 ugnot. Creation rejects
  `capacity * deposit >= 2^62`, bounding every per-event sum. The `chain`
  coin arithmetic used elsewhere panics on overflow rather than wrapping.
  Zero-value sends are skipped (dust distributions never attempt an
  invalid 0-coin send).
- **Zero-value deposits** are rejected at creation (`deposit > 0`).
- **Duplicate event identifiers** are impossible (monotonic `nextEventID`).
- **Failed transfers**: banker sends panic on failure, aborting the whole
  transaction; there is no silent partial payment path.

## Shared-QR check-in — security model and honest limits

Design: one shared QR per event, containing `eventID + secret`. The secret is
chosen by the organizer at creation (min 8 chars; the client should generate
high entropy), and only becomes usable when the organizer activates check-in;
`RotateCheckInSecret` revokes it. The contract enforces the window
`[CheckInOpen, EndTime)` regardless of any frontend.

What this actually defends:

- A wallet **without a reservation** can never check in, even with the QR
  (tested).
- Before activation and after the end, nobody can check in, even with the
  secret (tested).
- After rotation, the old secret stops working immediately (tested).

What this cannot defend — stated plainly, as required by the specification:

- **The QR is a shared bearer token.** Anyone who photographs or forwards it
  holds the same authorization. A no-show reservation holder who obtains the
  secret from a friend at the venue can check in remotely.
- **Realm state is public on Gno.** The secret is readable by anyone who
  queries the realm, exactly like a photograph. The secret is therefore a
  *coarse gate* — it stops bystanders without reservations and time-shifts —
  not proof of physical presence.
- A **static QR never proves physical presence.** TurnUp's on-chain
  guarantee is: only reservation holders, only during the activated window,
  at most once each, get their deposits back.

Mitigation available to organizers: rotate the secret (a new QR is displayed;
the old one dies), which bounds the leak window. Stronger physical-presence
proofs (per-guest one-time codes derived from the shared secret,
location-bound signatures, hardware attestations) are out of scope for
Phase 3 and would be application-layer additions, not contract changes; the
contract deliberately keeps the simple, auditable shared-secret model.

## Front-running and race conditions

- Gno transactions in a block execute sequentially and deterministically;
  there is no concurrent execution inside a block. Capacity, duplicate
  reservations and cutoff checks therefore cannot be raced within a block.
- Mempool front-running: reservations are first-come-first-served by
  transaction order, which is the product's intended semantics. An attacker
  front-running a transfer *accept* gains nothing — acceptance is keyed to
  the receiving wallet.
- Transfer/check-in race: structurally removed by validating
  `ReservationCutoff <= CheckInOpen` at creation (transfers close before
  check-in can open). A pending offer is void if the holder checks in first.
- Multiple simultaneous offers to the same wallet are rejected on acceptance
  as ambiguous (a holder must revoke one first).

## Address validation

`validAddress` performs a format check: `g1` + 38 lowercase bech32 characters.
Full bech32 checksum validation is not exposed to Gno realms by the standard
library, so a syntactically-well-formed but checksum-invalid address cannot
be distinguished on-chain. Impact is limited to misdirected compensation in
the BENEFICIARY policy or a wasted transfer offer (bank sends to an
unspendable address would strand funds — the organizer should double-check
the beneficiary; the wallet UI derives valid bech32 addresses in practice).
Documented as a known limitation; the smallest viable native improvement
would be a stdlib bech32 checksum helper.

## Gas and storage notes

- Settlement/cancellation/zero-attendance payouts loop over all active
  reservations in one transaction (see docs/architecture.md). Capacity is
  bounded by `capacity * deposit < 2^62`; organizers should pick realistic
  capacities until chunked settlement is ever needed.
- Storage costs are paid as a deposit by transaction signers per
  gno.land rules; nothing in the realm can avoid them.

## Outstanding security reviews

- No external audit has been performed. The contract handles testnet-grade
  value today; a professional review is required before any mainnet
  consideration.
- Items awaiting product confirmation are listed in handoff.md
  ("Current blockers"); none of them changes the money paths.
