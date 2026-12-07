# TurnUp - Testing

## Running the tests

```sh
./scripts/gno.sh test ./r/...    # 53 unit tests + 3 golden filetests
./scripts/gno.sh test . -v      # verbose, from r/turnup
./scripts/gno.sh lint ./r/...
./scripts/gno.sh fmt ./r/...
```

Toolchain: gno v1.8.1 (release binaries from gnolang/gno), with `GNOROOT`
pointing at the matching gno source tree so the bundled standard libraries
resolve (`scripts/gno.sh` wraps this).

## Verified test-environment facts (gno v1.8.1)

These were established empirically during Phase 3 and shape the test suite:

1. **Fixed clock.** The mocked chain starts at unix time 1234567890.
   `testing.SkipHeights(n)` advances block time by 5 seconds per skipped
   height, giving deterministic time control for deadline/window tests.
2. **Realm state persists across test functions** in one `gno test` run, so
   every test creates its own event and uses balance deltas rather than
   absolute balances.
3. **The mocked bank resets between test functions.** Absolute cross-test
   balance assertions are therefore impossible; the accounting invariant is
   asserted in delta form (`expectAcctEq`), comparing the change in tracked
   liabilities to the change in the realm's bank balance. On-chain, the
   absolute equality always holds.
4. **Deposit simulation.** On-chain, a `MsgCall`'s attached Send coins are
   credited to the realm automatically and roll back with a failed
   transaction. In tests, the credit is simulated with an explicit
   `banker.NewBanker(banker.BankerTypeRealmSend, cur).SendCoins(wallet,
   realmAddr, coins)` before the call (the official wugnot filetest pattern),
   and a *failed* paid call must have that simulated credit undone with a
   sweep back to the payer.
5. **testing.Set* must be called inline** in the test function body before
   every simulated action. Calls from helper functions do not update the test
   frame's realm handle (verified by probing), and realm parameters must not
   be passed through plain helper calls. Every wallet action in the suite is
   therefore written out inline.
6. **`revive`** catches panics that cross a realm boundary - used by
   `mustPanic` for guard tests. Caught panics do **not** roll back realm
   state in the test environment, which mirrors the contract's
   guards-before-mutations discipline: a rejected call must have touched
   nothing.
7. **Filetests** (`*_filetest.gno` in `filetests/`) run each file against a
   fresh realm state and compare golden output. Three are included: two
   prove the full payment loops with printed balances, one proves the
   read-only views (including the empty `AllEventIDs` case, which is only
   observable on fresh state - realm state persists across unit test
   functions, so the unit view tests assert against a captured baseline
   instead: strictly ascending, prefix unchanged, new IDs appended).

## Test matrix (specification requirement → tests)

### Event creation
- Valid event creation → `TestCreateEventValid`, `TestCreateEventWithBond`
- Invalid deposit → `TestCreateEventInvalidDeposit`
- Zero capacity → `TestCreateEventZeroCapacity`
- Invalid time configuration → `TestCreateEventInvalidTimes`
- Optional zero organizer bond → `TestCreateEventValid` (no-bond), filetests
- Invalid policy / beneficiary combination → `TestCreateEventInvalidPolicy`
- Invalid descriptive details → `TestCreateEventInvalidDetails`
- Bad bond denomination / multi-coin attachment → `TestCreateEventRejectsBadBond`
- Secret too short → `TestCreateEventSecretTooShort`

### Reservations
- Successful reservation (balances, liability, lock) → `TestReserveSuccess`
- Insufficient GNOT → `TestReserveInsufficientCoins`
- Excess GNOT → `TestReserveExcessCoins`
- Wrong denomination → `TestReserveWrongDenom`
- Full event → `TestReserveFullEvent`
- Duplicate wallet reservation → `TestReserveDuplicateWallet`
- Reservation after deadline → `TestReserveAfterCutoff`
- Reservation on cancelled/settled events → `TestReserveOnClosedEvents`
- Locked financial fields / editable descriptive fields → `TestEventLockedAfterFirstReservation`

### Check-in
- Successful check-in with deposit refund → `TestCheckInSuccessAndRefund`
- Check-in before activation → `TestCheckInBeforeActivationRejected`
- Wrong or empty secret → `TestCheckInWrongSecretRejected`
- Unauthorized wallet (no reservation) → `TestCheckInNoReservationRejected`
- Duplicate check-in → `TestCheckInDuplicateRejected`
- Check-in after event end → `TestCheckInAfterEndRejected`
- Activation guards (timing, authority, state) → `TestActivateCheckInGuards`
- Secret rotation revokes old QR → `TestRotateCheckInSecretRevokesOld`

### Transfers
- Successful two-step transfer → `TestTransferSuccess` (also: receiver
  checks in, original holder cannot)
