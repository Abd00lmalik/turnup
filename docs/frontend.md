# TurnUp Frontend Architecture

This document describes the Phase 4 frontend (`web/`) for engineers and
reviewers. The operational guide lives in `web/README.md`.

## Context

- Phase 3 delivered the complete smart-contract layer: one realm
  (`gno.land/r/turnup`, sources in `r/turnup/`) with 12 mutating entry
  points and 15 read-only views, all guarded and tested. Phase 4.5 added
  the two read-only discovery views and Phase 4.6 the wallet reservation
  snapshot (18 views total).
- Phase 4 delivers the web application as a Vite + React 19 + TypeScript
  SPA with two data modes: **demo** (default, clearly labeled simulated
  data) and **live** (realm via Onyx RPC + Adena wallet).
- The realm is **not deployed** yet (deployment is a later phase; it
  requires a security review first). Therefore the live mode activates
  only when `VITE_REALM_PATH` is configured - the app never fakes a live
  connection.

## Design system

Single source of truth: `web/src/styles/tokens.css` (Tailwind v4 `@theme`).

- Palette per brand: Warm Cream `#FFF7ED` (60% canvas), White (30%
  surfaces), Burnt Orange `#EA7137` (10% accent) with AA-safe darkened
  accent variants (`accent-strong` for buttons, `accent-deep` for accent
  text) - every text/UI pair is verified by
  `web/scripts/check-contrast.mjs` (21/21 pairs pass).
- Typography: Plus Jakarta Sans (display) + Inter (body), self-hosted via
  `@fontsource`; all financial figures use tabular numerals (`.num`).
- Logo: "the pin that checks in" - a location pin whose inner dot is a
  checkmark. Seven SVG variants in `web/src/assets/logo/` plus inline
  React components in `web/src/design/Logo.tsx`.
- Motion is decorative only: global `prefers-reduced-motion` contract,
  IntersectionObserver reveals, 2D-canvas hero animation that pauses
  off-screen. No WebGL, no 3D library.

## Composition

- `components/ui/` - the design system primitives (Button, Input, Modal,
  Toast, Tabs, Badge, StatusBadge, EmptyState, Skeleton, …) with
  accessibility built in (focus trap, aria wiring, keyboard support).
- `components/app/` - domain components (EventCard, ReservationCard,
  WalletButton, QRDisplay, QR scanning, CountdownTimer, StatCard, shell).
- `features/` - one folder per screen; the landing page is a static
  import (fast first paint), all app routes lazy-load.
- `hooks/` - react-query data hooks and mode-branching mutation hooks.
  Every mutation invalidates its queries so the UI only shows
  post-transaction state.

## Wallet integration (verified APIs, no EVM)

Signing goes through the Adena browser extension
(`web/src/lib/wallet/adena.ts`):

- `window.adena.AddEstablish("TurnUp")` - site connection (waits for the
  human; `4001 ALREADY_CONNECTED` is treated as success)
- `window.adena.GetAccount()` - address, balance, chain ID (the adapter
  refuses a wrong chain with a clear message). After a fresh approval the
  wallet can briefly still answer `1000 NOT_CONNECTED` (authorization
  propagation); the adapter retries these transient codes with
  per-attempt bounds instead of leaving the button spinning.
- `window.adena.DoContract({ messages: [{ type: "/vm.m_call", … }] })` -
  signs and broadcasts; response codes map to user-facing messages
  (rejected, locked, timeout, …). Code `4001` is overloaded
  (docs.adena.app/integrations/errors): the message is matched by the
  response `type` first, and a wallet-reported transaction failure also
  surfaces the chain's own `data.error`/`data.log` reason.
- `window.adena.On("changedAccount", cb)` / `On("changedNetwork", cb)` -
  instant account/network-change reflection while connected (the 8s poll
  remains the backstop for lock/uninstall, which fire no event).

Reads go through `@gnolang/gno-js-client` v4
(`GnoJSONRPCProvider`, `evaluateExpressionJSON` + the official
`decodeTypedValue`), CORS-verified against the Onyx RPC.

**Browser Buffer polyfill (required):** the gno-js-client RPC layer uses
Node's `Buffer` internally (`toBase64` in `abciQuery`), so every live-mode
read throws a `ReferenceError: Buffer is not defined` in browsers.
`src/lib/buffer-polyfill.ts` installs the `buffer` package as a global in
`main.tsx` before any lazy import of the client. (The vitest suite runs in
Node where Buffer exists - this gap is invisible to unit tests and was
caught by browser verification against the deployed realm.)

### Transaction lifecycle (Phase 1 hardening)

Wallet approval is never treated as success. Every wallet-authorized
action resolves only on one of three pieces of EVIDENCE, first one
wins (`web/src/hooks/useMutations.ts` → `withChainRescue`):

1. **Commit evidence** - Adena's `DoContract` waits for the block and
   returns `hash` + `height` + `deliverTx`; a failed `deliverTx` throws
   the realm's own panic message.
2. **Bounded RPC confirmation** - a hash-only wallet response is
   watched via the RPC `tx` endpoint (2s interval, 45s budget);
   not-included-yet stays honestly "pending", never success or failure.
3. **Chain-effect rescue** - when the wallet approves, broadcasts, and
   then never reports back (the owner-reported production freeze), a
   read-only watchdog starts polling the realm after 25s of wallet
   silence and resolves the action as soon as the expected effect is
   observable on-chain (a reservation appears, the status flips, the QR
   payload changes, …). The rescue REQUIRES a pre-submit snapshot
   proving the effect did not already exist, accepts only a
   false→true transition, and never signs or resubmits anything.

