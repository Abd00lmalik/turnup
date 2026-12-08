/**
 * Real Onyx journey verification for TurnUp - NO MOCKS.
 *
 * Exercises the exact transaction lifecycle the frontend implements,
 * against the real deployed realm, with real signed transactions:
 *
 *   1. organizer (the realm deployer key) creates an event (client-generated
 *      check-in secret) and the tx is confirmed by polling the RPC `tx`
 *      endpoint by hash - the same code path as confirmTransaction();
 *   2. the new event is discovered by diffing EventsByOrganizer;
 *   3. GetEventQR(newID) must equal turnup://checkin/<id>/<secret>;
 *   4. a fresh attendee wallet is funded and Reserves; state verified;
 *   5. the organizer activates check-in; attendee checks in with the QR
 *      payload; deposit refunded in the same tx; state verified;
 *   6. duplicate check-in is rejected by the realm;
 *   7. rotating the secret revokes the old QR (old secret fails);
 *   8. a reservationless wallet cannot check in;
 *   9. raw deliver_tx shapes are printed for the committed and the failed
 *      tx so the frontend's parsing assumptions are verified against real
 *      node responses.
 *
 * Run: node scripts/e2e/onyx-journey.mjs   (organizer key via TURNUP_ORG_KEY / TURNUP_ORG_KEY_FILE)
 */
import { readFileSync, writeFileSync, mkdirSync } from "node:fs";

import { fileURLToPath } from "node:url";
import { dirname, join } from "node:path";

/* Resolve the web app's installed gno client (run from the repo or anywhere). */
const HERE = dirname(fileURLToPath(import.meta.url));
const DIST = process.env.TURNUP_GNO_CLIENT ??
  join(HERE, "..", "..", "web", "node_modules", "@gnolang", "gno-js-client", "dist", "index.mjs");
const { GnoJSONRPCProvider, GnoWallet, decodeTypedValue } = await import(DIST);

const RPC = "https://rpc.onyx.testnets.gno.land:443";
const REALM = "gno.land/r/g1yuskx807uvzwryy5eg559mxrnrg55hxrwsnspr/turnup";
const EXPECTED_ORG = "g1yuskx807uvzwryy5eg559mxrnrg55hxrwsnspr";
const UGNOT = 1_000_000; // 1 GNOT
/** Onyx min gas price is 1ugnot/1000gas, charged flat as the declared gas_fee. */
const FEE = { gas_wanted: 8_000_000n, gas_fee: "8000ugnot" };   // CreateEvent
const SMALL_FEE = { gas_wanted: 5_000_000n, gas_fee: "5000ugnot" }; // other calls (realm gas is ~3-4M)

const provider = await GnoJSONRPCProvider.create(RPC);

/* ---------- helpers ---------- */
let STEP = 0;
const ok = (name, detail) => console.log(`  [ok] ${name}${detail ? ` - ${detail}` : ""}`);
const step = (name) => console.log(`\n[${++STEP}] ${name}`);
const fail = (name, detail) => {
  console.error(`  [FAIL] ${name} - ${detail}`);
  process.exitCode = 1;
  throw new Error(detail);
};

const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

/** q_eval a realm expression (string result). */
async function evalRealm(expr) {
  return provider.evaluateExpression(REALM, expr);
}

/* The frontend's exact decoders (views.ts evalArray / evalScalar / struct fields). */
async function evalArray(expr) {
  const json = await provider.evaluateExpressionJSON(REALM, expr);
  if (json["@error"] !== undefined) throw new Error(json["@error"] || "query failed");
  const first = json.results?.[0];
  const list = first?.V?.Base?.List;
  if (!Array.isArray(list)) throw new Error("query returned an unexpected shape");
  return list.map((tv) => decodeTypedValue(tv));
}

async function evalScalar(expr) {
  const json = await provider.evaluateExpressionJSON(REALM, expr);
  if (json["@error"] !== undefined) throw new Error(json["@error"] || "query failed");
  const first = json.results?.[0];
  if (!first) throw new Error("query returned no results");
  return decodeTypedValue(first);
}

async function evalStructFields(expr) {
  const json = await provider.evaluateExpressionJSON(REALM, expr);
  if (json["@error"] !== undefined) throw new Error(json["@error"] || "query failed");
  const first = json.results?.[0];
  const fields = first?.V?.Fields;
  if (!Array.isArray(fields)) throw new Error("query did not return a struct value");
  return fields.map((tv) => decodeTypedValue(tv));
}

/** EventsByOrganizer exactly as fetchOrganizerEventIdsLive. */
async function organizerEventIds(addr) {
  return (await evalArray(`EventsByOrganizer(address("${addr}"))`)).map(Number);
}

/** GetEventQR exactly as fetchEventQRLive. */
async function eventQR(id) {
  return String(await evalScalar(`GetEventQR(${id})`)).trim().replace(/^"|"$/g, "");
}