- Deposit liability preservation / no extra deposit → `TestTransferSuccess`
- Rejection of unauthorized transfer → `TestTransferUnauthorized`
- Transfer after cancellation cutoff → `TestTransferAfterCutoffRejected`
- Transfer of a checked-in reservation → `TestTransferCheckedInReservationRejected`
- Self/existing-holder/invalid-address offers, offer replacement, revocation,
  ambiguity of multiple offers → `TestTransferEdgeCases`

### No-show distribution
- Distribution to attendees with rounding remainder → `TestDistributionAttendeesRounding`
- Distribution to organizer → `TestDistributionToOrganizer`
- Distribution to beneficiary → `TestDistributionToBeneficiary`
- No-show accounting / zero-attendance refund override → `TestZeroAttendanceOverride`

### Organizer bonds
- Zero bond → `TestZeroBondOrganizerFailure`, `TestCreateEventValid`
- Successful event and bond return → `TestBondReturnedOnCompletedEvent`
- Organizer cancellation (bond split) → `TestCancelBondSplit`
- Failure to activate check-in (bond split with remainder) → `TestOrganizerFailureBondSplit`
- Equal distribution among current reservation holders incl. transfers →
  `TestOrganizerFailureTransferCompensation`
- No holders (bond back to organizer) → `TestOrganizerFailureNoHolders`
- No double compensation → `TestSettleGuards` (settle after cancel rejected,
  double settle rejected)

### Settlement
- Successful settlement → all distribution tests + `TestLifecycleFullJourney`
- Duplicate settlement rejection → `TestSettleGuards`
- Invalid state transitions → `TestSettleGuards`, `TestCancelAfterEndRejected`,
  `TestReserveOnClosedEvents`, `TestActivateCheckInGuards`
- Outstanding liabilities fully paid (realm balance and tracked liabilities
  return to baseline) → `TestLifecycleFullJourney`, `expectAcctEq` checks
  throughout; unclaimed payouts cannot exist by construction (all payouts
  are pushed in the settlement transaction)

### Read-only views (Phases 4.5 + 4.6)
- AllEventIDs - no events (fresh state, empty non-nil slice) →
  `views_filetest.gno`
- AllEventIDs - one event, then multiple events → `views_filetest.gno`,
  `TestAllEventIDsListsNewEventsAscending`
- AllEventIDs - deterministic ascending ordering (strictly ascending,
  prefix stable, new IDs appended in creation order) →
  `TestAllEventIDsListsNewEventsAscending`
- AllEventIDs - IDs remain listed across reservations, cancellations and
  settlements → `TestAllEventIDsStableAcrossOperations`, `views_filetest.gno`
- EventView - valid ID, every display field → `TestEventViewDisplayFields`
- EventView - unknown ID returns the zero value (ID == 0) →
  `TestEventViewUnknownEventID`, `views_filetest.gno`
- EventView - status, outcome and reservation/attendee counts across the
  lifecycle (open → reserved → check-in active → settled) →
  `TestEventViewLifecycleCounts`, `views_filetest.gno`
- EventView - no check-in secret in any string field →
  `TestEventViewExposesNoCheckInSecret`
- ReservationView - every field across the reservation lifecycle (none →
  active + offer → checked in, offer voided, historical deposit kept) →
  `TestReservationViewLifecycleFields`
- ReservationView - unknown event and wallet-less reservations return the
  zero value; agreement with ReservationState and HeldDeposit →
  `TestReservationViewUnknownEventAndHolders`
- ReservationView - fresh-state reads at every lifecycle stage →
  `views_filetest.gno`
- All views - repeated calls return identical data and move no funds
  (read-only) → `TestEventViewsDoNotChangeState`,
  `TestReservationViewLifecycleFields`

### Frontend view decoding (Phase 4.6)
- Positional struct decoding (`V.Fields`) against the vm/qeval_json amino
  shapes, including address fields and zero-value N-omission →
  `web/src/lib/gno/views.test.ts`
- EventView field order → display model; ID == 0 maps to not-found →
  `views.test.ts`
- ReservationView field order → display model; State == 0 maps to null;
  HeldDeposit display semantics → `views.test.ts`
- Live read layer against a real local gnoland node (discovery, detail,
  wallet reads, QR, unknown ids) - exercised during development with the
  local-chain harness (see handoff.md); the committed suite pins the
  decoders pure.

### Golden filetests
- `deposit_checkin_refund_filetest.gno` - bond, deposit, activation,
  check-in refund with printed balances at every step
- `noshow_settlement_filetest.gno` - no-show forfeiture to the organizer,
  bond return, liabilities back to zero
- `views_filetest.gno` - the read-only views on fresh state: empty
  `AllEventIDs`, single then multiple ascending IDs, `EventView` across the
  full lifecycle, called exactly as the frontend calls them through
  `vm/qeval`

## Not covered by automated tests (honest gaps)

- On-chain deployment and gas cost of a real transaction (requires a live
  testnet run; documented as a Phase 4 deployment task).
- Extremely large event settlement loops (bounded by creation validation;
  chunked settlement is a documented future option if needed).
- Concurrent mainnet-grade load behaviour (no such load exists on the local
  mocked chain).
