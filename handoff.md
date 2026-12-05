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
- **Current phase:** Phase 4.5 (read-only discovery views) — **complete**.
  Phase 4 (frontend, stages 4A–4F) and Phase 3 (smart contract layer)
  remain frozen: Phase 4.5 added exactly two read-only views
  (`AllEventIDs()`, `EventView(eventID)`) plus their tests and
  documentation. No mutating entry point, financial rule, lifecycle state
  or existing test was touched.

## Current status

**Completed and verified (gno v1.8.1, all tests green):**

- Single realm `gno.land/r/turnup` (package `turnup`) implementing the full
  product: event creation with locked financial parameters, exact-deposit
  reservations, shared-QR check-in with activation window and secret
  rotation, two-step reservation transfers, three no-show distribution
  policies with explicit rounding, optional organizer bonds, zero-attendance
  protection, organizer-failure handling, cancellation and permissionless
  settlement.
- Read-only discovery views (Phase 4.5): `AllEventIDs() []uint64` — every
  existing event ID in ascending creation order, empty non-nil slice when
  none — and `EventView(eventID) EventViewData` — the display-safe
  snapshot (identity, descriptive fields, locked financial/schedule
  parameters, lifecycle state, reservation/attendee counts, organizer).
  Unknown IDs return the zero value (`ID == 0`); no check-in secret,
  transfer-offer state, holder lists or internal references are ever
  exposed; amounts stay in ugnot exactly as stored. The struct's field
  order matches the frontend's positional read contract (see
  docs/frontend.md).
- Native payment mechanics: deposits arrive through the MsgCall send
  envelope; refunds/distributions go through a single
  `BankerTypeRealmSend` choke point. Verified against the official wugnot
  example pattern and exercised by the full realm test suite
  (51 unit tests + 3 golden filetests).
- Repository scaffolding, documentation set, git hooks workflow.

**In progress:** nothing. Phase 4 (frontend) is complete across all
stages: 4A survey + integration verification, 4B design system, 4C
landing page, 4D app experience, 4E blockchain integration, 4F
validation + documentation. Five commits on `main`, pushed and verified
on the remote (see "Git status"); all checks green: tsc clean, vite
production build, 43/43 vitest unit tests, 21/21 WCAG AA contrast pairs,
realm tests re-verified untouched, visual QA on mobile + desktop
viewports, demo lifecycle exercised end-to-end (create → reserve →
activate → check in → refunded). Phase 4.5 is also complete: 51 realm
unit tests + 3 filetests green (`gno test ./r/...`), `gno lint` clean,
docs updated; the frontend switch to the new views is documented in
docs/frontend.md and intentionally deferred (contract-only phase).

**Unimplemented (on purpose):** realm deployment to any network (needs a
security review first), organizer detail-edit screen
(`UpdateEventDetails` is wired into the tx layer but has no UI yet —
reserved for a future phase), chunked settlement for very large events
(documented option only).

**Git note (2026-12-05, resolved):** the sandbox git credential store
(`/home/z/my-project/.git-credentials`) was lost to a sandbox recycle
and is now re-provisioned with a rotated fine-grained PAT, stored under
the same rules as before (mode 0600, outside every git repository,
gitignored at the project root, referenced only through the repo-local
`credential.helper`; the token value appears nowhere in this repository,
in terminal logs, or in this document). The five Phase 4 commits were
pushed and verified on the remote (`9c13cf2..e82fdfe` fast-forward);
post-commit pushes are working again.

**Delivery (resolved 2026-12-05):** the public repository
`Abd00lmalik/turnup` exists and the full Phase 3 history has been pushed to
`origin/main` (see "Git status"). The earlier blocker (plugin could not
create repositories) was worked around with a fine-grained PAT owned by
the account holder, stored only in the sandbox git credential store
(`/home/z/my-project/.git-credentials`, mode 0600, outside every git
repository, gitignored at the project root, referenced through the
repo-local `credential.helper`; the token value appears nowhere in this
repository, in terminal logs, or in this document).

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

