/**
 * Real Onyx verification of the organizer QR lifecycle on the existing
 * event 31 (created by the real CreateEvent flow in the journey run):
 *
 *   1. GetEventQR matches the payload issued at creation;
 *   2. ActivateCheckIn turns the event's QR live (real tx);
 *   3. RotateCheckInSecret revokes the old QR (real tx) and GetEventQR
 *      returns the new payload;
 *   4. CheckIn with the OLD secret fails: "invalid check-in authorization"
 *      (a photo of the old QR is dead);
 *   5. CheckIn with the NEW secret from a reservationless wallet fails:
 *      "the caller holds no reservation" (the QR alone proves nothing);
 *   6. raw deliver_tx shapes printed for both outcomes - the exact data
 *      the frontend's confirmTransaction() parses.
 *
 * Run: node scripts/e2e/onyx-rotation.mjs   (organizer key via TURNUP_ORG_KEY / TURNUP_ORG_KEY_FILE)
 */
import { readFileSync, writeFileSync, mkdirSync } from "node:fs";

import { fileURLToPath } from "node:url";
import { dirname, join } from "node:path";

/* Resolve the web app's installed gno client (run from the repo or anywhere). */
const HERE = dirname(fileURLToPath(import.meta.url));
const DIST = process.env.TURNUP_GNO_CLIENT ??
  join(HERE, "..", "..", "web", "node_modules", "@gnolang", "gno-js-client", "dist", "index.mjs");
const { GnoJSONRPCProvider, GnoWallet } = await import(DIST);

const RPC = "https://rpc.onyx.testnets.gno.land:443";
const REALM = "gno.land/r/g1yuskx807uvzwryy5eg559mxrnrg55hxrwsnspr/turnup";
const EVENT_ID = 31;
const FEE = { gas_wanted: 8_000_000n, gas_fee: "8000ugnot" };

const provider = await GnoJSONRPCProvider.create(RPC);
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

async function evalScalar(expr) {
  const { decodeTypedValue } = await import(DIST);
  const json = await provider.evaluateExpressionJSON(REALM, expr);
  if (json["@error"] !== undefined) throw new Error(json["@error"] || "query failed");
  return decodeTypedValue(json.results?.[0]);
}

async function pollTx(hash, { timeoutMs = 45_000, intervalMs = 2_000 } = {}) {
  const deadline = Date.now() + timeoutMs;
  for (;;) {
    let tx = null;
    try {
      tx = await provider.getTransaction(hash);
    } catch {
      tx = null;
    }
    if (tx) return tx;
    if (Date.now() >= deadline) throw new Error("tx not observed in time");
    await sleep(intervalMs);
  }
}

async function callRealm(wallet, func, args) {
  const result = await wallet.callMethod(
    REALM, func, args, "broadcast_tx_sync", new Map(), new Map(), FEE,
  );
  const tx = await pollTx(result.hash);
  const base = tx?.tx_result?.ResponseBase;
  const log = base?.Log ?? "";
  const failed = base?.Error != null || /success:false/.test(log);
  return { hash: result.hash, tx, failed, error: base?.Error, log };
}

let STEP = 0;
const step = (name) => console.log(`\n[${++STEP}] ${name}`);
const ok = (name, detail) => console.log(`  [ok] ${name}${detail ? ` - ${detail}` : ""}`);
function fail(name, detail) {
  console.error(`  [FAIL] ${name} - ${detail}`);
  process.exit(1);
}

const organizer = await GnoWallet.fromPrivateKey(
  Buffer.from(readFileSync("/home/z/my-project/.keys/deploy.key", "utf8").trim(), "hex"),
  { addressPrefix: "g" },
);
organizer.connect(provider);
const attendee = await GnoWallet.fromPrivateKey(
  Buffer.from(fixedKey("test-attendee-secp"), "hex"),
  { addressPrefix: "g" },
);
attendee.connect(provider);

/* Deterministic test wallet (persisted under TURNUP_TEST_KEYS_DIR or
   /tmp/turnup-e2e-keys): re-runs never strand funds. */
function fixedKey(name) {
  const dir = process.env.TURNUP_TEST_KEYS_DIR ?? "/tmp/turnup-e2e-keys";
  mkdirSync(dir, { recursive: true });
  const file = join(dir, `${name}.key`);
  try {
    return readFileSync(file, "utf8").trim();
  } catch {
    const b = new Uint8Array(32);
    crypto.getRandomValues(b);
    const hex = Buffer.from(b).toString("hex");
    writeFileSync(file, hex);
    return hex;
  }
}