/** ReservationView's State field (order: State, Deposit, OfferedTo, CreatedAt, CheckedInAt). */
async function reservationState(eventId, addr) {
  const f = await evalStructFields(`ReservationView(${eventId}, address("${addr}"))`);
  return Number(f[0]);
}

/** Poll the RPC `tx` endpoint by hash, mirroring confirmTransaction(). */
async function pollTx(hash, { timeoutMs = 45_000, intervalMs = 2_000 } = {}) {
  const deadline = Date.now() + timeoutMs;
  for (;;) {
    let tx = null;
    try {
      tx = await provider.getTransaction(hash);
    } catch {
      tx = null; /* not committed yet */
    }
    if (tx) return tx;
    if (Date.now() >= deadline) throw new Error("tx not observed in time");
    await sleep(intervalMs);
  }
}

/** Broadcast a realm call (sync) then confirm by polling the tx endpoint
 *  by hash - the exact path the frontend's confirmTransaction() takes. */
async function callRealm(wallet, func, args, funds, fee = SMALL_FEE) {
  const result = await wallet.callMethod(
    REALM, func, args, "broadcast_tx_sync",
    funds, new Map(), fee,
  );
  const hash = result?.hash;
  if (!hash) throw new Error(`no hash returned from broadcast (${func})`);
  const tx = await pollTx(hash);
  const base = tx?.tx_result?.ResponseBase;
  const log = base?.Log ?? "";
  const failed = base?.Error != null || /success:false/.test(log);
  return { hash, tx, failed, error: base?.Error, log };
}

/** Random secret, mirroring tx.ts generateCheckInSecret (>= 8 chars). */
function genSecret() {
  const b = new Uint8Array(16);
  crypto.getRandomValues(b);
  return "tu-" + [...b].map((x) => x.toString(36).padStart(2, "0")).join("").slice(0, 22);
}

async function balanceOf(addr) {
  const n = await provider.getBalance(addr, "ugnot");
  return `${Number(n)}ugnot`;
}

/* ---------- wallets ---------- */
/* The deployer/organizer key: hex via TURNUP_ORG_KEY, or a hex-only file
   via TURNUP_ORG_KEY_FILE. NEVER commit the key itself. */
const ORG_KEY = (process.env.TURNUP_ORG_KEY ?? readFileSync(process.env.TURNUP_ORG_KEY_FILE ?? "/home/z/my-project/.keys/deploy.key", "utf8").trim());
const organizer = await GnoWallet.fromPrivateKey(
  Buffer.from(ORG_KEY, "hex"), { addressPrefix: "g" },
);
organizer.connect(provider);

/* Deterministic test wallets (persisted): re-runs never strand funds. */
function fixedKey(name) {
  const path = process.env.TURNUP_TEST_KEYS_DIR ?? "/tmp/turnup-e2e-keys/" ;
  const file = join(path, `${name}.key`);
  try {
    return readFileSync(path, "utf8").trim();
  } catch {
    const b = new Uint8Array(32);
    crypto.getRandomValues(b);
    const hex = Buffer.from(b).toString("hex");
    writeFileSync(file, hex);
    return hex;
  }
}
const attendee = await GnoWallet.fromPrivateKey(
  Buffer.from(fixedKey("test-attendee-secp"), "hex"), { addressPrefix: "g" },
);
attendee.connect(provider);

const stranger = await GnoWallet.fromPrivateKey(
  Buffer.from(fixedKey("test-stranger-secp"), "hex"), { addressPrefix: "g" },
);
stranger.connect(provider);

/* ================= journey ================= */

step("Wallet identities");
const orgAddr = await organizer.getAddress();
const attAddr = await attendee.getAddress();
const strAddr = await stranger.getAddress();
console.log(`  organizer: ${orgAddr}`);
console.log(`  attendee : ${attAddr}`);
console.log(`  stranger : ${strAddr}`);
if (orgAddr !== EXPECTED_ORG) fail("organizer key is the realm deployer", `${orgAddr} != ${EXPECTED_ORG}`);
ok("provided key is the realm deployer wallet");

/* Initialize the stranger's on-chain account (a failed check-in still
   needs a signed tx, which needs an account number). */
{
  const cur = Number(await provider.getBalance(strAddr, "ugnot"));
  if (cur < 20_000) {
    const send = await organizer.transferFunds(strAddr, new Map([["ugnot", 20_000 - cur]]), "broadcast_tx_sync", SMALL_FEE);
    await pollTx(send.hash);
    console.log(`  stranger initialized: ${await provider.getBalance(strAddr, "ugnot")}ugnot`);
  }
}

