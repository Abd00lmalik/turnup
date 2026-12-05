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
- **Current phase:** Phase 4 (frontend) — **complete** (stages 4A–4F).
  Phase 3 (smart contract layer) remains frozen: no realm logic, tests
  or financial rules were touched in Phase 4.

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

**In progress:** nothing. Phase 4 (frontend) is complete across all
stages: 4A survey + integration verification, 4B design system, 4C
landing page, 4D app experience, 4E blockchain integration, 4F
validation + documentation. Five commits on `main` (see Git status);
all checks green: tsc clean, vite production build, 43/43 vitest unit
tests, 21/21 WCAG AA contrast pairs, realm tests re-verified untouched
(44 unit + 2 filetests), visual QA on mobile + desktop viewports, demo
lifecycle exercised end-to-end (create → reserve → activate → check in
→ refunded).

**Unimplemented (on purpose):** realm deployment to any network (needs a
security review first), organizer detail-edit screen
(`UpdateEventDetails` is wired into the tx layer but has no UI yet —
reserved for a future phase), chunked settlement for very large events
(documented option only).

**Git note (2026-12-05):** the sandbox git credential store
(`/home/z/my-project/.git-credentials`) was lost to a sandbox recycle, so
post-commit pushes currently fail with `.git/PUSH_FAILED` markers. Local
commits are intact; remote push is pending re-provision of a (rotated)
fine-grained PAT.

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

**Push access (2026-12-05):** the sandbox git credential store
(`/home/z/my-project/.git-credentials`, fine-grained PAT) was lost to a
sandbox recycle, so the five Phase 4 commits exist locally on `main`
but are **not yet pushed** (post-commit pushes fail with
`.git/PUSH_FAILED` markers). Recovery: re-provision a **rotated** PAT
into the credential store (outside every repo, mode 0600, repo-local
credential.helper as documented in docs/automation.md), then
`git push origin main` — it is a clean fast-forward.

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

1. **Restore push access first:** the five Phase 4 commits below are local
   only. Re-provision a rotated PAT into the sandbox credential store
   (per "Current blockers"), then `git push origin main` (clean
   fast-forward, no force needed).
2. Read `README.md`, this file, `web/README.md` and `docs/frontend.md`,
   then run the baselines: `scripts/gno.sh test ./r/...` (realm),
   `cd web && npm run build && npm run test` (frontend) — both green.
3. Await product confirmation on the four interpretation items above;
   adjust `docs/financial-rules.md` + code if any is rejected (each is
   isolated and small).
4. Await approval on the frontend API requests (see docs/frontend.md):
   a read-only `EventView(eventID)` (or extended `EventSummary`) and
   `AllEventIDs()`; if approved, add them to the realm and delete the
   qeval state-expression fallbacks in `web/src/lib/gno/views.ts`.
5. Before any deployment: professional security review, then deploy to
   Onyx per `README.md` ("Deployment prerequisites"), record the realm
   path here, and set `web/.env` `VITE_REALM_PATH` to activate live mode.
6. Keep `handoff.md` updated with every change; the pre-commit hook
   enforces it.

## Git status

- **Latest commits** (Phase 4 series, newest last — all local, not yet
  pushed):
  - `9c13cf2` — chore: normalize file modes (last pushed commit)
  - `5c3e93b` — feat(web): scaffold app with design system (Phase 4B)
  - `be6dac5` — feat(web): landing page (Phase 4C)
  - `33214a4` — feat(web): app experience (Phase 4D)
  - `d02e08b` — feat(web): blockchain integration (Phase 4E)
  - (final Phase 4F commit: docs + validation — see `git log`)
- **Branch:** `main` (tracks `origin/main`)
- **Remote:** `origin` = https://github.com/Abd00lmalik/turnup — public.
  `origin/main` currently points at the Phase 3 history (`9c13cf2`);
  the Phase 4 series above is ahead of it, pending the credential
  recovery described in "Current blockers".
- **Uncommitted changes:** none at delivery time.
- **Push status:** Phase 3 history is on the remote. Phase 4 commits are
  local pending PAT re-provisioning (fast-forward when pushed). Run
  `scripts/check-uncommitted.sh` to verify drift at any time.
