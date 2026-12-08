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
npm run test         # 62 unit tests (vitest)
npm run preview      # serve the production build
node scripts/check-contrast.mjs   # WCAG AA token verification
```

## Modes

The app runs in one of two modes, always visible in the UI:

| Mode | Data | Wallet | When |
|---|---|---|---|
| **Live** (default) | Realm state via the Onyx RPC | Adena extension | Default: the deployed realm path is baked into the code. An explicitly empty `VITE_REALM_PATH` is the only way out |
| **Preview** | Simulated events/reservations in `src/lib/demo/` ("Preview (simulated)" badge) | None - it is a data preview, never a wallet | Explicitly selected in Profile -> App mode |

The wallet connection is **Adena-only**: the app detects the extension,
requests explicit approval, and uses the actual account it reports. When
Adena is unavailable the app shows a clear message with the install link
(https://adena.app) and stays disconnected - there is no fallback wallet,
no simulated wallet, and no fabricated address. The simulated dataset is
a separate, clearly labeled preview and can never sign or submit
transactions.

Configuration lives in `.env` (see `.env.example`):

- `VITE_GNO_RPC_URL` - read-only RPC (default: Onyx `onyx-1`)
- `VITE_CHAIN_ID` - chain the wallet must be on (default `onyx-1`)
- `VITE_REALM_PATH` - deployed realm path; defaults to the deployed
  TurnUp realm on Onyx (built into the code), explicitly empty forces
  the simulated preview

## Architecture

```
src/
├── styles/        design tokens (@theme) + base styles + reduced-motion
├── design/        Logo components (inline SVG, 7-variant pack in assets/logo)
├── lib/
│   ├── gno/       live layer: client (RPC singleton), views (reads),
│   │              tx (all 12 realm entry points as /vm.m_call), qr,
│   │              constants (mirror of r/turnup/types.gno)
│   ├── wallet/    WalletProvider (mode + connection state), adena adapter
│   ├── demo/      ⚠ simulated preview dataset mirroring realm guards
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

### Preview mode

The demo store (`lib/demo/store.ts`) re-implements the realm's guards and
status machine *for display only* - the unit tests pin it against the realm's
rules (see `src/lib/demo/store.test.ts`). It is a data preview: it is not a
wallet, never signs, never submits, and every surface carrying it is
labeled "Preview (simulated)".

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
| `VITE_REALM_PATH` | No | **Yes** | Deployed TurnUp realm path. **Defaults to the deployed Onyx realm baked into the code**, so the app runs on live data with no configuration at all. Set it to an explicit empty value to force the clearly-labeled simulated preview. | `gno.land/r/g1yuskx807uvzwryy5eg559mxrnrg55hxrwsnspr/turnup` |
| `VITE_GNO_RPC_URL` | No | Optional | Read-only Gno RPC endpoint for all on-chain queries. Defaults to the Onyx testnet RPC. | `https://rpc.onyx.testnets.gno.land:443` |
| `VITE_CHAIN_ID` | No | Optional | Chain the connected wallet is expected to be on. Defaults to `onyx-1`. | `onyx-1` |

All three are compile-time constants (Vite inlines `VITE_*` at build
time), so changing them requires a redeploy. Every value carries a
working built-in default: **a bare Vercel project with zero environment
variables runs on live Onyx data**. Only an explicitly empty
`VITE_REALM_PATH` opts into the labeled preview mode.

### Deploying on Vercel

1. Import the GitHub repo (`Abd00lmalik/turnup`) at vercel.com/new.
2. **Root Directory: `web`** (Settings → General). Vercel then picks up
   the Vite framework preset automatically; Build Command
   `npm run build`, Output Directory `dist`.
3. Environment variables are **optional**: the three production values
   are baked into the code as defaults, so even a bare project runs
   live. To pin them explicitly anyway, add under Settings → Environment
   Variables for **Production** (and Preview if preview deployments
   should behave like production):

   ```
   VITE_GNO_RPC_URL=https://rpc.onyx.testnets.gno.land:443
   VITE_CHAIN_ID=onyx-1
   VITE_REALM_PATH=gno.land/r/g1yuskx807uvzwryy5eg559mxrnrg55hxrwsnspr/turnup
   ```
4. SPA routing is pre-configured in `web/vercel.json` (Vite framework,
   `npm run build`, `dist/`, rewrite so deep links serve `index.html`).

No secrets are involved: all three values are public chain coordinates,
baked into the client bundle at build time. The wallet (Adena) holds the
keys; the site never sees them.
