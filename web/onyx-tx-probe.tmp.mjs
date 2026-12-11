/**
 * Probe the Onyx RPC transaction-confirmation path used by the web app.
 *
 * Answers, against the REAL chain:
 *  1. Does GnoJSONRPCProvider.getTransaction() find a genuinely committed tx?
 *  2. What does a "not found" hash do (throw / resolve)?
 *  3. What is the exact response shape (does tx_result.ResponseBase match)?
 *  4. How long does one round-trip take?
 */
import { GnoJSONRPCProvider } from "@gnolang/gno-js-client";
import crypto from "node:crypto";

const RPC = "https://rpc.onyx.testnets.gno.land:443";

const provider = await GnoJSONRPCProvider.create(RPC);

async function jsonRpc(method, params) {
  const res = await fetch(RPC, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ jsonrpc: "2.0", id: 1, method, params }),
  });
  return res.json();
}

// 1. Find the latest height
const status = await jsonRpc("status", {});
const latest = Number(status.result.sync_info.latest_block_height);
console.log("latest height:", latest);

// 2. Scan recent blocks for transactions (block carries base64 txs)
let found = null;
for (let h = latest; h > latest - 40 && !found; h--) {
  const b = await jsonRpc("block", { height: h });
  const txs = b?.result?.block?.data?.txs ?? [];
  if (txs.length > 0) {
    found = { height: h, txB64: txs[0], total: txs.length };
  }
}
if (!found) {
  console.log("NO TRANSACTIONS found in the last 40 blocks - retry or widen scan");
  process.exit(0);
}
const txBytes = Buffer.from(found.txB64, "base64");
const txHash = crypto.createHash("sha256").update(txBytes).digest("hex");
console.log(`block ${found.height} has ${found.total} tx(s); testing hash ${txHash}`);

// 3. THE APP'S EXACT CODE PATH: provider.getTransaction(hexHash)
let t0 = Date.now();
try {
  const tx = await provider.getTransaction(txHash);
  console.log(`getTransaction RESOLVED in ${Date.now() - t0}ms`);
  console.log("keys:", Object.keys(tx));
  console.log("height:", tx.height);
  console.log("tx_result keys:", Object.keys(tx.tx_result ?? {}));
  console.log("ResponseBase:", JSON.stringify(tx.tx_result?.ResponseBase)?.slice(0, 300));
} catch (e) {
  console.log(`getTransaction THREW in ${Date.now() - t0}ms:`, e?.name, "-", String(e?.message).slice(0, 300));
}

// 4. Bogus hash: 64 hex zeros -> what happens?
const bogus = "00".repeat(32);
t0 = Date.now();
try {
  const tx = await provider.getTransaction(bogus);
  console.log(`BOGUS hash RESOLVED in ${Date.now() - t0}ms:`, JSON.stringify(tx).slice(0, 200));
} catch (e) {
  console.log(`BOGUS hash THREW in ${Date.now() - t0}ms:`, e?.name, "-", String(e?.message).slice(0, 300));
}

// 5. Raw JSON-RPC shape for the tx method (what the client sends under the hood)
const params = { hash: Buffer.from(txHash, "hex").toString("base64"), prove: false };
const raw = await jsonRpc("tx", params);
console.log("raw tx response keys:", Object.keys(raw.result ?? raw));
console.log("raw result.result:", JSON.stringify(raw.result?.result ?? raw.result ?? raw.error).slice(0, 400));
process.exit(0);
