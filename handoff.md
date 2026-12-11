# TurnUp - Agent Handoff Document

This document is the continuity contract between AI agents (and humans)
working on TurnUp. It must be updated with every meaningful file change and
must always describe the actual state of the repository. New agent sessions
must read, in order: `README.md`, this file, then the relevant sources and
tests under `r/turnup/`, and inspect `git status` before changing anything.

---

## Project identity

- **Project name:** TurnUp - decentralized event reservations with refundable
  GNOT deposits.
- **Repository:** https://github.com/Abd00lmalik/turnup (public)
- **Target network:** Gno.land. Deployment target when the time comes:
  **Onyx testnet** (`onyx-1`, RPC `https://rpc.onyx.testnets.gno.land:443`,
  faucet via https://faucet.gno.land). Mainnet `gnoland-1` exists; no
  deployment has been made anywhere - Phase 3 is contract code + local tests
  only, per instructions.
- **Current phase:** Phase 4.12 (transaction reliability + event lifecycle + mobile Profile) - complete. The owner reported five production problems after real-wallet testing: (1) the page went blank exactly when an event reached its scheduled time, (2) transactions (reserve / offer / accept) succeeded on-chain but the app kept showing a loading spinner until a manual refresh, (3) Google Maps suggestions were "not configured", (4) the Profile page was unusable on phones (zoom-out required), (5) general reliability. Root causes found and fixed in the frontend only (realm untouched, no new deployment): a failed background refetch displaced loaded data with a full error page (the blanking); the app discarded Adena's own commit evidence and raced a degraded RPC for confirmation while the wallet request itself was unbounded (the stuck spinners); the Vercel env var for Maps was never set (owner action, documented); the Profile wallet card overflowed at <=430px. Verified: 162 tests green (tsc + vitest + production build), a real-browser responsive matrix (8 pages x 7 widths, zero horizontal overflow), and the reserve journey driven in a real browser with a stubbed Adena (commit evidence: success toast +21ms after approval, modal closes, no stuck spinner; hash-only fallback: resolved against the live degraded Onyx in 0.5-14s).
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
  secret; no physical-presence proof) - `docs/security.md`.
- No external audit yet - required before any mainnet consideration.

## Testing

- **Written:** 53 unit tests (`turnup_test.gno`, `settlement_test.gno`,
  `views_test.gno`) + 3 golden filetests.
- **Executed:** `gno test ./r/...` with gno v1.8.1 - **all pass**
  (`ok ./r/turnup`; 53 unit + 3 filetests, re-run after Phase 4.6), plus
  `gno lint` (clean) and real `gofmt` for tab restoration (note for
  agents: sandbox file editing tooling expands tabs to spaces, and
  `gno fmt` preserves the existing indent character - only the Go
  `gofmt` rewrites to tabs).
- Frontend: 47/47 vitest tests, `tsc -b` + vite production build clean.
- **Onyx live E2E (2026-12-06):** 111/119 script checks passed; corrected
  post-hoc accounting 6/6 wallets; see "Live-network E2E on Onyx" above
  for the full analysis of the 8 script-side failures.
- **Failed tests:** none at delivery.
- **Untested behaviour:** very large settlement loops, hostile mainnet
  load (see `docs/testing.md` gaps). Mainnet deployment remains untested
  by design (external audit required first).
- Local-chain verification (scratch infra, not committed): a gnoland
  devnet (gno v1.8.1, built from the same gno-src tree) ran the realm
  through the full product lifecycle; the final rehearsal passed 75/75
  checks (journeys A–G: creation with bonds/policies, exact-deposit
  reservations, transfers with rights loss, check-in refunds, secret
  rotation, cancellation + bond split, no-show distribution with exact
  remainder splits, organizer-failure payouts, zero-attendance refunds,
  guard rejections, and `TotalTrackedLiabilities() == 0` at the end).
- Test-environment facts worth knowing before writing new tests: fixed
  clock 1234567890, `SkipHeights` = 5s/height, bank resets between test
  functions, `testing.Set*` must be inline, deposits simulated + swept;
  all documented in `docs/testing.md`.

## Current blockers

