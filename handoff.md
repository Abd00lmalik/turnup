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
- **Current phase:** Phase 4.16 (create-flow rescue: the chain itself proves a silent wallet's creation) - complete. The owner reported (2026-12-13 ~20:49 WAT, screenshot from the Mises mobile browser at turnupnow.vercel.app/app/create): after APPROVING the CreateEvent transaction in the wallet, the app stayed on the review step with the button loading "Creating on-chain…" and never proceeded to the event QR screen. DIAGNOSIS AGAINST THE LIVE REALM (2026-12-13 ~19:55 UTC, probe `scripts/probe-create-tx.mjs` outside the repo, using the app's own decode path and field list): the transaction HAD COMMITTED - event 45 "DevFest" exists on-chain with the exact submitted parameters (15 GNOT deposit, capacity 20, "Ado Bayero Mall, Zoo Road, Gandu Albasa 700224, KN, Nigeria", eventTime 2026-12-13 21:30 WAT, organizer g1yusk…nspr). So this was NOT a failed tx, and NOT the Phase 4.14 case (tx confirmed + slow listing, which shows the created-unlisted screen with a retry): the mutation was still PENDING at screenshot time, meaning the wallet's DoContract callback never resolved (or resolved after the owner gave up) while its broadcast silently landed - a SILENT MOBILE WALLET. The realm also holds a real duplicate pair (events 41/42: identical "E2E Browser Journey Meetup", same time and location) - proof that when the app looks stuck, users resubmit and get double events. FIX (frontend only, realm untouched) - the chain, not the wallet's callback, is the source of truth for whether the event exists: `useCreateEvent` now races TWO independent read-only evidences, first one wins. (1) PARALLEL CHAIN WATCHDOG: after `RECOVERY_GRACE_MS` = 25s of wallet silence, discovery passes (8s budget each, 2s pause between) look for an event that positively matches the submitted parameters (organizer+name+eventTime+capacity+deposit) AND is new relative to the pre-submit snapshot - so the QR screen now arrives at ~25-30s even if the wallet NEVER answers, converting the owner's exact freeze into the expected outcome. (2) POST-ERROR RECOVERY PASS: an UNKNOWN-outcome wallet failure (AdenaSilentError, TxPendingError, or AdenaError code >= 9000 "unexpected error" - the tx may still have gone out) gets one read-only 8s discovery pass before the error surfaces; a recovered event resolves "ready" with `txHash: ""` (the success toast reads "Confirmed on-chain after a slow wallet response"). Definite outcomes - a wallet rejection (code 4000), a session-ending code, an on-chain execution failure (TxExecutionError; the realm rejected it, nothing was created) - are never "recovered" and surface immediately as before. SAFETY: both recoveries REQUIRE the pre-submit snapshot - without it a fresh event cannot be told apart from an older identical one (the 41/42 duplicates are real), so the honest UNKNOWN error wins over a potentially wrong QR; neither recovery ever signs, broadcasts or resubmits anything (exactly one CreateEvent per submission, pinned by tests). UX: after 15s of pending the create form shows a reassurance hint under the button ("Taking longer than usual… we are checking the chain… Keep this page open and do not create the event again") instead of a bare spinner. Tests: 5 new useCreateEvent regressions (watchdog rescue from a never-settling wallet with the event already on-chain; recovery right after AdenaSilentError; recovery when the wallet returned a hash but the tx was never observed in time; BOTH recoveries disabled when the snapshot failed; the honest UNKNOWN rejection still surfaces when nothing landed) + a page-level reproduction of the exact freeze (hint at 15s -> chain rescue -> full QR screen at ~25s with exactly ONE CreateEvent signed); useMutations now imports the wallet module statically, so the wallet fns in CreateEventPage(.places).test.tsx and ManageEventPage.test.tsx moved to `vi.hoisted`. Verified: tsc clean, production build clean (`index-BXgbQWXf.js`, new strings present in `CreateEventPage-CqTX2Vsi.js`), vitest 192 passed / 2 live-smoke skipped. VERIFIED LIVE (2026-12-13 20:12 UTC): Vercel built commit `04d48a8` - production serves `index-DNKcYUTA.js`; the deployed `CreateEventPage-BMMU6_pI.js` chunk was fetched and confirmed to contain the pending hint ('Taking longer than usual… do not create the event again') and the recovery toast ('Confirmed on-chain after a slow wallet response'), and the deployed `useMutations-DyXRgHaG.js` chunk (9,648 bytes, byte-size-identical to the local build) contains the new 'No connected wallet to sign the creation.' guard - the rescue is live; the owner's exact scenario now reaches the QR screen in ~25-30s even when the wallet never reports back. Phase 4.15 (landing resilience during Onyx RPC outages) - complete. UPDATED (2026-12-13, later the same day): the owner sent a screenshot of the MARKETING LANDING page ('/') whose "What's on TurnUp" section showed an Onyx-unreachable error, and asked that this section use mock data ONLY - realistic events with real-sounding names, venues and details - so the landing always paints and gives an idea of the product even while Onyx is down. Implemented (frontend only): the landing `EventPreview` no longer reads the chain AT ALL (the old `useEvents()` read is gone, along with its skeletons/error/empty states); it renders a curated static showcase (`web/src/features/landing/sections/showcaseEvents.ts`, 4 realistic Nigerian events - Kano Developers Meetup, Lagos Founders Breakfast, Abuja Crypto Payments 101, Kano Board Game & Chess Night - real venues, deposits 1-3 GNOT, varied capacity 8-30 incl. one full, dates always upcoming via a relative schedule, ids 911-914 in the never-real 900 range); the section badge changed from 'Live · Onyx testnet' to 'Show what hosting looks like' and the copy states plainly that these are sample events and everything in the app is live on-chain; the cards are non-navigable visuals (interactive={false}) so a sample can never open a fake detail page; 'Browse all events' still opens /app/explore where the strict live-only rule is unchanged. Regression guard: the new `EventPreview.test.tsx` renders WITHOUT a QueryClientProvider (any reintroduced chain query would throw), pins the sample names/label/no-links/navigation, and the showcase dataset invariants. CAROUSEL + INTRO (owner instruction, 2026-12-13 later still): the landing showcase section gained the "Hosted by people like you" intro line (bold, under the paragraph) and a small decorative carousel that rotates the full showcase in pages of 3 cards (6s auto-advance, paused on hover/focus, disabled entirely for prefers-reduced-motion users; arrows + dots always work as plain buttons; the global reduced-motion CSS contract also disables the swap fade); the showcase dataset grew to 6 events (added 915 Port Harcourt Weekend Photowalk @ Port Harcourt Pleasure Park, 916 Ibadan Afrobeats Dance Class @ Kakanfo Inn, Bodija Ibadan) so the rotation has two full pages; regression tests cover the intro line, Next/Previous wrap-around, dots with aria-current, fake-timer auto-rotation, and the still-no-QueryClientProvider guard (8 landing tests; suite 187 passed / 2 live-smoke skipped; tsc + vite build clean). VERIFIED LIVE (2026-12-13 19:19 UTC): Vercel built commit `4f15108` - production serves `index-D_WSu1do.js`, fetched and confirmed to contain 'Hosted by people like you', both new events ('Port Harcourt Weekend Photowalk', 'Ibadan Afrobeats Dance Class - Beginners Welcome') and the carousel controls ('Previous sample events' / 'Next sample events'), with the old 'Onyx is unreachable right now' string still absent from the bundle. The APP-INTERNAL home 'What's on' (fixed earlier this phase) keeps its different rule: real events when the chain answers, labeled samples only when there are no real open events. VERIFIED LIVE (2026-12-13 15:56 UTC): Vercel built commit `cb616ac` - production serves `index-8cIzwgFS.js`, which was fetched and confirmed to contain the showcase strings ('What's on TurnUp', 'Kano Developers Meetup - Building on Gno', 'Lagos Founders Breakfast - Fintech Edition', 'Show what hosting looks like', 'everything inside the app is live and on-chain') and to contain ZERO occurrences of the old 'Live · Onyx testnet' badge and the 'Onyx is unreachable right now' error line - so the landing section can no longer be affected by an Onyx outage at all. The owner reported the app "keeps showing" the Onyx timeout message, suspected an app bug, and asked for mock events on the landing page when no real open events exist. Live diagnosis (2026-12-13): the Onyx public RPC itself was flapping hard - probed repeatedly, it was fully unresponsive 06:50-07:01 UTC (TCP accepts in ~0.2s, HTTP never answers: GET, /status, abci_info, and the app's qeval all hang), recovered at 07:01, then unresponsive again 15:24-15:33+ UTC; the rpc.latest alias behaves identically, gnoweb/portal stays fine, and status.gno.land tracks only MAINNET services so it shows green while the testnet RPC is down - the app's error card was truthful, not stuck: verified in the installed query-core v5.108.4 source that the 20s refetchInterval and window-focus refetches CONTINUE while a query is in error, so the card self-heals as soon as the RPC answers. Two real app-side gaps found and fixed (frontend only, realm untouched): (1) MID-READ OUTAGE LIED AS EMPTINESS - if AllEventIDs answered but EVERY EventView batch request then failed, `fetchEventsLive` swallowed the failures and returned [], so the landing claimed "No open events" during an outage; now all-batches-failed throws the honest timeout error (partial batch failure still keeps survivors under keep-data-on-error). (2) DEAD LANDING - per the owner's instruction, the landing "What's on" section now shows the clearly-labeled sample events when there are no real open events: both when the realm lists none (empty state + samples) and when Onyx is unreachable (honest error card with a new auto-retry reassurance hint, samples below it); the samples keep their [Sample] names and 900-range ids, the section states "Sample events - not on the blockchain", and tapping one turns on the ordinary Preview mode (unmistakable banner included) and opens its detail page; when real open events exist the samples never render, and Explore/My Spots/Dashboard/Profile keep the strict live-only rule. Verified: vitest 179 passed / 2 live-smoke skipped, tsc clean, production build clean (`index-GJpQF-8N.js`); live-browser verification was NOT possible this session - the Onyx RPC was down at commit time - the flows are pinned by tests instead; owner action: once the RPC answers again, reload and confirm the landing heals within ~20s. DEPLOYED AND VERIFIED LIVE (2026-12-13 15:38 UTC): Vercel built commit `2886bf4` - production serves `index-eDot8H8k.js` (hash differs from the local `index-GJpQF-8N.js` because the Vercel build inlines the configured env vars) and the deployed `HomePage-CBYP3mFi.js` chunk was fetched and verified to contain the new strings ('Sample events - not on the', 'keeps retrying every 20 seconds', 'While the chain is unreachable, here is what hosting on TurnUp looks like.'); the Onyx RPC was still unreachable at verification time (now failing fast with HTTP 502 instead of hanging), so the live render was not re-walked in a browser - the behavior is pinned by the updated tests. Phase 4.14 (create-flow reliability after the owner's second production freeze) - complete. The owner reported: event creation stuck on "Creating on-chain..." forever after the Adena transaction HAD executed on-chain, no success screen/QR, and after refresh the home page stuck on endless skeletons (wallet + balance still working). Root cause (verified against the live realm - the owner's event 39 existed on-chain with the exact screenshot parameters): `useCreateEvent` gated its success on the post-commit discovery READ (diffing EventsByOrganizer to learn the new event's ID); during that Onyx degradation window every read timed out, so the mutation stayed pending ~3 minutes and then reported FAILURE for a transaction that had committed. The home skeletons were the same degraded RPC read path (~40s of retry-backed reads before the error state; the owner's screenshot was taken inside that window). Fixes (frontend only, realm untouched): `CreateEventResult` ("ready" | "created-unlisted") - a committed transaction is never reported as failed because reads lag; the created-unlisted screen keeps the confirmed tx hash, offers the read-only "Find my event" retry (`useDiscoverCreatedEvent` - cannot sign/broadcast) and "Go to dashboard"; discovery is positive-match only (a failed pre-submit snapshot is UNKNOWN/null, not empty - the old `fresh[last]` fallback could show the WRONG event's QR) with a time-based 15s/8s budget; QR error state got Retry; `RPC_TIMEOUT_MS` 12s->8s and global query retry 2->1 so outage error cards appear in ~17s and self-heal via the 20s interval + focus refetches. Verified: tsc clean, production build clean, vitest 177 passed (2 live-smoke skipped), and a real-browser journey on the deployed Onyx realm with REAL CreateEvent transactions (wallet stubbed with the deployer key, chain real): events 42/43/44 created and verified on-chain (one event per submit - no duplicates), QR payloads byte-identical to `GetEventQR`, save/share verified, event page + dashboard + explore + home-after-refresh all loading, simulated qeval outage (reads hang) still confirmed the tx -> created-unlisted screen with tx hash -> "Find my event" -> full QR screen WITHOUT a second transaction, home during outage -> recoverable error state in ~17s -> self-healed when reads returned, zero console errors, no horizontal overflow at 320/390px. Phase 4.13 (Geoapify location autocomplete) - complete. Google Places Autocomplete was replaced by the Geoapify Geocoding Autocomplete API in the create form ONLY (Google Cloud billing was the blocker): new provider `web/src/lib/places/geoapify.ts` (wire shape captured from the live API - GeoJSON `features[].properties`; no second place-details round-trip, the result is retained on the suggestion and resolved locally), LocationField keeps its UI/debounce/keyboard nav and gains an explicit empty-result state, the selection captures formatted address + place name + lat/lng + Geoapify metadata, the saved on-chain location string is unchanged (display name; detail-page map preview + directions links untouched, keyless), env var is `VITE_GEOAPIFY_API_KEY` (the Google key is gone from the app), `@googlemaps/js-api-loader` + `@types/google.maps` uninstalled, Profile status row + `.env.example` + README updated. Verified: tsc clean, production build clean, 169 vitest tests green (2 live-smoke skipped), real-browser: not-configured hint + manual entry + review location + zero api.geoapify.com calls + zero console errors + no horizontal overflow at 320/390px. NOT yet verified: live suggestions need the owner's Geoapify key (`VITE_GEOAPIFY_API_KEY` locally or on Vercel + redeploy); the Onyx RPC was degraded during verification so the live detail-page read could not be re-run (that path is unchanged code, live-verified 2026-12-11). Phase 4.12 (transaction reliability + event lifecycle + mobile Profile) - complete. The owner reported five production problems after real-wallet testing: (1) the page went blank exactly when an event reached its scheduled time, (2) transactions (reserve / offer / accept) succeeded on-chain but the app kept showing a loading spinner until a manual refresh, (3) Google Maps suggestions were "not configured", (4) the Profile page was unusable on phones (zoom-out required), (5) general reliability. Root causes found and fixed in the frontend only (realm untouched, no new deployment): a failed background refetch displaced loaded data with a full error page (the blanking); the app discarded Adena's own commit evidence and raced the degraded RPC for confirmation while the wallet request itself was unbounded (the stuck spinners); the Vercel env var for Maps was never set (owner action, documented in web/.env.example and web/README.md); the Profile wallet card overflowed at <=430px. Fixes: evidence-first transaction lifecycle (bounded 90s wallet wait + Adena commit evidence -> immediate success, hash-only fallback to the bounded 45s RPC confirmation, honest UNKNOWN outcomes), keep-data-on-error with a "Live refresh paused" notice, 20s live refetch interval so lifecycle transitions appear without a manual refresh, lifecycle transition tests (event start never opens check-in - only the contract's CheckInActive does), Profile mobile fixes (shortAddress card + wrapping network rows). Verified: 162 tests green (tsc + vitest + production build), real-browser responsive matrix (8 pages x 7 widths, zero horizontal overflow), and the reserve journey driven in a real browser with a stubbed Adena (commit evidence: success toast +21ms after approval; hash-only: resolved against the live degraded Onyx in 0.5-14s). CORRECTION (2026-12-12, later session): those final fixture edits shipped after the verification run - every Vercel build since `deabbf8` failed at `tsc -b` on three test-file type errors, so production kept serving the 4.11 bundle (the owner pasted the failed build log). Repaired the same day: `DeliverTxErrorLike` now accepts the real protobuf-JSON `@type` Any shape and a dead fixture constant was removed; re-verified clean: tsc -b, vite production build, vitest 160 passed / 2 live-smoke skipped.

## Current status

**Completed and verified (gno v1.8.1, all tests green):**

**Phase 4.17 (2026-12-15) — the four-phase production fix batch (owner
instruction: "Critical Transaction UX, Wallet Connection, Event Discovery
and QR Code Improvements").** Root causes found by a full audit of the
transaction lifecycle, the Adena docs (docs.adena.app) and the deployed
realm; no smart-contract logic changed (contract test-only additions), no
branding/layout changes beyond the specified listing behavior.

- **P1 ROOT CAUSE (transaction freezes):** every wallet-authorized
  action except CreateEvent resolved ONLY from wallet evidence
  (commit evidence or the bounded RPC hash confirmation). When the user
  approves in Adena but the wallet never calls back (the owner-reported
  pattern: tx committed on-chain, app spinning), the action sat on its
  90s bound and then showed a warning - no path looked at the chain
  itself, even though the chain HAD the answer. FIX: the proven
  CreateEvent watchdog was generalized into `withChainRescue`
  (`web/src/hooks/useMutations.ts`) and wired into EVERY action
  (Reserve, OfferTransfer, RevokeTransferOffer, AcceptTransfer, CheckIn,
  ActivateCheckIn, RotateCheckInSecret, CancelEvent, Settle): after
  RECOVERY_GRACE_MS (25s) of wallet silence, read-only probes poll the
  realm for the action's expected effect (reservation appears, offeredTo
  set/cleared, state CheckedIn, status flips, QR payload changes); a
  false→true transition resolves success with the loading state stopped.
  Guards: the rescue REQUIRES a pre-submit snapshot proving the effect
  did not already exist (failed snapshot disarms - honest UNKNOWN wins
  over possibly-wrong success), never signs or resubmits anything
  (exactly one wallet submission, regression-tested), and definite
  failures surface immediately. Additional hardening: wallet-reported
  failures now show the CHAIN's own reason - Adena code 4001 is
  overloaded (ALREADY_CONNECTED vs TRANSACTION_FAILED vs
  NETWORK_TIMEOUT…), so `AdenaError` matches the documented `type` first
  and extracts `data.error`/`data.log` (realm panic) from the response;
  both Promise-race losers (wallet call in adenaCallRealm, connect flow
  in WalletProvider) got rejection sinks so a late settlement can never
  surface as an unhandled rejection.
- **P2 ROOT CAUSE (connect-wallet spin):** after the user approves
  AddEstablish, Adena's content script can briefly still answer `1000
  NOT_CONNECTED` (authorization propagation) or stall; the old flow made
  ONE unbounded GetAccount call inside a single 45s race, so the
  approved connection looked like an infinite spinner (the second click
  after refresh worked because the site was then already authorized).
  FIX (`web/src/lib/wallet/adena.ts` + `WalletProvider.tsx`): the
  establish step waits for the human (the zombie ceiling moved to 150s
  and only ends true zombie states), and the account read retries
  transient codes (1000/1001/9000) up to 6× with 12s per-attempt bounds;
  definite answers (locked, no account, wrong chain, rejection) still
  surface immediately. Repeated Connect clicks while a prompt is open
  are now no-ops (one AddEstablish at a time). While connected, the
  documented `adena.On("changedAccount")` / `On("changedNetwork")`
  events are subscribed (wallet builds without them silently fall back
  to the 8s poll): an account switch now reflects the new address and
  balance immediately AND drops the previous wallet's reservation/
  offer caches; a network switch to a non-Onyx chain disconnects with
  the switch-network message. No demo wallet, no fallbacks - Adena or
  nothing, unchanged.
- **P3 (event discovery):** one priority rule everywhere
  (`web/src/lib/events/prioritize.ts`): open → check-in-live → ended,
  most recent (highest ID = creation order) first within each status -
  old ended events can never sit ahead of available open events. Home
  "What's on" shows the winning category's five newest events; Show
  More reveals +5 without repeats and hides when exhausted; Explore
  keeps its filters + search and composes them with the same five-at-a-
  time pagination (position resets only on a deliberate filter/search
  change). EFFICIENCY: Home/Explore no longer read the entire history -
  `fetchRecentEventsLive(count)` (`web/src/lib/gno/views.ts`) reads only
  the newest slice (window 24, growth +24 on demand, exact because IDs
  are creation-ordered); `useDiscoveryWindow` + `useShowMoreEvents`
  (`web/src/hooks/useEvents.ts`) implement the shared window + pager.
  Dashboard organizer list and My Spots order by the same priority rule
  (personal lists keep their sections; they still use the full scan
  because reservations can exist on any historical event). Sample
  events now appear ONLY when the realm has no real events at all or is
  unreachable - real content in any category replaces them.
- **P4 (QR isolation) - AUDIT RESULT: enforced by design, no contract
  change needed.** `CheckIn(eventID, secret)` compares against THAT
  event's stored secret and `GetEventQR` embeds the event ID, so Event
  A's QR can never check a guest into Event B even with a reused secret
  string; rotation swaps the secret in place (old QR dies immediately);
  CancelEvent wipes the secret AND flips the status (double-dead QR);
  discovery views never expose the secret (EventView carries none;
  GetEventQR is the documented shared gate - see docs/security.md).
  Added proof: `r/turnup/qr_isolation_test.gno` (3 gno tests: payloads
  are event-specific even with identical secrets; a wallet holding
  reservations on BOTH events cannot cross-use secrets; a cancelled
  event's QR is dead immediately) + frontend qr.test.ts regressions
  (payload event-binding, strict malformed rejection, 200-draw
  collision-free 128-bit secret generation, no timestamp/counter
  prefixes). NOTE: the sandbox has no gno toolchain this session - the
  owner/CI should run `scripts/gno.sh test ./r/...` (file follows the
  LOCKED TEST PATTERN exactly).
- **Verification (no mocks):** vitest 233 passed / 2 live-smoke skipped
  (+41 new: rescue semantics incl. disarmed-snapshot and no-resubmit,
  wallet connect propagation-window retry, double-connect guard, instant
  account switch + cache invalidation, type-aware 4001 messages with
  chain reasons, priority/pagination incl. window growth + filter/search
  composition, windowed discovery reads, QR isolation), tsc -b + vite
  build clean, no leaked secrets (PAT pattern is only in the pre-commit
  scanner). LIVE ONYX (read-only probe): AllEventIDs = 47 events; the
  two newest QR payloads are distinct and event-bound; the cancelled
  event 46's payload has a wiped secret (dead QR, on-chain proof of
  requirement 7). LIVE SIGNED-TX JOURNEY (`scripts/e2e/onyx-journey.mjs`,
  owner key via TURNUP_ORG_KEY_FILE, event 47): CreateEvent → discovery
  → QR payload == turnup://checkin/47/<client-secret> → real Reserve
  (state Active) → real ActivateCheckIn → real CheckIn with the QR
  (refund received in the same tx, balance verified) → duplicate
  check-in rejected on-chain → real RotateCheckInSecret (old secret
  rejected immediately) → reservationless wallet rejected; real
  deliver_tx shapes captured match the frontend parsers. BROWSER
  (local production build, real Onyx data): zero console/page errors,
  zero horizontal overflow on Home/Explore/event-detail/scan at
  360/390/430/768/1440px; the windowed discovery + Show More verified
  live against the real realm (5 shown → click → window grows → button
  hides when the whole history holds exactly 5 open events).
  DEPLOYED AND VERIFIED LIVE (2026-12-15 10:12 UTC): Vercel built
  commit `603fc0f` - production serves `index-CLeNVgeE.js`; the
  deployed chunks were fetched and confirmed to carry the Phase 4.17
  code: `useMutations-DbTzO0jk.js` contains the rescue-path guards
  ("No connected wallet to sign the reservation/check-in/acceptance"),
  `adena-QRXlGWhO.js` contains the `changedAccount`/`changedNetwork`
  event subscriptions and the type-aware `ALREADY_CONNECTED` handling,
  `useEvents-CwJ58DCd.js` contains the `events-window` discovery key,
  `HomePage-QrBaKQHC.js` contains "Open events, newest first" / "Show
  more" / "The most recent events - all in the past", and
  `ExplorePage-CIgskL1I.js` contains the pagination count line and
  Show More. The owner should watch for the ~25s rescue on their next
  wallet-approved action if the wallet ever goes silent: the action
  completes from chain evidence instead of spinning.

**Live-network verification of THIS session's fixes (2026-12-11, Onyx, no
mocks):** (a) the batched discovery reads were verified against the
deployed realm by opt-in smoke tests (`TURNUP_LIVE_SMOKE=1 npx vitest run
src/lib/gno/views.live-scratch`): `fetchEventsLive` returns all 36 real
events in ~3s from 5 chunked requests (previously 37 sequential requests)
and agrees field-for-field with the single-event `EventView` read,
including the owner's real event 36 (organizer g1fetl…ukgj, created
through the production app). (b) Full browser verification of the
production build served locally (vite preview), desktop 1440px + mobile
390px, real Onyx data: Home renders the owner's event with the wallet
disconnected empty state (the exact freeze screenshot scenario now shows
content and states, not skeletons), Explore's three tabs classify the
real events correctly (Open: event 36; Check-in live: honest empty state;
Ended: the real Cancelled/Settled/past-end events), the detail page of
event 36 loads fully with the map preview + directions link and the
honest "Reservations are closed" state, event 34 (past end, not settled
on-chain) shows "Ended · awaiting settlement" and never claims settled.
(c) Failure drill: with ALL requests to the Onyx RPC aborted at the
network layer, Home shows "Could not reach the chain" + a Retry button
(never skeletons, never sample data), the Connect Wallet button still
opens its dialog, and after unblocking the network, clicking Retry
reloads the real event data. (d) Preview mode drill: the Profile toggle
turns on the banner-labeled sample dataset on Home/Explore and turns off
back to live data. Zero console/page errors across the whole session at
both viewports; no horizontal overflow at 390px (screenshots in the
sandbox: turnup-explore-open.png, turnup-ended-awaiting.png,
turnup-mobile-event36.png, turnup-mobile-profile.png).

**Phase 4.10 live verification (2026-12-08, Onyx, no
mocks):** `scripts/e2e/onyx-journey.mjs` + `scripts/e2e/onyx-rotation.mjs`
(sign with the owner-provided deployer key via `TURNUP_ORG_KEY` /
`TURNUP_ORG_KEY_FILE`; the key never enters the repo) exercised the exact
frontend transaction lifecycle against the deployed realm: CreateEvent
committed by tx-hash polling (height 1712955), the new event's ID discovered
by diffing `EventsByOrganizer` (event 35), `GetEventQR` == the payload
`turnup://checkin/35/<client-generated secret>`, Reserve committed (1712956)
with the reservation verified Active, ActivateCheckIn (1712976), CheckIn
(1712977) with the reservation verified CheckedIn and the deposit refunded
in the same transaction (net +480200ugnot), duplicate check-in rejected
("turnup: the reservation is not active..."), secret rotation making the
old QR fail ("turnup: invalid check-in authorization") and GetEventQR
return the new payload, and a reservationless wallet rejected ("turnup:
the caller holds no reservation..."). Real deliver_tx shapes were captured
and encoded verbatim as fixtures in `adena.test.ts`. Onyx economics
measured: gas price 1ugnot/1000gas charged flat as the DECLARED gas_fee,
event creation pays a storage deposit (~318200ugnot / 3182 bytes), a
reservation adds ~139100ugnot of storage, and the chain clock lags wall
clock - wait >=20s past an on-chain deadline before asserting it. Event
30 (DevFest, organizer = deployer, sole holder = deployer) was cancelled
to recover its 100 GNOT bond + 10 GNOT deposit back into the deployer
wallet (~110 GNOT available for future verification runs). Test events
31-35 on-chain are clearly labeled automated verification events that
self-expire.

- Single realm `gno.land/r/turnup` (package `turnup`) implementing the full
  product: event creation with locked financial parameters, exact-deposit
  reservations, shared-QR check-in with activation window and secret
  rotation, two-step reservation transfers, three no-show distribution
  policies with explicit rounding, optional organizer bonds, zero-attendance
  protection, organizer-failure handling, cancellation and permissionless
  settlement.
- Read-only discovery views (Phase 4.5): `AllEventIDs() []uint64` - every
  existing event ID in ascending creation order, empty non-nil slice when
  none - and `EventView(eventID) EventViewData` - the display-safe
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
- Read-only wallet view (Phase 4.6): `ReservationView(eventID uint64,
  wallet address) ReservationViewData` - the display-safe snapshot of
  one wallet's reservation (state, stored deposit as a historical
  amount, pending transfer target, timestamps). Unknown events and
  wallet-less reservations return the zero value (`State == 0`).
  Field order mirrors the frontend's positional read contract, exactly
  like `EventViewData`.

**In progress:** nothing. Phase 4 (frontend) is complete across all
stages: 4A survey + integration verification, 4B design system, 4C
landing page, 4D app experience, 4E blockchain integration, 4F
validation + documentation. Five commits on `main`, pushed and verified
on the remote (see "Git status"); all checks green: tsc clean, vite
production build, 43/43 vitest unit tests, 21/21 WCAG AA contrast pairs,
realm tests re-verified untouched, visual QA on mobile + desktop
viewports, demo lifecycle exercised end-to-end (create → reserve →
activate → check in → refunded). Phase 4.5 is complete: 53 realm
unit tests + 3 filetests green (`gno test ./r/...`), `gno lint` clean,
docs updated. Phase 4.6 is complete: the frontend's live reads go
through the public views only - `AllEventIDs()` for discovery,
`EventView(id)` for event detail, `ReservationView(id, wallet)` for the
wallet's reservation, `CurrentHolders` + one `ReservationView` expression
for incoming offers, `GetEventQR` for the QR - and the Render-table
parse and every `events[N]…` state expression were deleted. All checks
green: 53 realm unit tests + 3 filetests, `gno lint` clean, 47/47 vitest
tests, tsc + production build clean. The decoders were verified against
a real node: a local gnoland devnet (gno v1.8.1) ran the realm, and a
scratch vitest exercised the app's real `fetch*Live` functions against
it (discovery, detail, unknown-id → not-found, wallet reads, QR,
incoming offers: 6/6 green). A full local end-to-end rehearsal of the
product journeys (create ×4 with bonds/policies → exact-deposit
reservations ×8 → transfer offer/accept/revoke → activation → check-in
refunds → rotation → cancel + bond split → settle with no-show
distribution (exact 1666667/1666667/3666666 remainder split) →
organizer-failure settle → zero-attendance settle) passed 75/75 checks
on the local chain, including guard rejections and the final
`TotalTrackedLiabilities() == 0` invariant.

**Deployed on Onyx (2026-12-06, Phase 5):** the realm is live at
`gno.land/r/g1yuskx807uvzwryy5eg559mxrnrg55hxrwsnspr/turnup` on the
Onyx testnet (`onyx-1`). Deployment tx hash (base64):
`esMAwCAP7y4bKdgYgjyMFAF5URAsp1USOc/MXYKPMm4=` - included at height
1669082, gas 187,681,869 / wanted 250,000,000, gas-fee 250000ugnot,
storage deposit ~4.64 GNOT (deployer balance 300 → 295.11 GNOT,
sequence 1). The deployer key (`turnup-deployer`, the funded wallet
g1yuskx807uvzwryy5eg559mxrnrg55hxrwsnspr) lives only in the sandbox
keybase `/home/z/my-project/.deploy/onyxkeybase` (scratch, gitignored,
outside the repository; the private key material appears nowhere in
this repository or this document). Read-only views verified live
after deployment: `AllEventIDs()` → empty slice, `EventView(1).ID` → 0,
`EventExists(1)` → false, `TotalTrackedLiabilities()` → 0,
`EventStatus(1)` → 0, `ReservationView(1, <addr>).State` → 0,
`GetEventQR(1)` → "", `Render("")` → TurnUp header + "No events yet."
Deployment fact learned: qeval queries sent seconds after the commit
returned a transient "package not found" - the node's query state can
lag the commit briefly; re-query after a few seconds.

**Live-network E2E on Onyx (2026-12-06, Phase 5):** the full product
journeys A–G were exercised against the deployed realm with real signed
transactions and real ugnot (organizer + 4 guests + beneficiary wallets,
funded from the deployer). Final run: **111 of 119 checks passed**, the 8
failures all analyzed: (a) two were E2E-script expectation errors - the
QR payload keeps its `turnup://checkin/<id>/` prefix with an empty secret
after cancel/settle (the documented, unit-tested behavior; check-ins are
still correctly rejected); (b) five were constant-arithmetic errors in the
script's final-balance table - the corrected post-hoc accounting shows all
six wallets reconcile exactly (expected minus only measured chain storage
costs); (c) one unexplained +2,600 ugnot over-credit on the beneficiary
wallet that predates the final run (visible in earlier run's readings),
is in the beneficiary's favor, and does not touch realm conservation
(`TotalTrackedLiabilities() == 0` verified after settlement). Verified
live: creation with bonds/policies, exact-deposit reservations (wrong /
missing / duplicate / full / unknown-event / after-cutoff all rejected),
two-step transfers (offer → accept; receiver-occupied, self-transfer,
accept/revoke-without-offer all rejected; offer visible in
ReservationView), cancellation with exact refund + bond split (1.5M +
1.5M), organizer-only edit guard, activation window guards, shared-QR
secret rotation (old secret rejected immediately), check-in refunds
(exact), no-show distribution with exact remainder split (1,666,667 /
1,666,667 / 1,666,666), zero-attendance refunds, organizer-failure refunds
+ bond, beneficiary and organizer forfeit payouts, permissionless
settlement by five different wallets, double-settle / cancel-after-settle
rejected, historical deposit preserved after forfeiture, and the final
realm-liabilities invariant. Scratch infra (not committed):
`/home/z/my-project/scripts/onyx-e2e.py` (hardened over runs 1–5) and
the wallet keybase `/home/z/my-project/.deploy/onyxkeybase` (gitignored).

**Operational learning - chain costs (important for mainnet math):** on
Onyx every state-growing tx pays, besides its flat gas fee, a state
storage charge to the tx signer: ~0.32 GNOT per created event, ~0.14
GNOT per reservation, ~0.02 GNOT per check-in. Organizers should budget
for storage on top of bonds; the E2E balance bands absorb these costs.
Also: the Onyx RPC load-balances across nodes whose query state can lag
a commit by a few seconds - retry queries sent right after a commit.

**Phase 4.7 (2026-12-07, release polish - no functional change to the
realm or data paths):** (1) **wallet connection fixed** -
`WalletProvider.connect()` now prefers the real Adena wallet whenever
`window.adena` is injected (1.2s grace window for slow extension
injection via `detectAdena()`); the demo wallet is only reachable in
demo mode and never silently (live mode without Adena is an explicit
error with the adena.app install link); the new
`web/src/components/app/ConnectWallet.tsx` picker only opens when no
wallet is detected (Install link + clearly-badged "Simulated" demo
option) or from the Profile page's explicit choice; the connected chip
carries a "Demo" badge only for demo-wallet connections. Verified
end-to-end with a mocked Adena: direct connect, real address + balance,
no wrong badge; without Adena the picker offers Install + the labeled
demo wallet. (2) **landing fully responsive**, verified programmatically
at 320/390/768/1440px: zero horizontal overflow, correct column counts
at every breakpoint (features 1/2/3, steps 1/3/3, event cards 1/2/3,
organizer points 1/2/2), hero CTAs stacked full-width on mobile,
compact small-phone header. (3) **zero em dashes** across the repo (web
pages, components, metadata, docs, realm comments; verified by grep on
source and build output) - the only remaining dashes are legitimate en
dashes in value ranges ("journeys A-G"). (4) **micro-interactions**
within the existing design: reveal-on-scroll entrances, hero
drifting-pin canvas, self-drawing headline underline, hover lift on
feature cards, button press feedback - all behind the global
`prefers-reduced-motion` contract. (5) **docs**: env-var table +
step-by-step Vercel deployment (Root Directory `web`, Production +
Preview env vars, the real Onyx realm path as the example) in
`web/README.md`; `web/vercel.json` kept as committed in Phase 5. All
checks green after the rebase onto the Phase 5 commits: 53 realm unit
tests + 3 filetests, `gno lint` clean, 47/47 vitest, tsc + production
build clean, 21/21 WCAG AA contrast pairs.

**Unimplemented (on purpose):** realm deployment to mainnet (never
without an external audit), organizer detail-edit screen
(`UpdateEventDetails` is wired into the tx layer but has no UI yet;
reserved for a future phase), chunked settlement for very large events
(documented option only). Onyx deployment, live-mode verification,
the live E2E and the Phase 4.7 release polish are done (see above);
the only remaining step is the **owner's Vercel production deployment**
of the frontend (the `VITE_*` values to paste are in `web/README.md`).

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
| 2026-12-15 | `web/src/hooks/useMutations.ts` + `useMutations.test.tsx` + `web/src/lib/wallet/adena.ts` + `adena.test.ts` + `WalletProvider.tsx` + `WalletProvider.test.tsx` + `WalletConnectTimeout.test.tsx` | PHASE 4.17 P1+P2 (tx confirmation + wallet connection): (P1) `withChainRescue` generalizes the CreateEvent chain watchdog to EVERY wallet action - pre-submit effect snapshot, 25s-silence read-only probe passes, false→true resolves success (hash ""), UNKNOWN-outcome post-error probe pass, disarmed-snapshot honesty, never resubmits (one wallet call per action, pinned); `AdenaError` matches the documented overloaded 4001 by response `type` and extracts the chain's own `data.error`/`data.log` reason; race-loser rejection sinks in `adenaCallRealm` + connect (no unhandled rejections). (P2) `readAccountWithRetry` bounds (12s) and retries (6×) the post-approval GetAccount across Adena's authorization-propagation window (1000/1001/9000 transient, definite answers immediate); establish waits for the human (zombie ceiling 150s); double-connect guard (one AddEstablish at a time); `adena.On("changedAccount"/"changedNetwork")` subscriptions give instant account/network-change reflection (address + balance + wallet-scoped cache invalidation; the 8s poll remains the lock/uninstall backstop); `AdenaResponse.data` widened to `unknown` (the wallet relays different shapes per call - account, broadcast result, failure error/log). Tests: +7 rescue regressions, +4 AdenaError message regressions, +3 wallet-provider regressions (propagation retry, double-click guard, instant switch) | ROOT CAUSES: every non-create action resolved only from wallet evidence - a silently-committed tx left the UI spinning up to its 90s bound because nothing looked at the chain; the connect flow made one unbounded GetAccount inside a 45s race that a fresh approval's propagation window turned into the reported "approve, then spin forever, refresh + second click works" pattern |
| 2026-12-15 | `r/turnup/qr_isolation_test.gno` (new, TEST-ONLY) + `web/src/lib/gno/qr.test.ts` + `docs/security.md` + `docs/frontend.md` | PHASE 4.17 P4 (QR isolation proof + docs): 3 gno tests (payloads event-specific even with an identical reused secret; a wallet holding valid reservations on BOTH events cannot cross-use secrets; a cancelled event's QR is dead immediately - wiped secret + status), written in the LOCKED TEST PATTERN (not runnable in this sandbox - no gno toolchain; run via `scripts/gno.sh test ./r/...`); frontend qr regressions (event-bound payloads, strict malformed rejection, 200-draw collision-free 128-bit secret generation, no timestamp/counter prefixes); docs updated (security: per-event isolation guarantees + how they are tested; frontend: the new transaction lifecycle evidence ladder, wallet events, windowed discovery). NO contract logic changed | the owner demanded proof that different events can never share a check-in QR and that rotation/cancellation kill old codes - the realm already enforces this by binding the secret to the event; now it is pinned by tests and documented |
| 2026-12-13 | `web/src/hooks/useMutations.ts` + `useMutations.test.tsx` + `web/src/features/create/CreateEventPage.tsx` + `CreateEventPage.test.tsx` + `CreateEventPage.places.test.tsx` + `ManageEventPage.test.tsx` | CHAIN-AS-SOURCE-OF-TRUTH CREATE RESCUE (owner-reported freeze, third variant): `useCreateEvent` races the wallet call against two read-only recoveries - (a) a parallel CHAIN WATCHDOG (`RECOVERY_GRACE_MS` = 25s silence -> 8s discovery passes, 2s pause) that resolves "ready" from the realm's own listing when the creation already landed, and (b) a POST-ERROR RECOVERY PASS for UNKNOWN-outcome failures only (AdenaSilentError, TxPendingError, AdenaError >= 9000; definite rejections and on-chain execution failures still surface immediately). Recovered events resolve `ready` with `txHash: ""` and the toast "Confirmed on-chain after a slow wallet response". Both recoveries REQUIRE the pre-submit snapshot (null snapshot = disabled: a fresh event could not be told apart from an older identical one) and never sign/broadcast anything - exactly one CreateEvent per submission. CreateEventPage shows a 15s pending hint ("Taking longer than usual… do not create the event again"). The static wallet-module import in useMutations required `vi.hoisted` wallet fns in the three page-test files. Tests: +5 mutation regressions, +1 page-level freeze reproduction (hint -> chain rescue -> QR, ONE transaction); suite 192 passed / 2 live-smoke skipped, tsc + build clean | ROOT CAUSE (verified on the live realm): the owner's Dec-13 tx HAD committed (event 45 "DevFest" exists with the exact submitted parameters) but the Mises wallet's callback never resolved, so the app stayed on "Creating on-chain…" and the QR never appeared; the realm's real duplicate pair (events 41/42) shows users resubmit in this situation and get double events |
| 2026-12-13 | `web/src/features/landing/sections/EventPreview.tsx` + `showcaseEvents.ts` + `EventPreview.test.tsx` | LANDING CAROUSEL + INTRO LINE (owner instruction): "Hosted by people like you - students, founders, and community builders who would rather their guests actually showed up" now leads the sample grid; a small decorative carousel rotates the showcase in pages of 3 (6s auto-advance, pause on hover/focus, prefers-reduced-motion = no auto-rotation, arrows + dots with aria-current, per-swap fade-up via the existing fade-up keyframe); showcase dataset extended to 6 events (+ Port Harcourt Weekend Photowalk @ Port Harcourt Pleasure Park, Ibadan Afrobeats Dance Class @ Kakanfo Inn Bodija Ibadan, both 900-range ids 915/916); tests: intro line, Next/wrap, dots, fake-timer auto-rotate, no-chain-reads guard | the owner asked for a 'Hosted by people like you' intro line or a small carousel to rotate more showcase events on the landing page |
| 2026-12-13 | `web/src/features/landing/sections/EventPreview.tsx` + `showcaseEvents.ts` (new) + `EventPreview.test.tsx` (new) | LANDING SHOWCASE GOES STATIC (owner instruction, screenshot in hand): the marketing landing's "What's on TurnUp" section removed its live `useEvents()` chain read entirely - no more skeletons, 'Onyx is unreachable' error line, or 'No events scheduled' state on the marketing page; it now renders curated static sample events with realistic names and venues (Kano Developers Meetup - Building on Gno @ Bayero University Kano; Lagos Founders Breakfast - Fintech Edition @ CcHUB Yaba; Abuja Crypto Payments 101 Workshop @ NAF Conference Centre; Kano Board Game & Chess Night @ Ado Bayero Mall), relative upcoming dates, deposits 1-3 GNOT, one deliberately full event for badge variety, 900-range ids; the badge now reads 'Show what hosting looks like' and the copy says the events are samples while the app is live on-chain; cards are non-navigable (`interactive={false}`); tests render without a QueryClientProvider as the no-chain-reads regression guard | the owner's screenshot showed the landing page looking broken during an Onyx outage; a marketing page must never depend on chain reachability |
| 2026-12-13 | `web/src/lib/gno/views.ts` + `views.batch.test.ts` | MID-READ OUTAGE INTEGRITY: `fetchEventsLive` counts batch REQUEST failures separately; when AllEventIDs answered but every EventView batch request then failed, it now throws the honest "did not answer in time" error instead of returning [] (decode-level zero-events still return [] legitimately); new regression test pins the all-batches-fail rejection | during the 2026-12-13 RPC flapping the landing could claim "No open events" for a chain that was merely unreachable - a lie that also defeated the owner's demo-events request |
| 2026-12-13 | `web/src/lib/preview/demoEvents.ts` (new) + `web/src/features/home/HomePage.tsx` + `HomePage.test.tsx` + `web/src/components/app/QueryStates.tsx` | LANDING DEMO EVENTS (owner-approved rule change, 2026-12-13): `landingDemoEvents(nowSec)` reuses the preview dataset (open/check-in samples only, sorted accepting-first, capped 6); HomePage's "What's on" shows the clearly-labeled sample grid when there are no real open events (empty state branch) and below the honest error card when Onyx is unreachable; tapping a sample turns on Preview mode and opens its detail page (`/app/events/:id`, 900-range); real open events present = samples never render; `SectionErrorState` gained an optional `hint` line and the landing error card reassures "keeps retrying every 20 seconds"; tests updated: samples-never-shown-when-loaded, labeled-samples-on-empty, error-card-plus-samples-on-outage, preview-mode-click-through | the owner asked for mock events on the landing page when no real open events exist; all other pages keep the strict live-only, errors-are-honest rule |
| 2026-12-12 | `web/src/hooks/useMutations.ts` + `useMutations.test.tsx` + `web/src/features/create/CreateEventPage.tsx` + `CreateEventPage.test.tsx` + `CreateEventPage.places.test.tsx` + `web/src/lib/gno/fetchShim.ts` + `web/src/main.tsx` | CREATE-FLOW RELIABILITY (owner-reported production freeze): `useCreateEvent` now returns `CreateEventResult` - `{kind:"ready",eventId,txHash}` or `{kind:"created-unlisted",txHash}` - and NEVER throws merely because the post-commit discovery read failed; the committed transaction is preserved on the success screen with its tx hash, a read-only "Find my event" retry (`useDiscoverCreatedEvent`, re-runs ONLY the discovery read - it cannot sign or broadcast anything) and a "Go to dashboard" link. Discovery is positive-match only (organizer+name+eventTime+capacity+deposit; a failed pre-submit snapshot is null/UNKNOWN, never an empty list, so an older unrelated event can never be mistaken for the new one; identical duplicates resolve to the highest ID) with a time-based budget (15s create / 8s retry; reads that hang cost their full RPC timeout). The QR screen's failed-read state gained a Retry button; `useEventQR` is enabled only once the event ID exists. Outage surfacing tightened: `RPC_TIMEOUT_MS` 12s -> 8s and the global query `retry` 2 -> 1 (the 20s refetch interval + window-focus refetches keep healing in the background), so a dead RPC shows the recoverable "Could not reach the chain" error card in ~17s instead of ~40s of skeletons | ROOT CAUSE of the stuck "Creating on-chain...": the mutation gated its success on a post-commit READ (discovering the new event ID by diffing EventsByOrganizer) - during the Onyx degradation window every read timed out, the poll burned up to ~3 minutes, then the mutation reported FAILURE ("Request failed") even though the transaction had committed (the owner's event 39 existed on-chain); the endless home skeletons after refresh were the same degraded RPC: ~40s of retry-backed reads before the error state, which the owner screenshotted mid-window. The old `fresh[fresh.length-1]` fallback was also a correctness hazard: with a failed snapshot every older event looked "fresh" and the wrong event's QR could be shown. |
| 2026-12-12 | `web/src/lib/places/geoapify.ts` (new; `googlePlaces.ts` removed) + `LocationField.tsx` + `CreateEventPage.tsx` + `ProfilePage.tsx` + `config.ts` + `vite-env.d.ts` + `fetchShim.ts` (comment) + `.env.example` + `README.md` + `package.json`/lock + tests (`geoapify.test.ts` new, `LocationField.test.tsx`, `CreateEventPage.places.test.tsx`) | GEOAPIFY MIGRATION of the create-form location autocomplete ONLY (owner-requested; Google Cloud billing blocker): the provider calls `GET https://api.geoapify.com/v1/geocode/autocomplete?text=&limit=5&apiKey=` (8s abort signal, HTTP-status errors surface, unexpected shapes rejected - never invented results); the response's GeoJSON `features[].properties` already carry formatted / address_line1 / address_line2 / name / lat / lon / place_id / result_type / category / rank / datasource / timezone, so the selection resolves locally with no second round-trip; LocationField keeps the 350ms debounce / min-3-chars / keyboard nav and adds an explicit empty-result hint; `SelectedPlace` gains `metadata` (resultType, category, confidence, matchType, datasource, attribution, timezone); the on-chain location string and the detail-page map/directions are untouched; `@googlemaps/js-api-loader` + `@types/google.maps` uninstalled; env var is `VITE_GEOAPIFY_API_KEY` | fixtures captured verbatim from the live Geoapify API including the real HTTP 401 invalid-key body |
| 2026-12-12 | `web/src/lib/wallet/adena.ts` + `web/src/features/create/CreateEventPage.places.test.tsx` | BUILD REPAIR: every Vercel build since `deabbf8` failed at `tsc -b` (production kept serving the 4.11 bundle): the Phase 4.12 verbatim-fixture tests pass the real deliver_tx failure shape, whose protobuf-JSON `"@type"` discriminator `DeliverTxLike.ResponseBase.Error` rejected - widened into the named `DeliverTxErrorLike` (the parser cast stays because `tx.Error` is `unknown`); one dead fixture constant removed from the places test | the Phase 4.12 tsc/build verification predated the final fixture edits, so the break shipped unnoticed until the owner pasted the failed Vercel build log |
| 2026-12-12 | `web/src/lib/wallet/adena.ts` + `adena.test.ts` | EVIDENCE-FIRST TX LIFECYCLE: `adenaCallRealm` returns the wallet's full broadcast result (`parseBroadcastData`: hash/height/checkTx/deliverTx, commit vs sync vs unknown, snake/camel-key tolerance, base64/hex hash normalization) and the whole wallet request is raced against `WALLET_TX_TIMEOUT_MS` = 90s (`AdenaSilentError` = honest UNKNOWN, never auto-resubmit). `broadcastFailureMessage` reads the deliver_tx failure the wallet reported (StringError value / plain string / success:false log) | ROOT CAUSE of 'transaction succeeds on-chain but the app keeps loading': Adena's DoContract resolves only after its own broadcast_tx_commit (verified against the Adena extension source: `DoContractResponse = AdenaResponse<BroadcastTxCommitResult>`); against a degraded Onyx RPC that answer can stall forever, while the old code discarded the commit evidence and re-derived confirmation from the same degraded RPC |
| 2026-12-12 | `web/src/lib/gno/tx.ts` | `submitRealmTx` confirms from commit evidence directly (no RPC round-trip; a deliverTx error surfaces as TxExecutionError with the realm message); hash-only wallet responses fall back to the bounded 45s RPC hash-confirmation | immediate success feedback; a degraded RPC can no longer turn a committed transaction into a 45s+ spinner or a false failure |
| 2026-12-12 | `web/src/hooks/useMutations.ts` + `useMutations.test.tsx` | shared outcome copy (`describeTxError`: pending / silent wallet / network timeout are warnings with 'check the event page' guidance, never failures); reserve and check-in resolve immediately on commit (the state-read smoothing pass left the critical path - during degraded RPC it delayed success feedback by up to 40s); wallet balance re-read after every commit; incoming-offer cache invalidated too | the reported stuck spinners on reserve / offer / accept |
| 2026-12-12 | `web/src/hooks/useEvents.ts` | 20s `refetchInterval` on every live chain query (events, event, my-reservations, event-qr, incoming-offer) | lifecycle transitions (Open -> CheckInActive -> Settled, cutoffs, capacity) now appear on screen without a manual refresh |
| 2026-12-12 | `web/src/lib/wallet/WalletProvider.tsx` | poll body extracted and reused by the 8s interval and a new `refresh()` (immediate account re-read after a committed transaction) | balance lag after transactions |
| 2026-12-12 | `web/src/components/app/QueryStates.tsx` (StaleDataNotice, new) + Home/Explore/MySpots/Dashboard/EventDetail pages + `EventDetailPage.reliability.test.tsx`, `categorize.test.ts` | KEEP-DATA-ON-ERROR: a failed background refetch no longer displaces loaded content with a full error page (React Query v5 keeps `data` during failed refetches); pages keep the content under a slim 'Live refresh paused - showing the last known state' notice with Retry; the full error state only shows when nothing was loaded. New lifecycle transition tests pin: event start time alone never opens check-in (only the contract's CheckInActive does), contract state wins over the local clock, the full open->checkin->ended->settled walk, seconds-vs-milliseconds semantics and boundary instants | ROOT CAUSE of 'the page became blank when the event reached its scheduled time': a focus/interval refetch against the degraded Onyx RPC blanked the page the user was viewing; no render crash exists (defensive pure classification + PageErrorBoundary) |
| 2026-12-12 | `web/src/features/profile/ProfilePage.tsx` | mobile fixes: wallet card rows get `min-w-0` down the chain, the address shows `shortAddress` (the copy button still copies the full address, the tooltip carries it), Disconnect stays on-screen; Network card rows align `items-start` with wrapping/break-all values | the owner could not use Profile on a phone without zooming out (the full 43-char address pushed the card past the viewport - VLM-confirmed from the owner's screenshot) |
| 2026-12-12 | `web/src/features/scan/ScanPage.tsx`, `ManageEventPage.tsx`, `CreateEventPage.tsx`, `EventDetailPage.tsx` | all mutation error surfaces use the shared `describeTxError` classifier (toast tone and copy match the true outcome) | honest user-facing outcomes across every operation |
| 2026-12-12 | `web/onyx-tx-probe.tmp.mjs` (removed in a follow-up commit) | stray sandbox RPC-probe script accidentally committed with the Phase 4.12 fix commit (left behind by a timed-out diagnostic command); not app code, never imported, never built | repository hygiene |
| 2026-12-11 | `web/src/lib/gno/fetchShim.ts` (new) + `vite.config.ts` alias + test | `cross-fetch` is aliased to a guarded shim (resolves `window.fetch` at call time; 12s abort signal on every Gno-RPC request; portable signal combiner). The first attempt wrapped `window.fetch` directly, but tm2-rpc's cross-fetch import captures the native reference at module-eval time and bypassed the wrapper - discovered during a real Onyx 502 outage on production | the timeout must actually reach the chain requests |
| 2026-12-11 | `web/src/lib/gno/client.ts` | simplified to the singleton provider (the timeout now lives in the fetch shim that cannot be bypassed) | root cause of the endless-skeleton freeze |
| 2026-12-11 | `web/src/lib/gno/views.ts` | discovery + reservation reads are BATCHED into chunked composite qeval expressions (one request per ~8 events, address fields via `.String()`, per-event decode failures drop to null) | 37-75 request bursts stalled behind the browser connection limit |
| 2026-12-11 | `web/src/lib/events/categorize.ts` (new) + test | pure classification Open / Check-in live / Ended from contract status + timestamps; ended-but-unsettled is "awaiting settlement", past-cutoff is "closed" | the three owner-required categories, never frontend assumptions |
| 2026-12-11 | `web/src/main.tsx` | query retry: 2 with exponential backoff, refetch on window focus | failed reads recover instead of hanging |
| 2026-12-11 | `web/src/hooks/useEvents.ts` | `useDiscovery`/`useEvent` serve the labeled preview dataset ONLY in preview mode (own cache keys); list reads prime the per-event caches | preview never contaminates live; detail pages open instantly |
| 2026-12-11 | `web/src/lib/preview/` (new: PreviewProvider + previewData) + Profile toggle | opt-in, banner-labeled browsing preview (sample ids 900-range); never a fallback for failed reads | owner asked for a separate clearly-labeled demo preview |
| 2026-12-11 | `web/src/components/app/PageErrorBoundary.tsx` (new) + test | render crash in any page is contained; nav + wallet stay interactive | one bad page must not blank the app |
| 2026-12-11 | `web/src/lib/wallet/WalletProvider.tsx` + timeout test | the whole connect flow is bounded (45s race); a hung Adena prompt returns to disconnected with a clear message | "Connect wallet stopped responding" symptom |
| 2026-12-11 | `web/src/components/app/QueryStates.tsx` (new) | shared SectionErrorState / SectionEmptyState / queryErrorMessage | distinct honest states everywhere |
| 2026-12-11 | `web/src/features/home/HomePage.tsx` | What's on: loading only while genuinely loading, error + Retry, proper empty state, accepting-first ordering | the screenshot's endless skeletons |
| 2026-12-11 | `web/src/features/explore/ExplorePage.tsx` | category tabs driven by classifyEvent (badges: Full / Reservations closed), error + Retry, per-category empty states, preview header note | three honest categories |
| 2026-12-11 | `web/src/features/event/EventDetailPage.tsx` | invalid-id guard, distinct not-found vs error+Retry states, ended Outcome card (honest settlement text), venue map preview iframe + Google Maps directions link | detail reliability + venue identification |
| 2026-12-11 | `web/src/features/myspots/MySpotsPage.tsx` | reservation-read error state with Retry | no silent skeletons |
| 2026-12-11 | `web/src/lib/places/googlePlaces.ts` (new) + `LocationField.tsx` (new) + tests | Google Places Autocomplete (New) via @googlemaps/js-api-loader v2 (`fetchAutocompleteSuggestions` + `Place.fetchFields`); selecting a suggestion stores the complete formatted address; manual entry always available; API failures degrade gracefully | owner-requested Google Maps location selection |
| 2026-12-11 | `web/src/features/create/CreateEventPage.tsx` + places test | LocationField replaces the plain location input; review shows the selected address + Google Maps link; the realm call receives the complete formatted address | the location is saved with the event |
| 2026-12-11 | `web/src/features/profile/ProfilePage.tsx` | Preview mode toggle (labeled) + Google Maps configuration status row | explicit preview entry point |
| 2026-12-11 | `web/.env.example`, `web/README.md` | `VITE_GOOGLE_MAPS_API_KEY` documented with the exact owner setup (enable Maps JS + Places New, HTTP referrer restrictions, Vercel env var + redeploy) and the Vercel table refreshed | owner deployment steps |
| 2026-12-11 | `web/src/lib/gno/views.live-scratch.test.ts` (new) | opt-in live Onyx smoke of the batched reads (TURNUP_LIVE_SMOKE=1) | keep the batch path pinned to the real wire shape |
| 2026-12-11 | `web/src/App.tsx`, `web/src/components/app/AppShell.tsx` | PreviewProvider wired app-wide; PreviewBanner on every app page; PageErrorBoundary around the Outlet | preview visibility + crash containment |
| 2026-12-08 | `web/src/lib/gno/txhash.ts` (new) + test | tx hash normalization (Adena base64 <-> RPC hex) and realm failure-log parsing | the old gate could not watch wallet-broadcast txs |
| 2026-12-08 | `web/src/lib/wallet/adena.ts` | `confirmTransaction` polls the RPC `tx` endpoint by hash (bounded 45s/2s; committed/failed/pending), prefers the real deliver_tx `Error.value` realm message, `TxExecutionError`/`TxPendingError` exported | broadcast != executed success; no infinite loading |
| 2026-12-08 | `web/src/lib/gno/tx.ts` | `submitRealmTx` throws on failed execution / unconfirmed within budget; resolves only on committed+executed | UI can never show success for a failed tx |
| 2026-12-08 | `web/src/hooks/useMutations.ts` | useCreateEvent returns the REAL new event ID (pre/post `EventsByOrganizer` diff + field match); useReserve/useCheckIn verify Active/CheckedIn on-chain (bounded polling) before cache invalidation | immediate, verified UI updates |
| 2026-12-08 | `web/src/features/create/CreateEventPage.tsx` | success screen with the realm QR immediately (Save/Share/Copy, event page link, create another), "Creating on-chain..." pending label | QR available without navigation |
| 2026-12-08 | `web/src/components/app/QRDisplay.tsx` | Save PNG (named download), Share (navigator.share + copy fallback), Copy; render failure handled as state | organizer QR controls |
| 2026-12-08 | `web/src/features/event/EventDetailPage.tsx` | "Confirming on-chain..." label while the reservation tx is pending (button already blocked dup submissions) | honest pending feedback |
| 2026-12-08 | `web/src/features/event/ManageEventPage.tsx` | QR visible pre-activation with the right caption; rotation unchanged (verified live) | QR re-accessible |
| 2026-12-08 | `web/src/lib/wallet/WalletProvider.tsx`, `useEvents.ts`, `useMutations.ts`, `EventPreview.tsx`, `ProfilePage.tsx`, `AppShell.tsx`, `config.ts` | demo mode REMOVED entirely: `src/lib/demo/` deleted, wallet-only context (no mode/setMode/isDemo/liveAvailable), single shared lazy import of the views layer, honest empty/error landing states, no profile mode toggle | owner instruction: no mocks |
| 2026-12-08 | `web/src/lib/types.ts`, `format.ts` | `CreateEventInput` moved to types, `looksLikeAddress` moved to format | demo store deletion |
| 2026-12-08 | tests: `txhash`, `adena` (+real captured shapes), `useMutations`, `CreateEventPage`, `EventDetailPage`, `ScanPage`, `QRDisplay`, `ManageEventPage` (new), `WalletProvider`/`config` (updated) | 62 -> 83 vitest: creation 6, reservation 4, QR/check-in 12, plus confirmation-layer and journey tests | the three fixes are pinned |
| 2026-12-08 | `scripts/e2e/onyx-journey.mjs`, `onyx-rotation.mjs` (new) | real Onyx E2E verification scripts (env-provided key) - see the live verification block above | reproducible proof, no mocks |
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
(live reads - public views + documented qeval state expressions,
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
| 2026-12-06 | `r/turnup/types.gno` | `ReservationViewData`: exported
display-safe wallet-reservation view struct (state, historical deposit,
offer target, timestamps; field order = the frontend's positional read
contract) | Phase 4.6: typed return for `ReservationView` |
| 2026-12-06 | `r/turnup/views.gno` | `ReservationView(eventID, wallet)`
(zero value for unknown events / wallet-less reservations); header
comment covers the fresh value structs | Phase 4.6: wallet read view |
| 2026-12-06 | `r/turnup/views_test.gno` | 2 unit tests: full lifecycle
fields (none → active+offer → checked in, offer voided, historical
deposit kept, read-only stability), zero values + agreement with
ReservationState/HeldDeposit | Phase 4.6 test matrix |
| 2026-12-06 | `r/turnup/filetests/views_filetest.gno` | ReservationView
reads at every lifecycle stage on fresh state (after reserve / no
reservation / unknown event / after check-in / after settle) | fresh-
state coverage |
| 2026-12-06 | `web/src/lib/gno/views.ts` | frontend switch to the public
views: `AllEventIDs()` discovery, `EventView(id)` + positional
`V.Fields` struct decoding, `ReservationView(id, wallet)` wallet reads,
`CurrentHolders` + `ReservationView`-expression incoming offers;
Render-table parse and all `events[N]…` state expressions deleted |
Phase 4.6: no frontend coupling to realm internal state |
| 2026-12-06 | `web/src/lib/gno/views.test.ts` | decoders pinned
against the vm/qeval_json amino shapes (address fields, zero-value
N-omission), EventView/ReservationView field orders, zero-value →
not-found/null mapping | Phase 4.6 test matrix |
| 2026-12-06 | `README.md`, `web/README.md`, `docs/frontend.md`,
`docs/testing.md`, `handoff.md` | views documented as consumed, live
read path rewritten, counts updated (53 unit + 3 filetests; 47 vitest) |
Phase 4.6 documentation |
| 2026-12-06 | `handoff.md` | record Phase 4.6 push (`deb2fce`,
fast-forward, fetch-verified) + credential store re-provisioned with
a rotated PAT | remote sync restored; state must reflect reality |
| 2026-12-06 | `docs/security.md` | Phase 5 deployment-readiness
review recorded: 17/17 points pass, no code changes required, no
approved financial behavior altered | pre-deployment gate for Onyx |
| 2026-12-06 | `handoff.md` | realm deployed to Onyx
(gno.land/r/g1yuskx…/turnup, tx esMAwCAP7y4…, height 1669082) +
post-deploy view verification recorded | Phase 5 milestone; state
must reflect reality |
| 2026-12-06 | `web/src/lib/buffer-polyfill.ts`, `web/src/main.tsx`,
`web/package.json` | browser Buffer polyfill (new `buffer` dependency)
installed before any gno-js-client import; live reads previously threw
`ReferenceError: Buffer is not defined` in browsers (invisible in Node
vitest) | browser live-mode verification against the deployed realm;
live Explore now renders chain events |
| 2026-12-06 | `web/src/components/app/AppShell.tsx` | nav icons wrapped
in an `<svg>` (NavIcon) - bare `<path>/<circle>` fragments rendered as
invalid DOM children of `<span>` in the mobile bottom tab bar and the
icons silently disappeared | real mobile UI bug found by browser
verification; 0 orphan SVG elements after the fix |
| 2026-12-06 | `docs/frontend.md` | documented the Buffer polyfill
requirement and the mobile icon fix | live-mode browser prerequisites |
| 2026-12-06 | `web/vercel.json` (new), `web/README.md` | Vercel
production config: Vite framework, `npm run build`, `dist/` output, SPA
rewrite for deep links; deployment docs (Root Directory `web`,
env vars, no secrets in bundle - verified by bundle scan) | production
readiness for the owner's Vercel deployment |
| 2026-12-06 | `handoff.md` | live-network E2E results recorded
(111/119 + corrected accounting 6/6, anomaly analysis, chain storage
cost learning ~0.32 GNOT/event, ~0.14 GNOT/reservation) | Phase 5
closure; state must reflect reality |
| 2026-12-07 | `web/src/lib/wallet/WalletProvider.tsx` | Adena-first
connect: the real wallet wins whenever it is injected; demo wallet
only in demo mode and never silently; live mode without Adena = an
explicit error | Phase 4.7: fix "Connect wallet" always landing on the
demo wallet |
| 2026-12-07 | `web/src/lib/wallet/adena.ts` | `adenaInstalled()` +
`detectAdena(timeout)` grace window for slow extension injection;
friendly Adena response-code messages kept | Phase 4.7 wallet
detection |
| 2026-12-07 | `web/src/components/app/ConnectWallet.tsx` (new) |
wallet picker + connect flow: `openConnect()` connects Adena directly
when present, opens the picker only when nothing is detected (Install
link + badged demo option); `openPicker()` for the Profile page's
explicit choice | Phase 4.7 wallet UX |
| 2026-12-07 | `web/src/components/app/WalletButton.tsx` | "Demo"
badge only on demo-wallet chips; connect errors surfaced as toasts |
Phase 4.7 honest labeling |
| 2026-12-07 | `web/src/features/landing/**`,
`web/src/components/landing/**` | responsive + polish pass (hero CTAs
full-width on mobile, small-phone header, event/feature grids, footer
stacking) and micro-interactions (reveal-on-scroll, step-art hover,
card lift, underline draw) - all behind `prefers-reduced-motion` |
Phase 4.7 landing polish |
| 2026-12-07 | repo-wide | every em dash removed from web pages,
components, metadata, docs and realm comments (comments only in
`r/`, no code change; `gno test` + `gno lint` re-run green; also
applied to the Phase 5 content merged in the rebase, including
`docs/security.md` (Phase 5 review section) and `docs/frontend.md`
(Buffer polyfill note)) | Phase 4.7 copy consistency |
| 2026-12-07 | `web/README.md` | env-var table
(name/required/live/description/example with the real Onyx realm path)
+ step-by-step Vercel deployment (Root Directory `web`, Production +
Preview env vars), merged with the Phase 5 Vercel section | Phase 4.7
deployment docs |
| 2026-12-08 | `web/src/lib/wallet/WalletProvider.tsx` | demo wallet
fallback removed: `connect()` is Adena-only (extension check ->
explicit `AddEstablish` approval -> actual `GetAccount` account -> chain
check); missing Adena stays disconnected with an install message;
`WalletKind`, demo session key and simulated latency deleted; 8s
account polling added (address switches followed, session-ending errors
disconnect with a message, transient errors retried) | Phase 4.8
Adena-only connection (user correction: never a silent demo wallet) |
| 2026-12-08 | `web/src/lib/wallet/adena.ts` | `AdenaMissingError`,
`AdenaChainMismatchError`, `isSessionEndingError` (codes 1000/2000/3002
= extension removed, connection deleted, locked/no account),
`adenaPollAccount` for change detection, chain assertion factored out |
Phase 4.8 error taxonomy for every wallet failure mode |
| 2026-12-08 | `web/src/components/app/ConnectWallet.tsx` | demo
wallet option removed from the dialog; Adena-only connect with a clear
not-installed message + install link (adena.app) when the extension is
absent; `openPicker` renamed `openDialog` (no more picker) | Phase 4.8
no fallback wallet in the UI |
| 2026-12-08 | `web/src/components/app/WalletButton.tsx`,
`web/src/features/profile/ProfilePage.tsx` | Demo badge, demo balance
hook and simulated-balance copy removed; the chip/profile show only the
real Adena account; demo data mode relabeled "Preview (simulated)" |
Phase 4.8 honest wallet surfaces |
| 2026-12-08 | `web/src/lib/wallet/useDemoBalance.ts` | deleted
(no wallet ever reads the demo dataset for a balance) | Phase 4.8 |
| 2026-12-08 | `web/src/lib/demo/{user,events,store}.ts` | comments
copy: "demo wallet" -> "demo persona"; `DEMO_WALLET` documented as a
dataset attribute only - never connectable, never signs, never submits |
Phase 4.8 preview is data, not a wallet |
| 2026-12-08 | `web/src/lib/wallet/WalletProvider.test.tsx` | new,
12 tests: never connects a demo wallet when Adena is unavailable;
connects the actual account after the approval prompt; rejected /
locked / no-account / chain-mismatch / network-error all stay
disconnected; account switch followed; mid-session lock disconnects;
transient poll errors ignored; live mode default with realm path |
Phase 4.8 pinning the Adena-only contract |
| 2026-12-08 | `web/.env.example`, `web/README.md` |
`VITE_REALM_PATH` set to the deployed Onyx realm
(`gno.land/r/g1yuskx807uvzwryy5eg559mxrnrg55hxrwsnspr/turnup`);
README mode table updated (Live default, Preview explicit) | Phase 4.8
correct Vercel env configuration |
| 2026-12-08 | `web/src/lib/config.ts` | `REALM_PATH` now defaults
in code to the deployed Onyx realm (env var overrides; explicit empty
forces preview) - a build with zero env vars runs live by default |
Phase 4.9: live Vercel site previously fell into preview mode with a
"realm not deployed yet" badge because no env vars were set |
| 2026-12-08 | `web/src/features/landing/sections/EventPreview.tsx` |
landing "What's on TurnUp" now reads the realm's current events from
Onyx (joinable first, newest first; "Live · Onyx testnet" badge;
SkeletonCard loaders; on chain error shows the labeled simulated
preview with an explanatory note) - the unconditional "Demo data ·
realm not deployed yet" badge is gone | Phase 4.9 honest live
landing |
| 2026-12-08 | `web/src/lib/config.test.ts` | new, 3 tests: default
with no env resolves to the deployed realm + Onyx RPC + `onyx-1`;
explicit empty `VITE_REALM_PATH` forces preview; custom value
overrides | Phase 4.9 pinning live-by-default |
| 2026-12-08 | `web/src/lib/wallet/WalletProvider.test.tsx` | the
no-silent-demo-wallet test now forces preview mode explicitly via
`localStorage` instead of relying on the old empty-realm default |
Phase 4.9 decouple test from config default |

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
- Frontend: 233/233 vitest tests pass (2 opt-in live-smoke tests skipped),
  `tsc -b` + vite production build clean.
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
    error for chain refreshes, 20s live refetch, lifecycle transition tests,
    Profile mobile fixes - see the File change log above.
  - Phase 4.12 build repair (`fc4631c`, pushed 2026-12-12, verified on
    the remote): fix(web): repair the `tsc -b` break that had failed
    every Vercel build since `deabbf8` and kept production on the 4.11
    bundle - see the BUILD REPAIR row in the File change log.
  - Phase 4.13 (this session): feat(web): migrate the create-form
    location autocomplete from Google Places to Geoapify
    (`VITE_GEOAPIFY_API_KEY`) - see the GEOAPIFY MIGRATION row in the
    File change log.
  - Phase 4.14 (this session): fix(web): keep the confirmed
    CreateEvent transaction when the chain is slow to list the event
    (created-unlisted screen + read-only "Find my event" retry,
    positive-match-only discovery, faster outage error cards) - see
    the CREATE-FLOW RELIABILITY row in the File change log.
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
  `Everything up-to-date`. Phase 4.12 (fix tip `deabbf8`, build repair
  `fc4631c`) verified on the remote via `git ls-remote` on 2026-12-12
  after re-provisioning the credential store with a fresh fine-grained
  PAT (the sandbox store file does not survive sandbox recycling);
  authenticated `git push origin main` returns `Everything up-to-date`.
  DEPLOYMENT NOTE (RESOLVED 2026-12-12): production had kept serving
  the Phase 4.11 bundle (`index-BRI8yPIa.js`) because every Vercel
  build since `deabbf8` failed at `tsc -b` on three test-file type
  errors (see the BUILD REPAIR row in the File change log); the owner
  pasted the failed Vercel build log, which exposed it. Fixed by
  `fc4631c` (pushed, remote tip verified); the Vercel build succeeded
  and production (turnupnow.vercel.app) now serves the Phase 4.12
  bundle: `index-DlfEnjaw.js`, and the deployed
  `QueryStates-JcQcrEhh.js` chunk verified live to contain "Live
  refresh paused - the chain is slow to answer. Showing the last known
  state." Homepage HTTP 200. Remaining owner action (updated by the
  Phase 4.13 Geoapify migration): set `VITE_GEOAPIFY_API_KEY` in the
  Vercel project environment (free geoapify.com key, URL-restricted
  to the deployment domains) and redeploy to turn on location
  suggestions; remove the now-unused `VITE_GOOGLE_MAPS_API_KEY` if it
  was ever set. The app keeps manual location entry until then;
  setup steps in `web/README.md`.
  Phase 4.13 (`fe284de`) built on Vercel and verified live on
  2026-12-12: production serves `index-BaUwXHJt.js` and the lazy
  `geoapify-u1Xrk3aj.js` provider chunk; the deployed create-page
  chunk contains the Geoapify hint and zero occurrences of the old
  "Google Maps suggestions" string.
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
