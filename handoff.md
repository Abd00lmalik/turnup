# TurnUp — Agent Handoff Document

This document is the continuity contract between AI agents (and humans)
working on TurnUp. It must be updated with every meaningful file change and
must always describe the actual state of the repository. New agent sessions
must read, in order: `README.md`, this file, then the relevant sources and
tests under `r/turnup/`, and inspect `git status` before changing anything.

---

## Project identity

- **Project name:** TurnUp — decentralized event reservations with refundable
  GNOT deposits.
- **Repository:** https://github.com/Abd00lmalik/turnup (public)
- **Target network:** Gno.land. Deployment target when the time comes:
  **Onyx testnet** (`onyx-1`, RPC `https://rpc.onyx.testnets.gno.land:443`,
  faucet via https://faucet.gno.land). Mainnet `gnoland-1` exists; no
  deployment has been made anywhere — Phase 3 is contract code + local tests
  only, per instructions.
- **Current phase:** Phase 3 (smart contract layer) — **complete**. Phase 4
  (frontend) is intentionally not started.

## Current status

**Completed and verified (gno v1.8.1, all tests green):**

- Single realm `gno.land/r/turnup` (package `turnup`) implementing the full
  product: event creation with locked financial parameters, exact-deposit
  reservations, shared-QR check-in with activation window and secret
  rotation, two-step reservation transfers, three no-show distribution
  policies with explicit rounding, optional organizer bonds, zero-attendance
  protection, organizer-failure handling, cancellation and permissionless
  settlement.
- Native payment mechanics: deposits arrive through the MsgCall send
  envelope; refunds/distributions go through a single
  `BankerTypeRealmSend` choke point. Verified against the official wugnot
  example pattern and exercised by 44 unit tests + 2 golden filetests.
- Repository scaffolding, documentation set, git hooks workflow.

**In progress:** nothing.

**Unimplemented (on purpose):** frontend, deployment to any network,
chunked settlement for very large events (documented option only).

**Delivery blocker (not a code issue):** the GitHub plugin authorization
used during Phase 3 cannot create repositories (403 "Resource not
accessible by integration"). The `turnup` repository under Abd00lmalik must
be created manually on github.com (public, empty — no README/license
initialization) before the first push; everything else is ready. All local
commits are prepared and verified.

## File change log

| Date (UTC) | File | Change | Why |
|---|---|---|---|
| 2026-12-05 | `r/turnup/gnomod.toml` | module `gno.land/r/turnup`, gno 0.9 | realm module init |
| 2026-12-05 | `gnowork.toml` | workspace root | local import resolution for tests |
| 2026-12-05 | `r/turnup/types.gno` | statuses, policies, Event/Reservation structs, address validation | core state model |
| 2026-12-05 | `r/turnup/state.gno` | realm state, time/banker helpers, liability accounting | single payment choke point |
| 2026-12-05 | `r/turnup/events.gno` | CreateEvent, UpdateEventDetails, ActivateCheckIn, RotateCheckInSecret, CancelEvent, distributeBond | event lifecycle |
| 2026-12-05 | `r/turnup/reservations.gno` | Reserve, OfferTransfer, RevokeTransferOffer, AcceptTransfer | reservation + transfer rules |
| 2026-12-05 | `r/turnup/checkin.gno` | CheckIn with immediate refund | attendance + refund |
| 2026-12-05 | `r/turnup/settlement.gno` | Settle, refundOutstanding, distributeForfeits | terminal payout logic |
| 2026-12-05 | `r/turnup/views.gno` | read-only views + Render | safe introspection |
| 2026-12-05 | `r/turnup/turnup_test.gno` | creation/reservation unit tests | spec test matrix part 1 |
| 2026-12-05 | `r/turnup/settlement_test.gno` | check-in/transfer/distribution/bond/settlement tests | spec test matrix part 2 |
| 2026-12-05 | `r/turnup/filetests/*.gno` | two golden payment-loop filetests | end-to-end payment proof |
| 2026-12-05 | `README.md`, `docs/*.md` | full documentation set | Phase 3E deliverable |
| 2026-12-05 | `.githooks/`, `scripts/` | pre/post-commit hooks, drift checker, toolchain wrapper | required automation |
| 2026-12-05 | `LICENSE`, `.gitignore` | MIT + hygiene | repo initialization |

Commit hashes for the initial pushes are recorded under "Git status" below
and should be appended here by future changes. This change adds the realm
implementation sources (commit 2 of the Phase 3 push series). This change
adds the creation and reservation unit tests (commit 3). This change adds
the settlement/bond/transfer suite and the golden payment-loop filetests
(commit 4).

## Architecture

- **One realm** (`gno.land/r/turnup`, package `turnup`) manages all events.
  Rationale: single global accounting invariant, one deploy, no factory
  indirection on the payment path. Full write-up: `docs/architecture.md`.
- Entry points are crossing functions (`cur realm` first param) guarded by
  `runtime.AssertOriginCall()`; caller = `cur.Previous().Address()`.
- Deposits: MsgCall send envelope (`unsafe.OriginSend()`), credited to the
  realm by the chain, exact amount enforced. Outbound: `sendUGNOT` via
  `banker.NewBanker(banker.BankerTypeRealmSend, cur)` only.
- State: `events map[uint64]*Event`, `nextEventID`, `organizerIndex`; per
  event: reservations map + `HolderOrder` slice (deterministic splits) +
  `Attendees` slice (check-in order).
- Time: `time.Now().Unix()` (unix seconds) for every window check.
- Lifecycle: `StatusOpen → StatusCheckInActive → StatusSettled` and
  `→ StatusCancelled`; outcomes `OutcomeCompleted / OutcomeOrganizerFailed /
  OutcomeCancelled` record the terminal branch (zero attendance =
  Completed with no attendees). Full transition table:
  `docs/lifecycle.md`.

## Financial rules

Summarized; the authoritative text with all interpretations is
`docs/financial-rules.md`.

- Deposit accounting: one liability per active reservation; realm balance ==
  tracked liabilities (tested invariant, delta form in tests).
- Refund conditions: at check-in; on cancellation; on organizer failure; on
  zero attendance.
- Bond accounting: attached at creation; returned on success and zero
  attendance; split equally among active reservation holders on
  cancellation and organizer failure (remainder ugnot to earliest holders;
  transfers compensate the receiving wallet only).
- No-show distributions: ATTENDEES (equal split, remainder to earliest
  attendees), ORGANIZER, BENEFICIARY; policy immutable after first
  reservation by construction.
- Transfers: offer/accept before cutoff on open events; no payment path;
  checked-in reservations cannot transfer.
- Settlement: permissionless after end time; terminal events can never pay
  out again.

## Security

- All 12 accounting invariants enforced and tested; umbrella invariant
  `TotalTrackedLiabilities() == realm balance`.
- Guard-before-mutation discipline in every entry point.
- Shared-QR model with honest limitations (public realm state; bearer
  secret; no physical-presence proof) — `docs/security.md`.
- No external audit yet — required before any mainnet consideration.

## Testing

- **Written:** 44 unit tests (`turnup_test.gno`, `settlement_test.gno`) + 2
  golden filetests.
- **Executed:** `gno test ./r/...` with gno v1.8.1 — **all pass**
  (`ok ./r/turnup`), plus `gno lint` (clean) and `gno fmt`.
- **Failed tests:** none at delivery.
- **Untested behaviour:** live-network deployment/gas, very large
  settlement loops, hostile mainnet load (see `docs/testing.md` gaps).
- Test-environment facts worth knowing before writing new tests: fixed
  clock 1234567890, `SkipHeights` = 5s/height, bank resets between test
  functions, `testing.Set*` must be inline, deposits simulated + swept —
  all documented in `docs/testing.md`.

## Current blockers

**Repository creation permission (delivery blocker):** the GitHub plugin
authorization cannot create repositories (403 "Resource not accessible by
integration"); the user must create `Abd00lmalik/turnup` manually on
github.com (public, empty) — after that, the prepared commits can be pushed
and this document updated with the commit hashes.

Items awaiting **product confirmation** (finance-adjacent interpretations;
all documented in `docs/financial-rules.md`):

1. Reservation deadline == the reservation cancellation cutoff (the spec
   has no separate deadline parameter).
2. `ReservationCutoff <= CheckInOpen` is enforced at creation (guest list
   freezes before check-in opens).
3. Bond compensation on cancel/organizer-failure goes to wallets holding
   ACTIVE reservations only; checked-in wallets (already refunded) get no
   share.
4. `RevokeTransferOffer` exists as a minimal offer-hygiene addition to the
   approved rules.

Technical limitations (documented, not blocking): no bech32 checksum
validation available to realms; settlement loops bounded by capacity;
shared QR cannot prove physical presence.

## Next actions (for the next agent)

1. Read `README.md`, this file, `docs/`, then the realm sources in
   `r/turnup/`. Run `scripts/check-uncommitted.sh` and
   `scripts/gno.sh test ./r/...` to confirm the baseline (should be green).
2. Resolve the delivery blocker if still present: create the public empty
   repository `Abd00lmalik/turnup` on github.com, then push the local
   commits (or re-push via the GitHub API) and record the commit hashes
   here.
3. Await product confirmation on the four interpretation items above;
   adjust `docs/financial-rules.md` + code if any is rejected (each is
   isolated and small).
4. Phase 4 (frontend) may begin: the contract API is in `README.md`; the
   QR payload format is `turnup://checkin/<eventID>/<secret>` from
   `GetEventQR`. Do not change product mechanics without approval.
5. Before any deployment: professional security review, then deploy to
   Onyx per `README.md` ("Deployment prerequisites") and record the real
   realm path here.
6. Keep `handoff.md` updated with every change; the pre-commit hook
   enforces it.

## Git status

- **Latest commits** (initial Phase 3 series, newest last):
  - `chore: initialize TurnUp repository structure`
  - `feat(r/turnup): implement event reservation realm`
  - `test(r/turnup): add creation and reservation unit tests`
  - `test(r/turnup): add settlement, distribution, bond and transfer tests`
  - Hashes: to be recorded at push time — the GitHub plugin could not
    create the repository during Phase 3 (see Current blockers); once
    `Abd00lmalik/turnup` exists, push and list
    https://github.com/Abd00lmalik/turnup/commits/main.
- **Branch:** `main`
- **Remote:** `origin` = https://github.com/Abd00lmalik/turnup (to be
  configured after the repository exists)
- **Uncommitted changes:** none at delivery time.
- **Push status:** local commits prepared and verified; not yet pushed —
  blocked on manual repository creation. Run
  `scripts/check-uncommitted.sh` to verify drift at any time.
