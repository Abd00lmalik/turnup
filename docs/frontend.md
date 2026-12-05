# TurnUp Frontend Architecture

This document describes the Phase 4 frontend (`web/`) for engineers and
reviewers. The operational guide lives in `web/README.md`.

## Context

- Phase 3 delivered the complete smart-contract layer: one realm
  (`gno.land/r/turnup`, sources in `r/turnup/`) with 12 mutating entry
  points and 15 read-only views, all guarded and tested.
- Phase 4 delivers the web application as a Vite + React 19 + TypeScript
  SPA with two data modes: **demo** (default, clearly labeled simulated
  data) and **live** (realm via Onyx RPC + Adena wallet).
- The realm is **not deployed** yet (deployment is a later phase; it
  requires a security review first). Therefore the live mode activates
  only when `VITE_REALM_PATH` is configured — the app never fakes a live
  connection.

## Design system

Single source of truth: `web/src/styles/tokens.css` (Tailwind v4 `@theme`).

- Palette per brand: Warm Cream `#FFF7ED` (60% canvas), White (30%
  surfaces), Burnt Orange `#EA7137` (10% accent) with AA-safe darkened
  accent variants (`accent-strong` for buttons, `accent-deep` for accent
  text) — every text/UI pair is verified by
  `web/scripts/check-contrast.mjs` (21/21 pairs pass).
- Typography: Plus Jakarta Sans (display) + Inter (body), self-hosted via
  `@fontsource`; all financial figures use tabular numerals (`.num`).
- Logo: "the pin that checks in" — a location pin whose inner dot is a
  checkmark. Seven SVG variants in `web/src/assets/logo/` plus inline
  React components in `web/src/design/Logo.tsx`.
- Motion is decorative only: global `prefers-reduced-motion` contract,
  IntersectionObserver reveals, 2D-canvas hero animation that pauses
  off-screen. No WebGL, no 3D library.

## Composition

- `components/ui/` — the design system primitives (Button, Input, Modal,
  Toast, Tabs, Badge, StatusBadge, EmptyState, Skeleton, …) with
  accessibility built in (focus trap, aria wiring, keyboard support).
- `components/app/` — domain components (EventCard, ReservationCard,
  WalletButton, QRDisplay, QR scanning, CountdownTimer, StatCard, shell).
- `features/` — one folder per screen; the landing page is a static
  import (fast first paint), all app routes lazy-load.
- `hooks/` — react-query data hooks and mode-branching mutation hooks.
  Every mutation invalidates its queries so the UI only shows
  post-transaction state.

## Wallet integration (verified APIs, no EVM)

Signing goes through the Adena browser extension
(`web/src/lib/wallet/adena.ts`):

- `window.adena.AddEstablish("TurnUp")` — site connection
- `window.adena.GetAccount()` — address, balance, chain ID (the adapter
  refuses a wrong chain with a clear message)
- `window.adena.DoContract({ messages: [{ type: "/vm.m_call", … }] })` —
  signs and broadcasts; response codes map to user-facing messages
  (rejected, locked, timeout, …)

Reads go through `@gnolang/gno-js-client` v4
(`GnoJSONRPCProvider`, `evaluateExpressionJSON` + the official
`decodeTypedValue`), CORS-verified against the Onyx RPC.

### Confirmation gate

Adena reports *submission*, not inclusion. Live mutations call
`waitForTransaction` after signing; only inclusion flips the UI to
success. "Submitted but not confirmed" is always shown as such.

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

### Known API gap — approval requested

The realm's views return lifecycle/financial state but **no view returns
an event's display fields** (description, times, location, policy,
capacity, bond). Interim solution: live reads use documented `vm/qeval`
state expressions (`events[N].Field` — see `web/src/lib/gno/views.ts`),
version-pinned to the realm layout. Requested approval: add a public
read-only `EventView(eventID)` (or extend `EventSummary`) returning the
display fields, plus an `AllEventIDs()` view to replace the `Render("")`
table parse. Both are display-only additions with no effect on the
payment path.

## Demo mode

`web/src/lib/demo/store.ts` mirrors the realm's guard rules and status
machine (same checks, same panic messages) so the experience can be
exercised end-to-end without a deployment. It performs **no fund
accounting** — it only flips display states. Session-persisted; every
surface using it carries a "Demo" badge. `store.test.ts` pins the guards
against the realm's rules (43 unit tests total).

## Testing

- `npm run test` — vitest: demo-store guards vs realm rules, QR payload
  parsing, ugnot/GNOT formatting, countdown math, `Render("")` table and
  event-field parsing
- `npm run build` — full typecheck (`tsc -b`) + production bundle
- `node scripts/check-contrast.mjs` — WCAG AA verification
- Manual visual QA: mobile (390×844) and desktop viewports via the
  preview server; `/design` is the living style guide

## Limitations

- Camera QR scanning requires HTTPS (localhost excepted); manual code
  entry is the always-available fallback.
- Event discovery in live mode parses `Render("")` (public interface);
  the approval-requested `AllEventIDs()` view would replace it.
- Gas is not estimated client-side; fixed per-operation presets
  (3M/5M gas units) are attached to calls.
- Adena does not document account-change events; the app re-reads the
  account on reconnect and on window focus.