step("Chain + realm state before the journey");
const status = await provider.getStatus();
console.log(`  chain: ${status.node_info.network}`);
if (status.node_info.network !== "onyx-1") fail("on Onyx", status.node_info.network);
ok("connected to onyx-1");
const orgBalance = await balanceOf(orgAddr);
console.log(`  organizer balance: ${orgBalance}`);
const beforeIds = await organizerEventIds(orgAddr);
console.log(`  organizer events before: [${beforeIds.join(", ")}]`);

step("Attendee funding (bank send from organizer, only if needed)");
const DEPOSIT = 500_000; // 0.5 GNOT
const NEED = DEPOSIT + 1_500_000; // deposit + fees + reservation storage deposit (generous: recoverable)
{
  let cur = Number((await balanceOf(attAddr)).replace("ugnot", ""));
  if (cur < NEED) {
    const sendAmt = NEED - cur;
    const fundRes = await organizer.transferFunds(attAddr, new Map([["ugnot", sendAmt]]), "broadcast_tx_sync", SMALL_FEE).catch((e) => ({ error: String(e) }));
    if (fundRes?.hash) {
      await pollTx(fundRes.hash);
    }
  }
}
let attBal = await balanceOf(attAddr);
console.log(`  attendee balance: ${attBal}`);
if (Number(attBal.replace("ugnot", "")) < NEED - 10_000) fail("attendee funded", attBal);
ok("attendee funded");

step("Create event (organizer signs, tx confirmed by hash polling)");
const now = Math.floor(Date.now() / 1000);
const secret = genSecret();
const evName = `Onyx Journey ${new Date(now * 1000).toISOString().slice(11, 19)}`;
const deposit = DEPOSIT;
const create = {
  name: evName,
  description: "Automated real-journey verification event (safe to settle/cancel)",
  eventTime: now + 3_600,
  location: "Lisbon",
  onlineDetails: "",
  depositUgnot: deposit,
  capacity: 5,
  reservationCutoff: now + 30,  // strictly future, and not after checkInOpen
  checkInOpen: now + 60,        // 1 min out; the chain clock lags wall clock
  endTime: now + 7_200,
  policy: 1, // attendees
  beneficiary: "",
  checkInSecret: secret,
};
const createRes = await callRealm(organizer, "CreateEvent", [
  create.name, create.description, String(create.eventTime), create.location,
  create.onlineDetails, String(create.depositUgnot), String(create.capacity),
  String(create.reservationCutoff), String(create.checkInOpen),
  String(create.endTime), String(create.policy), create.beneficiary, secret,
], undefined, FEE);
if (createRes.failed) fail("CreateEvent committed + executed", JSON.stringify(createRes.error) + " " + createRes.log);
ok("CreateEvent committed", `height=${createRes.tx.height} hash=${createRes.hash.slice(0, 16)}…`);
console.log(`  deliver_tx Log (real): ${(createRes.tx.tx_result?.ResponseBase?.Log || "").slice(0, 120)}`);

step("Discover the new event by ID (frontend diff logic)");
let newId = null;
for (let i = 0; i < 12; i++) {
  const ids = await organizerEventIds(orgAddr);
  const fresh = ids.filter((id) => !beforeIds.includes(id));
  for (const id of fresh) {
    const qr = await eventQR(id);
    if (qr === `turnup://checkin/${id}/${secret}`) { newId = id; break; }
  }
  if (newId !== null) break;
  await sleep(2_000);
}
if (newId === null) fail("new event discovered by organizer diff", "not found in 12 tries");
ok(`new event discovered: ID ${newId}`);

step("QR payload correctness (GetEventQR)");
const qr1 = await eventQR(newId);
console.log(`  realm QR: ${qr1}`);
if (qr1 !== `turnup://checkin/${newId}/${secret}`) fail("QR = turnup://checkin/<id>/<secret>", qr1);
ok("QR payload contains the real event ID and the client-generated secret");

step("Reservation (attendee signs, deposit attached, state verified)");
const reserveRes = await callRealm(attendee, "Reserve", [String(newId)],
  new Map([["ugnot", create.depositUgnot]]));
if (reserveRes.failed) fail("Reserve committed + executed", JSON.stringify(reserveRes.error) + " " + reserveRes.log);
ok("Reserve committed", `height=${reserveRes.tx.height}`);
let resState = 0;
for (let i = 0; i < 8; i++) {
  resState = await reservationState(newId, attAddr);
  if (resState === 1) break; /* Active */
  await sleep(1_500);
}
console.log(`  ReservationView state: ${resState} (1 = Active)`);
if (resState !== 1) fail("reservation Active on-chain", `state=${resState}`);
ok("reservation is Active on-chain");
attBal = await balanceOf(attAddr);
console.log(`  attendee balance after reserve: ${attBal}`);