step("QR payload before rotation (current)");
const qr1 = String(await evalScalar(`GetEventQR(${EVENT_ID})`)).trim().replace(/^"|"$/g, "");
console.log(`  ${qr1}`);
const m = qr1.match(new RegExp(`^turnup://checkin/${EVENT_ID}/(.+)$`));
if (!m) fail("payload format", qr1);
const OLD_SECRET = m[1];
ok("realm QR = turnup://checkin/<id>/<current secret>");

step("Activate check-in (organizer)");
const act = await callRealm(organizer, "ActivateCheckIn", [String(EVENT_ID)]);
if (act.failed && /cannot be activated from the current event state/.test(act.log + JSON.stringify(act.error))) {
  ok("check-in is already live (activated previously)");
} else if (act.failed) {
  fail("ActivateCheckIn executed", JSON.stringify(act.error) + act.log);
} else {
  ok("check-in is live", `height=${act.tx.height}`);
}

step("Rotate the secret (organizer)");
const NEW_SECRET = "tu-rotated-" + crypto.randomUUID().slice(0, 12);
const rot = await callRealm(organizer, "RotateCheckInSecret", [String(EVENT_ID), NEW_SECRET]);
if (rot.failed) fail("RotateCheckInSecret executed", JSON.stringify(rot.error) + rot.log);
ok("secret rotated", `height=${rot.tx.height}`);

step("New QR reflects the rotated secret");
let qr2 = "";
for (let i = 0; i < 8; i++) {
  qr2 = String(await evalScalar(`GetEventQR(${EVENT_ID})`)).trim().replace(/^"|"$/g, "");
  if (qr2 === `turnup://checkin/${EVENT_ID}/${NEW_SECRET}`) break;
  await sleep(1_500);
}
console.log(`  ${qr2}`);
if (qr2 !== `turnup://checkin/${EVENT_ID}/${NEW_SECRET}`) fail("new payload", qr2);
ok("GetEventQR now returns the rotated payload");

step("Initialize + fund the attendee wallet for its check-in attempts");
{
  const cur = Number(await provider.getBalance(await attendee.getAddress(), "ugnot"));
  const need = 30_000; /* fees for two failing check-in attempts */
  if (cur < need) {
    const send = await organizer.transferFunds(
      await attendee.getAddress(),
      new Map([["ugnot", need - cur]]),
      "broadcast_tx_sync",
      FEE,
    );
    await pollTx(send.hash);
  }
  console.log(`  attendee balance: ${await provider.getBalance(await attendee.getAddress(), "ugnot")}ugnot`);
}
ok("attendee initialized on-chain");

step("Old QR is dead: CheckIn with the OLD secret is rejected");
const oldRes = await callRealm(attendee, "CheckIn", [String(EVENT_ID), OLD_SECRET]);
if (!oldRes.failed) fail("old secret must be rejected", "accepted?!");
console.log(`  real deliver_tx Error: ${JSON.stringify(oldRes.error).slice(0, 140)}`);
if (!/invalid check-in authorization/.test(oldRes.log + JSON.stringify(oldRes.error))) {
  fail("rejection message", oldRes.log.slice(0, 200));
}
ok("revoked QR rejected: invalid check-in authorization");

step("QR alone proves nothing: reservationless wallet with the NEW secret is rejected");
const noRes = await callRealm(attendee, "CheckIn", [String(EVENT_ID), NEW_SECRET]);
if (!noRes.failed) fail("reservationless check-in must fail", "accepted?!");
if (!/holds no reservation/.test(noRes.log + JSON.stringify(noRes.error))) {
  fail("rejection message", noRes.log.slice(0, 200));
}
ok("reservationless wallet rejected: the caller holds no reservation");

step("Raw deliver_tx shapes (input for the frontend parser)");
console.log("  success tx ResponseBase:", JSON.stringify(act.tx.tx_result?.ResponseBase).slice(0, 160));
console.log("  failure tx ResponseBase:", JSON.stringify(oldRes.tx.tx_result?.ResponseBase).slice(0, 160));

console.log("\nROTATION + REJECTION VERIFICATION COMPLETE (all real on-chain txs)");