Every step is individually bounded (wallet request 90s, RPC
confirmation 45s, per-read RPC timeout 8s via the fetch shim), so no
action can spin forever; definite failures surface immediately with
the real reason, and unknown outcomes are phrased as "may still be
processing", never as success. Buttons disable while pending (no
double submissions), and the realm itself enforces idempotency (one
reservation per wallet per event, duplicate check-in rejected).

## Contract mapping

Every UI action maps 1:1 to a realm entry point (`web/src/lib/gno/tx.ts`):

| UI action | Realm function | Notes |
|---|---|---|
| Reserve spot | `Reserve(eventID)` | deposit attached as the coin envelope (`send`) |
| Offer transfer | `OfferTransfer(eventID, toWallet)` | replaces previous offer |
| Revoke offer | `RevokeTransferOffer(eventID)` | |
| Accept spot | `AcceptTransfer(eventID)` | shown when an offer targets the wallet |
| Scan / check in | `CheckIn(eventID, secret)` | payload `turnup://checkin/<id>/<secret>` from `GetEventQR` |
| Activate check-in | `ActivateCheckIn(eventID)` | organizer |
| Rotate secret | `RotateCheckInSecret(eventID, newSecret)` | revokes the old QR |
| Create event | `CreateEvent(...13 args)` | bond attached as `send`; QR secret generated client-side |
| Cancel event | `CancelEvent(eventID)` | refunds + bond split on-chain |
| Settle | `Settle(eventID)` | permissionless |
| (edit details) | `UpdateEventDetails(...)` | reserved for a future organizer edit screen |

### Read-only discovery views (delivered in Phase 4.5; consumed since Phase 4.6)

Discovery listings (Home "What's on", Explore) use the **windowed**
read (`fetchRecentEventsLive`): `AllEventIDs()` plus batched `EventView`
reads of only the NEWEST slice (24 events initially, +24 per window
growth), newest-first - the entire history is never fetched up front.
Listings follow one priority rule everywhere
(`web/src/lib/events/prioritize.ts`): **open → check-in-live → ended**,
most recent first within each status (IDs are creation order), and page
**five events at a time** via Show More (growing the window on demand
when the filtered list is exhausted but deeper history exists). Filters
and search on Explore compose with the pagination; the position resets
only on a deliberate filter/search change, never on background
refetches. Personal lists (dashboard, my spots) order by the same
priority rule. The full-list read (`fetchEventsLive`) remains for
wallet pairing (My Spots/dashboard), which must see reservations on
any historical event.

The realm exposes the three views this frontend reads for discovery,
event detail and wallet state (`r/turnup/views.gno`, with the
`EventViewData` / `ReservationViewData` structs in `r/turnup/types.gno`):

- `AllEventIDs() []uint64` - every existing event ID in ascending
  (creation) order; an empty slice when no events exist. Deterministic,
  read-only, no state exposure beyond IDs.
- `EventView(eventID) EventViewData` - the display snapshot of one event:
  ID, name, description, event time, location, online details, deposit
  (ugnot as stored), capacity, reservation cutoff, check-in open, end
  time, policy, beneficiary, bond (ugnot), status, outcome, locked flag,
  reservation count, attendee count and organizer address. Unknown IDs
  return the zero value (`ID == 0`). The struct carries no check-in
  secret, no transfer-offer state, no holder/attendee lists and no
  reference into realm state.
- `ReservationView(eventID, wallet) ReservationViewData` - the wallet's
  own reservation snapshot: state, stored deposit (historical - still
  reported after check-in/refund/forfeit), pending transfer target,
  created-at and checked-in-at. Unknown events and reservations return
  the zero value (`State == 0`).

The frontend switch is **applied** (Phase 4.6): `web/src/lib/gno/views.ts`
decodes the views positionally - `evalArray` for `AllEventIDs()`,
`evalStructFields` for `EventView(<id>)` and `ReservationView(<id>,
address("…"))` (vm/qeval_json encodes struct fields without names as
`V.Fields`), each field through the official `decodeTypedValue`
(`@gnolang/gno-js-client` v4, which also handles `address` values).
`ID == 0` and `State == 0` map to not-found / no-reservation. No
expression reads realm package state; the state-expression fallbacks
were deleted with the switch.

There is no event category field in the contract (and none in the
frontend display model), so none is exposed; this is a documented
contract limitation, not a view gap.

## Demo mode

`web/src/lib/demo/store.ts` mirrors the realm's guard rules and status
machine (same checks, same panic messages) so the experience can be
exercised end-to-end without a deployment. It performs **no fund
accounting** - it only flips display states. Session-persisted; every
surface using it carries a "Demo" badge. `store.test.ts` pins the guards
against the realm's rules (47 unit tests total: demo-store guards vs realm
rules, QR payload parsing, ugnot formatting, countdown math, and the
positional view decoders against the vm/qeval_json shapes).

## Testing

- `npm run test` - vitest: demo-store guards vs realm rules, QR payload
  parsing, ugnot/GNOT formatting, countdown math, `Render("")` table and
  event-field parsing
- `npm run build` - full typecheck (`tsc -b`) + production bundle
- `node scripts/check-contrast.mjs` - WCAG AA verification
- Manual visual QA: mobile (390×844) and desktop viewports via the
  preview server; `/design` is the living style guide

## Limitations

- Camera QR scanning requires HTTPS (localhost excepted); manual code
  entry is the always-available fallback.
- Gas is not estimated client-side; fixed per-operation presets
  (3M/5M gas units) are attached to calls.
- Adena does not document account-change events; the app re-reads the
  account on reconnect and on window focus.