**None for code.** Push access was re-provisioned (2026-12-08): a new
fine-grained PAT is in the git credential store
(`/home/z/my-project/.git-credentials`, documented location), and local
`git push` works again - the post-commit hook auto-pushes and
`git ls-remote` verifies. **Correction of the record (2026-12-08):** the
previous claim that the Phase 4.7 commit had reached the remote "via
the GitHub-API path as an equivalent commit" was false - `git
ls-remote origin main` showed the remote still at `e285779` (the local
`75fc5ce` had never been pushed). Phase 4.7 + 4.8 are pushed together
from local `main` in this session. Lesson recorded: completion claims
must come from direct verification of the live remote, not from a prior
session's summary.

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

1. Read `README.md`, this file, `web/README.md` and `docs/frontend.md`,
   then run the baselines: `scripts/gno.sh test ./r/...` (realm),
   `cd web && npm run build && npm run test` (frontend) - both green.
2. Product confirmation on the four interpretation items above (or keep
   them as the documented defaults).
3. Watch the live app after the Vercel deploy of the Phase 4.10 commit:
   creation, reservation and the check-in QR journey are fixed and were
   live-verified on Onyx (see "Live-network verification" above). If the
   owner wants a fresh full-journey re-run: `TURNUP_ORG_KEY_FILE=<hex-key-file> node scripts/e2e/onyx-journey.mjs` from the repo root.
4. Keep `handoff.md` updated with every change; the pre-commit hook
   enforces it.

## Git status

- **Latest commits** (newest last - all pushed unless noted):
  - `9c13cf2` - chore: normalize file modes (Phase 3 tip)
  - `5c3e93b` - feat(web): scaffold app with design system (Phase 4B)
  - `be6dac5` - feat(web): landing page (Phase 4C)
  - `33214a4` - feat(web): app experience (Phase 4D)
  - `d02e08b` - feat(web): blockchain integration (Phase 4E)
  - `e82fdfe` - docs: frontend documentation and Phase 4 completion
    (Stage 4F; Phase 4 tip)
  - `f0d5c78` - feat(r/turnup): add read-only discovery views
    AllEventIDs + EventView (Phase 4.5)
  - `0ddf173` - docs(handoff): record pushed Phase 4.5 commit hash and
    remote verification (Phase 4.5 tip, pushed)
  - `deb2fce` - feat(web+realm): frontend live reads through public
    views (Phase 4.6 tip)
  - `7f6d198` - docs(handoff): record Phase 4.6 push and re-provisioned
    git credentials
  - `70b226f` - docs(security): record Phase 5 deployment-readiness
    review (17/17 pass)
  - `0fd82e1` - docs(handoff): record Onyx deployment (realm path, tx
    hash, view verification)
  - `1a84a5f` - fix(web): browser Buffer polyfill for live reads +
    svg-wrapped nav icons (mobile)
  - `ad4452b` - feat(web): Vercel production config (SPA rewrites) +
    deployment docs
  - `e285779` - docs(handoff): record Onyx live E2E results (111/119,
    corrected accounting 6/6) and chain cost learnings (Phase 5 tip,
    remote tip before this session)
  - `75fc5ce` - feat(web): release polish - Adena-first wallet
    connection, responsive landing, micro-interactions, zero em dashes
    (Phase 4.7; found NOT on the remote despite an earlier claim - it
    had never left the sandbox; pushed to origin/main in this session
    together with Phase 4.8)
  - Phase 4.8 tip (`be169ac`, pushed 2026-12-08, verified on the
    remote): fix(web): Adena-only wallet connection, no demo fallback
    + Onyx realm env config
  - Phase 4.9 tip (`70686d4`, pushed, was the remote tip before this
    session's Phase 4.10): fix(web): live-by-default config + landing
    reads the realm from Onyx
  - Phase 4.12 tip (this session): fix(web): evidence-first transaction
    lifecycle (bounded wallet wait + Adena commit evidence), keep-data-on-
    error for chain refreshes, 20s live refetch, lifecycle transition
    tests, Profile mobile fixes - see the File change log above.
  - Phase 4.11 tip (`913f4ec`, pushed 2026-12-11, verified on the
    remote via `git ls-remote`): fix(web): live discovery categories,
    reliability overhaul (batched+bounded chain reads, error states,
    error boundary, wallet connect timeout) + Google Maps places
    autocomplete - see the File change log above for the full list.
    Phase 4.11 shipped as three commits: `49f7904` (the fixes),
    `82b5b00` (bounded RPC timeout that cross-fetch cannot bypass)
    and `913f4ec` (outage-validation handoff record).
  - Phase 4.10 tip (`69c388a`, pushed 2026-12-08, verified on the
    remote via `git ls-remote`): fix(web): real transaction confirmation
    (poll deliver_tx by hash, no infinite loading) + organizer check-in
    QR on the creation success screen + demo mode fully removed (no
    mocks)
- **Branch:** `main` (tracks `origin/main`)
- **Remote:** `origin` = https://github.com/Abd00lmalik/turnup - public.
  Everything through Phase 5 (`e285779`) was already on the remote;
  Phase 4.7 (`75fc5ce`) + 4.8 are pushed from local `main` (2026-12-08)
  after re-provisioning the credential store with a fine-grained PAT.
  Phase 4.11 (`49f7904`..`913f4ec`, fix-work tip) confirmed on the
  remote via `git ls-remote` on 2026-12-11 after re-provisioning a
  fresh fine-grained PAT; authenticated `git push origin main` returns
  `Everything up-to-date`.
- **Uncommitted changes:** none.
- **Push status:** working. The post-commit hook (`.githooks/post-commit`,
  wired via `core.hookspath=.githooks` in `.git/config` - note the
  all-lowercase key; a camelCase `git config --get core.hooksPath` query
  misses it) auto-pushes each commit to `origin` through the
  credential-helper store and writes `.git/PUSH_FAILED` if the push
  fails (recovery: `docs/automation.md`); `scripts/check-uncommitted.sh`
  verifies drift at any time.
  The deployer key for the live E2E scripts is intentionally OUTSIDE the
  repo (sandbox key file referenced via `TURNUP_ORG_KEY_FILE`); never
  commit it.
