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

The app runs **live by default**: every event, reservation and QR comes
from the deployed Onyx realm, and the wallet is Adena or nothing.

A **Preview mode** exists as an independent, clearly labeled design
preview: the user turns it on explicitly in Profile -> Preview mode, a
permanent banner marks it, and it shows the sample dataset from
`src/lib/preview/` on Home/Explore/event pages. It is never a fallback:
a failed chain read shows an error with Retry, never sample data, and it
can never sign or submit anything (the wallet stays real-only).

The wallet connection is **Adena-only**: the app detects the extension,
requests explicit approval, and uses the actual account it reports. When
Adena is unavailable the app shows a clear message with the install link
(https://adena.app) and stays disconnected - there is no fallback wallet,
no simulated wallet, and no fabricated address.

Configuration lives in `.env` (see `.env.example`):

- `VITE_GNO_RPC_URL` - read-only RPC (default: Onyx `onyx-1`)
- `VITE_CHAIN_ID` - chain the wallet must be on (default `onyx-1`)
- `VITE_REALM_PATH` - deployed realm path (default: the deployed
  TurnUp realm on Onyx, built into the code)
- `VITE_GOOGLE_MAPS_API_KEY` - optional browser key for Google Places
  autocomplete in the create form (see below)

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
realm's function signatures, signed by Adena (`lib/wallet/adena.ts`). The
shared transaction lifecycle is evidence-first and fully bounded:

1. **Wallet request is bounded (90s, `WALLET_TX_TIMEOUT_MS`).** Adena's
   `DoContract` promise can stall indefinitely when the chain RPC behind
   the wallet is degraded (Onyx outages) - the extension waits for its own
   broadcast and only answers afterwards. On timeout the outcome is an
   honest UNKNOWN (`AdenaSilentError`: "check the event page before
   retrying"), never a claimed success/failure, and the app never
   auto-resubmits.
2. **Commit evidence decides success immediately.** Adena's success
   response is a `BroadcastTxCommitResult` (hash + height + checkTx +
   deliverTx): the wallet already waited for the block. `submitRealmTx`
   checks that evidence directly - no extra RPC round-trip, so a degraded
   RPC can no longer turn a successful transaction into an endless
   spinner. A `deliverTx` error inside the evidence surfaces as
   `TxExecutionError` with the realm's message.
3. **Hash-only responses fall back to bounded RPC confirmation.** When the
   wallet only relayed the transaction, `confirmTransaction` polls the RPC
   tx endpoint by hash (45s budget): committed / failed / pending -
   a submitted-but-unconfirmed transaction is surfaced as such, never as
   success.
4. **Success feedback is immediate; the data refresh is a separate step.**
   After a commit the caches are invalidated, the wallet balance is
   re-read and the 20s live refetch interval picks up the new state - a
   slow read can never delay or fail a committed transaction (the UI keeps
   the last known state under a "Live refresh paused" notice).

### Preview mode

`src/lib/preview/previewData.ts` holds a clearly-labeled sample dataset
(ids in the 900 range, `[Sample]` names). It is shown only when the user
turns Preview mode on in Profile; while on, a banner marks every page and
the dataset feeds Home/Explore/event pages through its own React Query
cache key. It is a browsing preview only: it never mixes with live data,
never replaces a failed RPC read (failures show an error + Retry), and
never touches the wallet or transactions.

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

| Variable | Required | Description | Example |
|---|---|---|---|
| `VITE_REALM_PATH` | No | Deployed TurnUp realm path. **Defaults to the deployed Onyx realm baked into the code**, so the app runs on live data with no configuration at all. | `gno.land/r/g1yuskx807uvzwryy5eg559mxrnrg55hxrwsnspr/turnup` |
| `VITE_GNO_RPC_URL` | No | Read-only Gno RPC endpoint for all on-chain queries. Defaults to the Onyx testnet RPC. | `https://rpc.onyx.testnets.gno.land:443` |
| `VITE_CHAIN_ID` | No | Chain the connected wallet is expected to be on. Defaults to `onyx-1`. | `onyx-1` |
| `VITE_GOOGLE_MAPS_API_KEY` | No | Browser-side Google Maps key for location autocomplete (Places API New). Without it the location field stays manual. | (browser key with referrer restriction) |

All four are compile-time constants (Vite inlines `VITE_*` at build
time), so changing them requires a redeploy. The first three carry
working built-in defaults: **a bare Vercel project with zero environment
variables runs on live Onyx data**.

### Google Maps Places (owner setup)

The create form's location field offers Google Maps suggestions when
`VITE_GOOGLE_MAPS_API_KEY` is configured at build time. It uses the
current Places API (New) surface (`AutocompleteSuggestion.fetchAutocompleteSuggestions`
via `@googlemaps/js-api-loader`); the legacy Autocomplete widget is
deprecated and is not used. Exact owner actions (one-time):

1. Google Cloud Console -> enable **Maps JavaScript API** and
   **Places API (New)** on your project.
2. Enable billing on the project (suggestions are billed per request).
3. Create an **API key**, then restrict it: **HTTP referrers** with
   entries for your deployment (e.g. `turnupnow.vercel.app/*` and your
   preview URLs), and **API restrictions** to the two APIs above. This
   is a browser key by design - never put a server-side secret here.
4. Vercel -> Project -> Settings -> Environment Variables: add
   `VITE_GOOGLE_MAPS_API_KEY` for Production and Preview, then
   **redeploy** (the value is inlined at build time).

Without the key nothing breaks: the field falls back to manual entry
with a hint, and event pages still show the map preview + directions
link (the preview embed needs no key).

### Deploying on Vercel

1. Import the GitHub repo (`Abd00lmalik/turnup`) at vercel.com/new.
2. **Root Directory: `web`** (Settings → General). Vercel then picks up
   the Vite framework preset automatically; Build Command
   `npm run build`, Output Directory `dist`.
3. Environment variables are **optional**: the three chain values are
   baked into the code as defaults, so even a bare project runs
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

No secrets are involved: the three chain values are public chain coordinates,
baked into the client bundle at build time. The wallet (Adena) holds the
keys; the site never sees them.
