# TurnUp Frontend (`web/`)

The TurnUp web application: mobile-first event reservations with refundable
GNOT deposits on [Gno.land](https://gno.land).

- **Framework**: Vite + React 19 + TypeScript (SPA, statically deployable)
- **Styling**: Tailwind CSS v4 with design tokens as the single source of
  truth (`src/styles/tokens.css`)
- **Wallet**: [Adena](https://adena.app) (Gno.land browser extension) for
  signing; `@gnolang/gno-js-client` for read-only chain access
- **No EVM anywhere**: no MetaMask, no ethers.js/viem/wagmi, g1 addresses only

## Quick start

```sh
cd web
npm install
npm run dev          # http://localhost:5173
npm run build        # typecheck + production build
npm run test         # 47 unit tests (vitest)
npm run preview      # serve the production build
node scripts/check-contrast.mjs   # WCAG AA token verification
```

## Modes

The app runs in one of two modes, always visible in the UI:

| Mode | Data | Wallet | When |
|---|---|---|---|
| **Demo** (default) | Simulated events/reservations in `src/lib/demo/` (`⚠ DEMO` markers, "Demo" badges) | Simulated demo wallet | While `VITE_REALM_PATH` is not set |
| **Live** | Realm state via the Onyx RPC | Adena extension | Once `VITE_REALM_PATH` is configured |

Live mode unlocks automatically when `VITE_REALM_PATH` is set to the
deployed realm path - the app never pretends to be live before that.

Configuration lives in `.env` (see `.env.example`):

- `VITE_GNO_RPC_URL` - read-only RPC (default: Onyx `onyx-1`)
- `VITE_CHAIN_ID` - chain the wallet must be on (default `onyx-1`)
- `VITE_REALM_PATH` - deployed realm path; empty ⇒ demo mode

## Architecture

```
src/
├── styles/        design tokens (@theme) + base styles + reduced-motion
├── design/        Logo components (inline SVG, 7-variant pack in assets/logo)
├── lib/
│   ├── gno/       live layer: client (RPC singleton), views (reads),
│   │              tx (all 12 realm entry points as /vm.m_call), qr,
│   │              constants (mirror of r/turnup/types.gno)
│   ├── wallet/    WalletProvider (mode + connection state), adena adapter,
│   │              useDemoBalance
│   ├── demo/      ⚠ DEMO dataset + in-memory store mirroring realm guards
│   ├── format.ts  ugnot/GNOT display, dates, tabular numbers
│   ├── config.ts  env-derived runtime configuration
│   └── types.ts   display models (populated only from realm/demo data)
├── components/    ui/ (design system) + app/ (domain components)
├── features/      landing/, home/, explore/, myspots/, dashboard/,
│                  event/ (detail + manage), create/, profile/, scan/
└── hooks/         data hooks (react-query) + mutation hooks (mode-branching)
```

### Money rules

The frontend never computes financial outcomes. Every amount and state
displayed comes from the realm (live) or the demo store that mirrors its
rules (demo); the only client-side math is display conversion
(`1 GNOT = 1,000,000 ugnot`, unix seconds → local time).

### Live read path

Every read goes through the realm's public, read-only views (no
package-state expressions):

- Event discovery: `AllEventIDs()`, then `EventView(id)` per event
- Wallet reservations: `ReservationView(eventID, wallet)`
- Incoming transfer offers: `CurrentHolders(eventID)` + one expression
  reading each holder's pending offer target through `ReservationView`
- QR payload: `GetEventQR(eventID)`

`vm/qeval_json` encodes struct fields positionally (without names), so the
views are decoded field-by-field in their declared order with the official
`decodeTypedValue`; zero values map to not-found / no-reservation
(`web/src/lib/gno/views.ts`).

### Live write path

Every mutation builds one `/vm.m_call` (`lib/gno/tx.ts`) exactly matching the
realm's function signatures, signed by Adena (`lib/wallet/adena.ts`), then
waits for on-chain inclusion before the UI reports success
(`lib/wallet/adena.ts` → `waitForTransaction`). A submitted-but-unconfirmed
transaction is surfaced as such, never as success.

### Demo mode

The demo store (`lib/demo/store.ts`) re-implements the realm's guards and
status machine *for display only* - the unit tests pin it against the realm's
rules (see `src/lib/demo/store.test.ts`). Every demo surface carries a
"Demo" badge.

## Accessibility & performance

- WCAG AA color pairs verified by script (`scripts/check-contrast.mjs`, 21/21)
- Keyboard: visible focus rings, focus-trapped modals, arrow-key tabs, skip
  link, semantic landmarks
- `prefers-reduced-motion` honored globally (including the hero canvas)
- Route-level code splitting; the Gno client and jsQR load on demand;
  fonts self-hosted (`@fontsource`); financial numbers use tabular numerals

## Deployment

Any static host serves `dist/` (set the env vars at build time). The SPA
needs URL rewriting for deep links (all routes serve `index.html`).

### Environment variables

| Variable | Required | Live mode | Description | Example |
|---|---|---|---|---|
| `VITE_REALM_PATH` | No | **Yes** | Deployed TurnUp realm path. Empty keeps the app in the clearly-labeled demo mode; set it to switch the app to live data and Adena signing. The realm is deployed on Onyx. | `gno.land/r/g1yuskx807uvzwryy5eg559mxrnrg55hxrwsnspr/turnup` |
| `VITE_GNO_RPC_URL` | No | Optional | Read-only Gno RPC endpoint for all on-chain queries. Defaults to the Onyx testnet RPC. | `https://rpc.onyx.testnets.gno.land:443` |
| `VITE_CHAIN_ID` | No | Optional | Chain the connected wallet is expected to be on. Defaults to `onyx-1`. | `onyx-1` |

All three are optional: with none of them set the app builds and runs in
demo mode against the Onyx defaults. They are compile-time constants
(Vite inlines `VITE_*` at build time), so changing them requires a
redeploy.

### Deploying on Vercel

1. Import the GitHub repo (`Abd00lmalik/turnup`) at vercel.com/new.
2. **Root Directory: `web`** (Settings → General). Vercel then picks up
   the Vite framework preset automatically; Build Command
   `npm run build`, Output Directory `dist`.
3. Add the environment variables above under Settings → Environment
   Variables for **Production** (and Preview if preview deployments
   should behave like production).
4. SPA routing is pre-configured in `web/vercel.json` (Vite framework,
   `npm run build`, `dist/`, rewrite so deep links serve `index.html`).

No secrets are involved: all three values are public chain coordinates,
baked into the client bundle at build time. The wallet (Adena) holds the
keys; the site never sees them.