Commit hashes are recorded under "Git status" below and should be appended
here by future changes.
| 2026-12-05 | `handoff.md` | recorded pushed hashes, auth setup (no secret
material), removed delivery blocker | repository created + Phase 3 pushed
to origin/main |
| 2026-12-05 | tracked file modes | hooks and scripts executable (0755),
`handoff.md` back to 0644 | sane fresh-clone checkout; hooks run without
manual chmod |
| 2026-12-05 | `web/` (Phase 4B) | Vite + React 19 + TS SPA scaffold:
package/tsconfig/vite configs, `.env.example`, design tokens
(`src/styles/tokens.css`, Tailwind v4 `@theme`), base styles with
reduced-motion contract, 7-variant SVG logo pack
(`src/assets/logo/` + `public/favicon.svg`) + inline `design/Logo.tsx`,
UI primitives (Button, Input, Textarea, Card, Badge, StatusBadge,
EmptyState, Skeleton, Modal, Toast, Tabs, Spinner), domain constants
mirroring `r/turnup/types.gno`, display formatting helpers,
`/design` style guide, WCAG contrast checker | Phase 4B: brand &
design system foundation; contract-facing constants kept in one place |
| 2026-12-05 | `web/` (Phase 4C) | landing page: header, hero + canvas
animation (reduced-motion aware), HowItWorks, Features, EventPreview
(labeled demo data), Organizers, Footer, `Reveal` scroll animations,
shared `EventCard`, display models (`lib/types.ts`), demo dataset
(`lib/demo/events.ts`, clearly marked) | Phase 4C: public landing
experience |
| 2026-12-05 | `web/` (Phase 4D) | app experience: AppShell (bottom tab
bar + top nav, role adaptive), HomePage, ExplorePage, MySpotsPage,
DashboardPage (guest + organizer tabs, StatCard), EventDetailPage
(reserve/transfer modals), ManageEventPage (activate/QR/rotate/cancel/
settle), CreateEventPage (3-step wizard, contract-mirror validation),
ProfilePage, ScanPage (jsQR camera + manual entry), demo store with
realm-mirroring guards (lib/demo/store.ts), data hooks + mutation hooks
(mode-branching, demo wired, live stubbed for 4E), session persistence | Phase 4D: complete app experience on demo data |
| 2026-12-05 | `web/` (Phase 4E) | live blockchain layer:
`lib/gno/client.ts` (singleton RPC provider), `lib/gno/views.ts`
(live reads — public views + documented qeval state expressions,
Render("") table parse, per-event single-expression reads,
wallet reservation reads, incoming-offer detection, GetEventQR),
`lib/gno/tx.ts` (all 12 realm entry points as /vm.m_call builders,
secret generation), `lib/wallet/adena.ts` (Adena adapter: establish,
account, chain check, DoContract, code→message mapping, tx hash
extraction), confirmation gate + mode-branching in data/mutation hooks,
QR + incoming-offer hooks, 43 unit tests (store guards vs realm rules,
QR parse, format, Render/event parse) | Phase 4E: real chain + wallet
integration behind the same UI; demo default until deployment |
| 2026-12-05 | `r/turnup/types.gno` | `EventViewData`: exported
display-safe view struct (plain values; ugnot as stored; field order =
the frontend's positional read contract) | Phase 4.5: typed return
for `EventView` |
| 2026-12-05 | `r/turnup/views.gno` | `AllEventIDs()` (ascending
creation order, empty slice when none) + `EventView(eventID)` (zero
value for unknown IDs); header comment now covers fresh value structs |
Phase 4.5: the read-only discovery views requested in docs/frontend.md |
| 2026-12-05 | `r/turnup/views_test.gno` | 7 unit tests: ordering,
stability across reserve/cancel/settle, all display fields, lifecycle
counts, unknown ID, secret non-exposure, read-only-ness | Phase 4.5
test matrix |
| 2026-12-05 | `r/turnup/filetests/views_filetest.gno` | golden
filetest on fresh state: empty ID list, one then two ascending IDs,
`EventView` across the full lifecycle | fresh-state cases are
impossible in unit tests (realm state persists across test functions) |
| 2026-12-05 | `docs/frontend.md`, `web/README.md`, `docs/testing.md`,
`README.md` | views delivered + proposed minimal frontend switch (not
applied); test matrix and counts updated (51 unit + 3 filetests) |
Phase 4.5 documentation |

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

- **Written:** 51 unit tests (`turnup_test.gno`, `settlement_test.gno`,
  `views_test.gno`) + 3 golden filetests.
- **Executed:** `gno test ./r/...` with gno v1.8.1 — **all pass**
  (`ok ./r/turnup`; 51 unit + 3 filetests, re-run after Phase 4.5), plus
  `gno lint` (clean) and `gno fmt -w` (note for agents: sandbox file
  editing tooling expands tabs to spaces — rewritten `.gno` files need
  `gno fmt -w` to restore gofmt-style tabs before committing).
- **Failed tests:** none at delivery.
- **Untested behaviour:** live-network deployment/gas, very large
  settlement loops, hostile mainnet load (see `docs/testing.md` gaps).
- Test-environment facts worth knowing before writing new tests: fixed
  clock 1234567890, `SkipHeights` = 5s/height, bank resets between test
  functions, `testing.Set*` must be inline, deposits simulated + swept —
  all documented in `docs/testing.md`.

## Current blockers

**Push access: resolved (2026-12-05).** The rotated fine-grained PAT was
re-provisioned into the sandbox credential store (per docs/automation.md
storage rules — no secret material exists in this repository) and the
five Phase 4 commits were pushed and verified on the remote
(`9c13cf2..e82fdfe`). No blocker currently stands; the Phase 4.5 commit
rides the same working setup.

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
   `cd web && npm run build && npm run test` (frontend) — both green.
2. Frontend switch to the delivered views (approved; documented in
   docs/frontend.md, "Read-only discovery views"): replace the
   `Render("")` table parse with `evalArray("AllEventIDs()")`, add the
   small `evalStruct` helper for `EventView(<id>)` (positional decode via
   `decodeTypedValue`), treat `ID == 0` as not-found, then delete the
   qeval state-expression fallbacks in `web/src/lib/gno/views.ts`.
   Re-run the frontend suite (`web/src/lib/gno/views.test.ts` pins the
   current parsers, so update it in the same change).
3. Await product confirmation on the four interpretation items above;
   adjust `docs/financial-rules.md` + code if any is rejected (each is
   isolated and small).
4. Before any deployment: professional security review, then deploy to
   Onyx per `README.md` ("Deployment prerequisites"), record the realm
   path here, and set `web/.env` `VITE_REALM_PATH` to activate live mode.
5. Keep `handoff.md` updated with every change; the pre-commit hook
   enforces it.

## Git status

- **Latest commits** (newest last — all pushed unless noted):
  - `9c13cf2` — chore: normalize file modes (Phase 3 tip)
  - `5c3e93b` — feat(web): scaffold app with design system (Phase 4B)
  - `be6dac5` — feat(web): landing page (Phase 4C)
  - `33214a4` — feat(web): app experience (Phase 4D)
  - `d02e08b` — feat(web): blockchain integration (Phase 4E)
  - `e82fdfe` — docs: frontend documentation and Phase 4 completion
    (Stage 4F; Phase 4 tip — pushed and verified on the remote
    2026-12-05, see below)
  - Phase 4.5 commit (this change: read-only views + tests + docs) —
    pushed by its post-commit hook; hash recorded in the next handoff
    revision.
- **Branch:** `main` (tracks `origin/main`)
- **Remote:** `origin` = https://github.com/Abd00lmalik/turnup — public.
  `origin/main` = `e82fdfe` after the `9c13cf2..e82fdfe` fast-forward
  push (full Phase 3 + Phase 4 history verified on the remote).
- **Uncommitted changes:** none at delivery time (the Phase 4.5 change
  ships as the commit described above).
- **Push status:** pushes are working again (rotated PAT in the sandbox
  credential store, never embedded in the remote URL). Run
  `scripts/check-uncommitted.sh` to verify drift at any time.
