# TurnUp

Decentralized event reservations with refundable GNOT deposits, built natively
on [Gno.land](https://gno.land).

TurnUp lets organizers create events backed by refundable deposits in $GNOT.
Guests reserve a spot by depositing ugnot into the TurnUp realm. When they
attend and check in with the event's shared QR code, their deposit is refunded
automatically in the same transaction. Guests who do not attend forfeit their
deposits, which are distributed according to the organizer's chosen policy.
Organizers can optionally post a bond that compensates reservation holders if
they cancel the event or fail to open check-in.

This repository contains the **complete TurnUp product: the smart
contract layer (Phase 3) and the web frontend (Phase 4)** — one Gno realm
with its test suite and documentation, plus the mobile-first web
application that talks to it (or runs a clearly-labeled demo mode until
the realm is deployed).

- **Blockchain**: Gno.land
- **Language / contracts**: Gno (realms) — no Solidity, no EVM, no external
  database, no oracles
- **Native token**: $GNOT (`ugnot`, 1 GNOT = 1,000,000 ugnot)
- **Target network for deployment**: Gno.land Onyx testnet (`onyx-1`) — see
  [Deployment](#deployment-prerequisites)

## Status

Phase 3 (smart contract layer) is complete:

- [x] Event creation with locked financial parameters
- [x] Reservations with exact-deposit payments in native ugnot
- [x] Shared-QR check-in with activation window, secret rotation and refunds
- [x] Reservation transfers (two-step offer/accept, no sale mechanism)
- [x] No-show distribution under all three policies with explicit rounding
- [x] Optional organizer bonds with equal-split compensation
- [x] Zero-attendance protection (distinct from organizer failure)
- [x] Cancellation and permissionless settlement with full fund accounting
- [x] 53 Gno-native unit tests + 3 golden filetests, all passing
- [x] Frontend (Phase 4): landing page, full app experience, wallet +
      realm integration (live mode activates once the realm is deployed)
- [x] Read-only discovery views for the frontend (Phase 4.5):
      `AllEventIDs()` + `EventView(eventID)`
- [x] Wallet reservation view (Phase 4.6): `ReservationView(eventID,
      wallet)`; the frontend now reads only public views (no package-state
      expressions)
- [ ] Realm deployment to Onyx (requires security review first)

## Repository layout

```
.
├── README.md                 this file
├── handoff.md                continuous agent handoff document (read first!)
├── LICENSE                   MIT
├── gnowork.toml              Gno workspace root (enables local imports)
├── docs/
│   ├── architecture.md       contract architecture and state model
│   ├── lifecycle.md          event states and valid transitions
│   ├── financial-rules.md    every money rule and product interpretation
│   ├── security.md           invariants, threat analysis, known limitations
│   ├── testing.md            test environment facts and the test matrix
│   └── automation.md         git hooks and GitHub synchronization
├── scripts/
│   ├── gno.sh                toolchain wrapper (sets GNOROOT)
│   └── check-uncommitted.sh  reports uncommitted drift + handoff reminders
├── .githooks/                committed git hooks (pre-commit, post-commit)
├── web/                       the frontend (Phase 4) — see web/README.md
│   ├── src/
│   │   ├── lib/gno/          realm reads/writes (qeval + /vm.m_call)
│   │   ├── lib/wallet/       wallet provider + Adena adapter
│   │   ├── lib/demo/         ⚠ labeled demo dataset + rule-mirroring store
│   │   ├── components/       design system + domain components
│   │   ├── features/         landing + app screens
│   │   └── hooks/            react-query data + mutation hooks
│   └── scripts/check-contrast.mjs
└── r/
    └── turnup/               the realm: package turnup @ gno.land/r/turnup
        ├── gnomod.toml
        ├── types.gno         statuses, policies, Event/Reservation structs
        ├── state.gno         realm state, banker and time helpers
        ├── events.gno        create / update / activate / rotate / cancel
        ├── reservations.gno  reserve / offer / revoke / accept transfer
        ├── checkin.gno       shared-QR check-in and refund
        ├── settlement.gno    permissionless settlement and distributions
        ├── views.gno         read-only views + Render
        ├── turnup_test.gno   unit tests: creation and reservations
        ├── settlement_test.gno  unit tests: check-in, transfers, payouts
        └── filetests/        golden tests of full payment loops
```

## Quick start

Requires the `gno` toolchain, v1.8.1 or later. With a local checkout of the
[gno source](https://github.com/gnolang/gno) at the same version:

```sh
./scripts/gno.sh test ./r/...     # runs 53 unit tests + 3 golden filetests
./scripts/gno.sh lint ./r/...
./scripts/gno.sh fmt ./r/...
```

`scripts/gno.sh` simply sets `GNOROOT` to your gno source tree so the
toolchain can resolve the bundled standard libraries. If you installed the
toolchain with the [official installer](https://docs.gno.land/builders/installation),
`GNOROOT` is already configured and you can call `gno` directly.

The frontend lives in `web/` and runs a clearly-labeled demo mode until the
realm is deployed:

```sh
cd web
npm install
npm run dev        # http://localhost:5173 — demo mode by default
npm run test       # 47 unit tests
npm run build      # production build
```

Once the realm is deployed, set `VITE_REALM_PATH` (see `web/.env.example`)
to activate live mode: events, deposits and check-ins then go through
the [Adena wallet](https://adena.app) against the Onyx testnet.
See [web/README.md](web/README.md) and
[docs/frontend.md](docs/frontend.md) for details.

## Contract API (gno.land/r/turnup)

All mutating entry points are crossing functions (`cur realm` first
parameter) and enforce `runtime.AssertOriginCall()`: only a wallet's own
transaction can act for that wallet — an intermediary realm can never
manipulate a user's deposit. All amounts are integer ugnot; all times are
unix seconds.

| Function | Caller | Purpose |
|---|---|---|
| `CreateEvent(cur, name, description, eventTime, location, onlineDetails, depositAmount, capacity, reservationCutoff, checkInOpen, endTime, policy, beneficiary, checkInSecret) uint64` | organizer | Creates the event. The optional bond is the ugnot attached to this call. |
| `UpdateEventDetails(cur, eventID, name, description, location, onlineDetails, eventTime)` | organizer | Edits purely descriptive fields. Financial fields are immutable by construction after creation; there is no API to change them. |
| `Reserve(cur, eventID)` | guest | Buys a spot; attach exactly the deposit in ugnot. First reservation locks the financial configuration. |
| `OfferTransfer(cur, eventID, toWallet)` | holder | Proposes moving the reservation; replaces a previous offer. |
| `AcceptTransfer(cur, eventID)` | receiver | Completes the transfer; no deposit is paid. |
| `RevokeTransferOffer(cur, eventID)` | holder | Cancels a pending offer. |
| `ActivateCheckIn(cur, eventID)` | organizer | Turns on the shared QR inside `[checkInOpen, endTime)`. |
| `RotateCheckInSecret(cur, eventID, newSecret)` | organizer | Revokes the current shared QR secret. |
| `CheckIn(cur, eventID, secret)` | guest | Records attendance and refunds the deposit in the same transaction. |
| `CancelEvent(cur, eventID)` | organizer | Cancels and settles: refunds outstanding deposits, splits the bond among active holders. |
| `Settle(cur, eventID)` | anyone | Finalizes an ended event: refunds, forfeitures and bond payout. |

Read-only views include `AllEventIDs`, `EventView` and `ReservationView`
(the frontend's discovery, event-detail and wallet reads, Phases 4.5/4.6),
plus `EventStatus`, `EventOutcome`, `IsFull`, `ReservationState`,
`HeldDeposit`, `TotalOutstandingDeposits`, `TotalTrackedLiabilities`,
`Attendees`, `CurrentHolders`, `EventsByOrganizer`, `GetEventQR`,
`CheckInWindowOpen`, `EventSummary`, `EventExists` and a minimal `Render`
for the gno.land web UI. Views return only scalars, fresh slices and
fresh value structs — never internal references, secrets or mutable
state.

See [docs/architecture.md](docs/architecture.md) for the full reference and
[docs/financial-rules.md](docs/financial-rules.md) for every rule.

## Financial rules in brief

- One reservation per wallet per event; capacity and the reservation cutoff
  close reservations. The reservation deadline is the same cancellation
  cutoff that governs transfers (there is no separate deadline parameter —
  see docs/financial-rules.md).
- A guest deposit is refunded **at check-in**. Deposits never belong to the
  organizer.
- No-shows forfeit to checked-in attendees (equal split), the organizer, or a
  designated beneficiary. Indivisible remainder ugnot goes one-by-one to the
  earliest recipients in deterministic order — no ugnot is ever lost.
- If check-in was activated but nobody attended, all deposits are refunded
  and the bond returns to the organizer (zero-attendance protection).
- If check-in was never activated before the end, all deposits are refunded
  and the bond is split equally among the (transferred) reservation holders —
  a distinct outcome from zero attendance.
- A cancelled event refunds every outstanding deposit; the organizer can
  never cancel and keep guest deposits.
- Settlement is permissionless: no organizer can hold funds hostage, and a
  settled or cancelled event can never pay out again.

## Deployment prerequisites

Phase 3 requires no deployment, but the realm is deploy-ready. For the
**Onyx testnet** (`onyx-1`, RPC `https://rpc.onyx.testnets.gno.land:443`,
faucet [faucet.gno.land](https://faucet.gno.land)):

```sh
gnokey maketx addpkg \
  -pkgpath "gno.land/r/<your-g1-address>/turnup" \
  -pkgdir ./r/turnup \
  -gas-fee 5000ugnot -gas-wanted 5000000 \
  -chainid onyx-1 -remote https://rpc.onyx.testnets.gno.land:443 \
  <key>
```

Deploying under `gno.land/r/<your-address>/turnup` requires no name
registration; a vanity namespace such as `gno.land/r/turnup` requires
registering the name on-chain first (Users & Teams on gno.land). Note that
`chain.PackageAddress("gno.land/r/turnup")` appears in the test files only;
the realm itself never hardcodes its own address. Every deploy also locks a
storage deposit proportional to code and state size.

## Documentation

- [Architecture](docs/architecture.md)
- [Event lifecycle and states](docs/lifecycle.md)
- [Financial rules and product interpretations](docs/financial-rules.md)
- [Security model and known limitations](docs/security.md)
- [Testing guide and matrix](docs/testing.md)
- [Git automation and synchronization](docs/automation.md)
- [Frontend architecture](docs/frontend.md) — also `web/README.md`
- [Agent handoff document](handoff.md)

## License

MIT — see [LICENSE](LICENSE).