step("Activate check-in (organizer)");
/* the check-in window opens at now+10s - wait for it like the organizer UI does */
{
  /* wait until 20s past the on-chain opening time (chain clock lags wall clock) */
  const opensAt = (now + 60 + 20) * 1000;
  const wait = opensAt - Date.now();
  if (wait > 0) {
    console.log(`  waiting ${(wait / 1000).toFixed(0)}s for the check-in window to open…`);
    await sleep(wait);
  }
}
const actRes = await callRealm(organizer, "ActivateCheckIn", [String(newId)]);
if (actRes.failed) fail("ActivateCheckIn committed + executed", JSON.stringify(actRes.error) + " " + actRes.log);
ok("check-in is live", `height=${actRes.tx.height}`);

step("Check-in with the QR payload secret (attendee, refund in same tx)");
const balBefore = attBal;
const checkRes = await callRealm(attendee, "CheckIn", [String(newId), secret]);
if (checkRes.failed) fail("CheckIn committed + executed", JSON.stringify(checkRes.error) + " " + checkRes.log);
ok("CheckIn committed", `height=${checkRes.tx.height}`);
for (let i = 0; i < 8; i++) {
  resState = await reservationState(newId, attAddr);
  if (resState === 2) break; /* CheckedIn */
  await sleep(1_500);
}
if (resState !== 2) fail("reservation CheckedIn on-chain", `state=${resState}`);
ok("reservation is CheckedIn on-chain (2)");
attBal = await balanceOf(attAddr);
console.log(`  attendee balance: ${balBefore} -> ${attBal} (deposit refunded, fee paid)`);
const beforeN = Number(balBefore.replace("ugnot", ""));
const afterN = Number(attBal.replace("ugnot", ""));
if (afterN - beforeN < deposit - 100_000 || afterN - beforeN > deposit) {
  fail("deposit refunded in the same tx", `delta=${afterN - beforeN}`);
}
ok(`refund received (net ${afterN - beforeN} ugnot after the fee)`);

step("Duplicate check-in is rejected by the realm");
const dupRes = await callRealm(attendee, "CheckIn", [String(newId), secret]);
if (!dupRes.failed) fail("duplicate check-in must fail", "deliver_tx reported success?!");
console.log(`  real deliver_tx Error: ${JSON.stringify(dupRes.error).slice(0, 120)}`);
console.log(`  real deliver_tx Log: ${(dupRes.log || "").slice(0, 160)}`);
ok("duplicate check-in failed on-chain (commit + failed execution, as the frontend parses)");

step("Rotate the secret (organizer) - old QR revoked");
const newSecret = genSecret();
const rotRes = await callRealm(organizer, "RotateCheckInSecret", [String(newId), newSecret]);
if (rotRes.failed) fail("RotateCheckInSecret committed + executed", JSON.stringify(rotRes.error) + " " + rotRes.log);
ok("secret rotated");
let qr2 = "";
for (let i = 0; i < 8; i++) {
  qr2 = await eventQR(newId);
  if (qr2 === `turnup://checkin/${newId}/${newSecret}`) break;
  await sleep(1_500);
}
console.log(`  new realm QR: ${qr2}`);
if (qr2 !== `turnup://checkin/${newId}/${newSecret}`) fail("new QR reflects the rotated secret", qr2);
ok("GetEventQR now returns the new payload");
const oldQrRes = await callRealm(attendee, "CheckIn", [String(newId), secret]);
if (!oldQrRes.failed) fail("old QR must be revoked", "old secret still worked?!");
if (!/invalid check-in authorization/.test(oldQrRes.log || JSON.stringify(oldQrRes.error))) {
  fail("revocation error surfaced", oldQrRes.log);
}
ok("old secret rejected: invalid check-in authorization");

step("Reservationless wallet cannot check in (stranger)");
const strRes = await callRealm(stranger, "CheckIn", [String(newId), newSecret]);
if (!strRes.failed) fail("stranger check-in must fail", "no reservation required?!");
if (!/holds no reservation/.test(strRes.log || JSON.stringify(strRes.error))) {
  fail("no-reservation error surfaced", strRes.log);
}
ok("reservationless wallet rejected: the caller holds no reservation");

step("Raw deliver_tx shapes for the frontend parser (committed + failed)");
console.log("  committed tx tx_result.ResponseBase:", JSON.stringify(createRes.tx.tx_result?.ResponseBase).slice(0, 200));
console.log("  failed tx tx_result.ResponseBase:", JSON.stringify(dupRes.tx.tx_result?.ResponseBase).slice(0, 200));

step("Summary");
console.log(`
  Event ${newId} "${evName}" is live on Onyx with the rotated QR payload.
  All journey steps passed. The event self-expires (endTime in 2h) and can be
  settled by anyone afterwards; it is clearly labeled as an automated test.
`);
console.log("JOURNEY COMPLETE - ALL REAL CHECKS PASSED");
