/**
 * Adena wallet adapter - Phase 4E.
 *
 * Adena is the primary browser-extension wallet for Gno.land. This adapter
 * wraps the documented `window.adena` injection API
 * (https://docs.adena.app - AddEstablish / GetAccount / DoContract) and
 * maps every documented response code to a user-facing message.
 *
 * No EVM assumptions anywhere: addresses are g1…, transactions are
 * `/vm.m_call` realm calls on the configured chain.
 */

import { CHAIN_ID, REALM_PATH } from "@/lib/config";
import { normalizeTxHash, parseRealmFailureLog } from "@/lib/gno/txhash";

export interface AdenaAccount {
  address: string;
  coins: string;
  chainId: string;
  accountNumber?: string;
  sequence?: string;
  status?: string;
}

interface AdenaResponseBase {
  code: number;
  status: string;
  type: string;
  message: string;
  data?: unknown;
}

/**
 * The wallet relays different data shapes per call: account reads carry
 * the account, DoContract success carries the broadcast result, and
 * failures may carry the chain's own `error`/`log` (docs.adena.app /
 * integrations/errors). `data` is therefore `unknown` here and each
 * consumer narrows it for its own call.
 */
export type AdenaResponse = AdenaResponseBase;

export interface AdenaApi {
  AddEstablish(siteName: string): Promise<AdenaResponse>;
  GetAccount(): Promise<AdenaResponse>;
  DoContract(params: {
    messages: Array<{
      type: string;
      value: Record<string, unknown>;
    }>;
    gasFee: number;
    gasWanted: number;
  }): Promise<AdenaResponse>;
}

declare global {
  interface Window {
    adena?: AdenaApi;
  }
}

/**
 * User-facing messages keyed by the documented `code` alone (docs.adena.app/
 * integrations/errors). Overloaded codes (4001 covers ALREADY_CONNECTED,
 * TRANSACTION_FAILED, NETWORK_TIMEOUT and more) get their per-type text in
 * TYPE_MESSAGES instead.
 */
const CODE_MESSAGES: Record<string, string> = {
  "1000": "Adena is not connected to this site yet. Connect first.",
  "1001": "Another Adena request is still open. Answer it first.",
  "1002": "The request format was rejected by Adena.",
  "1003": "The multisig request is invalid (signers).",
  "1005": "The multisig threshold is invalid.",
  "2000": "Your Adena wallet is locked. Unlock it and try again.",
  "3001": "The connected account does not match the caller.",
  "3002": "No account found in Adena. Create or restore one.",
  "4000": "Request rejected in your wallet.",
  "4001": "Adena could not execute the request.",
  "4005": "This request type is not supported by Adena.",
  "9000": "Adena reported an unexpected error.",
};

/** Type-aware texts for the overloaded codes (code:type -> message). */
const TYPE_MESSAGES: Record<string, string> = {
  "4001:ALREADY_CONNECTED": "The wallet is already connected to TurnUp.",
  "4001:TRANSACTION_FAILED": "The wallet could not execute the transaction.",
  "4001:SIGN_FAILED": "The wallet could not sign the transaction.",
  "4001:NETWORK_TIMEOUT": "The wallet's network connection timed out.",
  "4001:UNADDED_NETWORK": "The network has not been added in Adena.",
  "4001:NOT_INITIALIZED_NETWORK": "The network is not initialized in the wallet.",
  "4000:TRANSACTION_REJECTED": "The transaction was rejected in your wallet.",
  "4000:SIGN_REJECTED": "The signing request was rejected in your wallet.",
  "4000:CONNECTION_REJECTED": "The connection request was rejected.",
  "4000:SWITCH_NETWORK_REJECTED": "The network switch was rejected.",
};

/**
 * Best-effort extraction of the chain-level failure the wallet relayed in
 * `data` (docs: on chain rejection, data carries the chain's `error` and
 * `log`), so a wallet-reported transaction failure shows the real reason
 * instead of a generic "could not execute". Pure; "" when absent.
 */
function errorDetail(res: AdenaResponse): string {
  const data = res.data as Record<string, unknown> | undefined;
  if (!data || typeof data !== "object") return "";
  const err = data.error ?? data.Error;
  if (typeof err === "string" && err.trim()) return err.trim().slice(0, 160);
  if (err && typeof err === "object") {
    const obj = err as Record<string, unknown>;
    const msg = obj.message ?? obj.value ?? obj.Message;
    if (typeof msg === "string" && msg.trim()) return msg.trim().slice(0, 160);
  }
  const log = data.log ?? data.Log;
  if (typeof log === "string" && /success:false/i.test(log)) {
    return parseRealmFailureLog(log);
  }
  return "";
}

export function adenaInstalled(): boolean {
  return typeof window !== "undefined" && typeof window.adena !== "undefined";
}

/**
 * Detect whether an Adena wallet is present in this browser. Extensions
 * inject `window.adena` shortly after the page loads, so a slow injection
 * gets a short grace period before being reported as "not installed".
 */
export async function detectAdena(timeoutMs = 1_200): Promise<boolean> {
  if (adenaInstalled()) return true;
  const deadline = Date.now() + timeoutMs;
  while (Date.now() < deadline) {
    await new Promise((r) => setTimeout(r, 120));
    if (adenaInstalled()) return true;
  }
  return false;
}

export class AdenaError extends Error {
  readonly code: number;
  readonly type: string;
  constructor(res: AdenaResponse) {
    /* Type-aware: 4001 alone is ambiguous (ALREADY_CONNECTED vs
       TRANSACTION_FAILED vs NETWORK_TIMEOUT ...), so the documented
       `type` is matched first, the code as fallback. */
    const friendly =
      TYPE_MESSAGES[`${res.code}:${res.type ?? ""}`] ??
      CODE_MESSAGES[String(res.code)] ??
      res.message;
    const chainReason = errorDetail(res);
    super(chainReason ? `${friendly} (${chainReason})` : friendly);
    this.name = "AdenaError";
    this.code = res.code;
    this.type = res.type;
  }
}

/** Thrown when the Adena extension is not injected in this browser. */
export class AdenaMissingError extends Error {
  constructor() {
    super(
      "Adena wallet is not installed. Get it at https://adena.app, the standard wallet for Gno.land.",
    );
    this.name = "AdenaMissingError";
  }
}

/** Thrown when Adena reports an account on a different chain. */
export class AdenaChainMismatchError extends Error {
  constructor(actual: string, expected: string) {
    super(
      `Your Adena is on "${actual}" but TurnUp runs on "${expected}". Switch the network inside your wallet and try again.`,
    );
    this.name = "AdenaChainMismatchError";
  }
}

/** Codes that mean the established wallet session is effectively over. */
const SESSION_ENDING_CODES = new Set([1000, 2000, 3002]);

/**
 * True when an error from an Adena call means the wallet session is over
 * (extension removed, site connection deleted, wallet locked, account
 * gone, wrong network). Transient errors (busy prompt, network hiccup)
 * return false and should be retried.
 */
export function isSessionEndingError(err: unknown): boolean {
  if (err instanceof AdenaMissingError) return true;
  if (err instanceof AdenaChainMismatchError) return true;
  return err instanceof AdenaError && SESSION_ENDING_CODES.has(err.code);
}

function requireAdena(): AdenaApi {
  if (!adenaInstalled()) {
    throw new AdenaMissingError();
  }
  return window.adena!;
}

/** parse "123000000ugnot" -> 123000000 */
function parseCoins(coins: string): number | undefined {
  const m = /^(\d+(?:\.\d+)?)ugnot$/.exec(coins?.trim?.() ?? "");
  if (!m) return undefined;
  const value = Number(m[1]);
  return Number.isFinite(value) ? Math.round(value) : undefined;
}

function assertChain(chainId?: string): void {
  if (chainId && chainId !== CHAIN_ID) {
    throw new AdenaChainMismatchError(chainId, CHAIN_ID);
  }
}

/** Account summary as used by the app: address, balance, chain. */
export interface AdenaAccountSummary {
  address: string;
  /** Integer ugnot, when parseable. */
  balanceUgnot?: number;
  chainId: string;
}

/** Read the current Adena account without prompting; null when absent. */
async function currentAccountSummary(): Promise<AdenaAccountSummary | null> {
  const adena = requireAdena();
  const res = await adena.GetAccount();
  if (res.code !== 0) throw new AdenaError(res);
  const data = res.data as AdenaAccount | undefined;
  if (!data?.address) return null;
  assertChain(data.chainId);
  return {
    address: data.address,
    balanceUgnot: data.coins ? parseCoins(data.coins) : undefined,
    chainId: data.chainId ?? CHAIN_ID,
  };
}

/**
 * Codes that can resolve by simply asking again a moment later: right
 * after the user approves a fresh connection, Adena's content script can
 * still answer NOT_CONNECTED (1000), busy (1001) or an unexpected internal
 * state (9000) until the new authorization has fully propagated - the
 * exact window where the old flow left the button spinning forever.
 * Definite answers (locked wallet, no account, wrong chain, user
 * rejection) are never retried - they will not change.
 */
const TRANSIENT_ACCOUNT_CODES = new Set([1000, 1001, 9000]);

/** Bound for ONE account read attempt. */
export const ACCOUNT_READ_TIMEOUT_MS = 12_000;
const ACCOUNT_READ_ATTEMPTS = 6;
const ACCOUNT_READ_PAUSE_MS = 800;

/**
 * Read the account with per-call bounds and short retries across the
 * post-approval propagation window. Every attempt is individually bounded
 * so a stalled extension relay can never hang the connect flow; transient
 * failures retry a handful of times before the last error surfaces.
 */
async function readAccountWithRetry(): Promise<AdenaAccountSummary | null> {
  let lastErr: unknown;
  for (let attempt = 0; attempt < ACCOUNT_READ_ATTEMPTS; attempt++) {
    try {
      return await Promise.race([
        currentAccountSummary(),
        rejectAfter(ACCOUNT_READ_TIMEOUT_MS, () => new Error(
          "Adena did not return the account in time. Unlock the wallet, then try connecting again.",
        )),
      ]);
    } catch (err) {
      if (err instanceof AdenaChainMismatchError) throw err;
      if (err instanceof AdenaError && !TRANSIENT_ACCOUNT_CODES.has(err.code)) throw err;
      lastErr = err;
    }
    if (attempt + 1 < ACCOUNT_READ_ATTEMPTS) {
      await new Promise((r) => setTimeout(r, ACCOUNT_READ_PAUSE_MS));
    }
  }
  throw lastErr instanceof Error
    ? lastErr
    : new Error("Adena did not return the account in time.");
}

/**
 * Establish the site connection (the explicit approval prompt in the
 * wallet) and load the actual account. Verifies the wallet is on the
 * expected chain.
 *
 * The establish step waits for the HUMAN to approve; the machine steps
 * after it are individually bounded and retried (readAccountWithRetry)
 * so a stalled relay or Adena's post-authorization propagation window can
 * no longer leave the app spinning after the user already approved.
 */
export async function adenaConnect(): Promise<AdenaAccountSummary> {
  const adena = requireAdena();

  const establish = await adena.AddEstablish("TurnUp");
  if (establish.code !== 0) {
    /* 4001 ALREADY_CONNECTED is effectively a success state (the wallet
       answers it instantly when the site is already authorized). */
    if (!(establish.code === 4001 && /ALREADY_CONNECTED/i.test(establish.type))) {
      throw new AdenaError(establish);
    }
  }

  const summary = await readAccountWithRetry();
  if (!summary) throw new Error("Adena returned no account.");
  return summary;
}

/**
 * Subscribe to Adena's account-change event (docs: Detect an Account
 * Change). The wallet fires it the moment the user switches accounts, so
 * the app reflects the new address immediately instead of waiting for the
 * poll interval. Returns a no-op unsubscribe when the wallet build does
 * not expose events; the poll interval remains the backstop either way.
 */
export function adenaOnAccountChanged(cb: (address: string) => void): () => void {
  const adena = typeof window !== "undefined" ? window.adena : undefined;
  const on = (
    adena as unknown as
      | { On?: (key: string, fn: (a: string) => void) => unknown }
      | undefined
  )?.On;
  if (typeof on !== "function") return () => {};
  try {
    on("changedAccount", cb);
  } catch {
    /* an unsupported key must never break the app */
  }
  return () => {};
}

/**
 * Subscribe to Adena's network-change event (docs: Detect a Network
 * Change). Fires with the new chainId when the user switches networks,
 * so a now-unsupported network can be flagged instantly. Same contract as
 * adenaOnAccountChanged.
 */
export function adenaOnNetworkChanged(cb: (network: string) => void): () => void {
  const adena = typeof window !== "undefined" ? window.adena : undefined;
  const on = (
    adena as unknown as
      | { On?: (key: string, fn: (n: string) => void) => unknown }
      | undefined
  )?.On;
  if (typeof on !== "function") return () => {};
  try {
    on("changedNetwork", cb);
  } catch {
    /* an unsupported key must never break the app */
  }
  return () => {};
}

/**
 * Re-read the connected account for change detection (account switches,
 * locks, removals). Returns null when Adena reports no account. Throws
 * session-ending errors the caller can act on (see isSessionEndingError).
 */
export async function adenaPollAccount(): Promise<AdenaAccountSummary | null> {
  return currentAccountSummary();
}

export async function adenaGetAccount(): Promise<AdenaAccount | null> {
  const adena = requireAdena();
  const res = await adena.GetAccount();
  if (res.code !== 0) throw new AdenaError(res);
  return (res.data as AdenaAccount) ?? null;
}

/* ------------------------------------------------------------------ */
/* Realm calls                                                         */
/* ------------------------------------------------------------------ */

export interface RealmCall {
  /** Exported realm function name. */
  func: string;
  /** Arguments as strings, exactly as the realm expects them. */
  args: string[];
  /** Coin envelope: e.g. "5000000ugnot" (exact deposit or bond). */
  send?: string;
  gasWanted?: number;
}

/**
 * A deliver_tx failure object exactly as wallets report it: the
 * protobuf-JSON Any shape {"@type": "/abci.StringError", value: "..."}
 * captured verbatim from Onyx (Phase 4.10 fixtures). The @type
 * discriminator is part of the real shape and must stay accepted.
 */
export type DeliverTxErrorLike = {
  "@type"?: string;
  value?: unknown;
  Value?: unknown;
};

/** Shape of one tx result (check_tx / deliver_tx) as wallets report it. */
export interface DeliverTxLike {
  ResponseBase?: {
    Error?: DeliverTxErrorLike | string | null;
    Log?: string;
  } | null;
  Error?: unknown;
  Log?: string;
}

/**
 * Everything the wallet reported about one broadcast. Adena's DoContract
 * success data is a BroadcastTxCommitResult (hash, height, checkTx,
 * deliverTx - the wallet broadcasts and waits for the commit; verified
 * against the Adena extension source and docs). Depending on the wallet
 * build the keys arrive snake_case or camelCase, and older builds return
 * a bare hash string: all shapes are accepted.
 */
export interface AdenaBroadcastResult {
  /** Lowercase hex ("" when the wallet returned no usable hash). */
  hash: string;
  /** Inclusion height, 0 when the wallet reported none. */
  height: number;
  checkTx?: DeliverTxLike;
  /** Present only when the wallet waited for the commit. */
  deliverTx?: DeliverTxLike;
  /** commit = wallet waited for the block; sync = hash only; unknown = no hash. */
  broadcast: "commit" | "sync" | "unknown";
}

/** Build one /vm.m_call message for a realm entry point. */
function mCallMessage(caller: string, call: RealmCall) {
  return {
    type: "/vm.m_call",
    value: {
      caller,
      func: call.func,
      send: call.send ?? "",
      pkg_path: REALM_PATH,
      args: call.args,
    },
  };
}

function pickField<T>(data: Record<string, unknown>, ...names: string[]): T | undefined {
  for (const n of names) {
    const v = data[n];
    if (v !== undefined && v !== null) return v as T;
  }
  return undefined;
}

/**
 * Normalize the wallet's DoContract `data` into the broadcast result.
 * - object with hash + height + deliverTx  -> commit evidence
 * - object with a hash only                -> sync broadcast (hash to watch)
 * - bare string                            -> a hash of unknown mode
 */
export function parseBroadcastData(raw: unknown): AdenaBroadcastResult {
  if (typeof raw === "string" && raw.trim()) {
    return { hash: normalizeTxHash(raw), height: 0, broadcast: "unknown" };
  }
  if (!raw || typeof raw !== "object") {
    return { hash: "", height: 0, broadcast: "unknown" };
  }
  const data = raw as Record<string, unknown>;
  const hashRaw =
    pickField<string>(data, "hash", "txHash", "tx_hash", "txhash", "transactionHash") ?? "";
  const hash = normalizeTxHash(hashRaw);
  const heightRaw = pickField<string | number>(data, "height");
  const height = Number(heightRaw ?? 0) || 0;
  const checkTx = pickField<DeliverTxLike>(data, "checkTx", "check_tx");
  const deliverTx = pickField<DeliverTxLike>(data, "deliverTx", "deliver_tx");
  const hasCommitEvidence = Boolean(deliverTx && height > 0);
  return {
    hash,
    height,
    checkTx,
    deliverTx,
    broadcast: hasCommitEvidence ? "commit" : hash ? "sync" : "unknown",
  };
}

/**
 * Thrown when the wallet never answers a request inside the bound. The
 * transaction may still have been signed, broadcast or even committed:
 * callers must report an UNKNOWN state and must never auto-resubmit.
 */
export class AdenaSilentError extends Error {
  constructor() {
    super(
      "The wallet did not report back in time. The approval may still be " +
        "processing on-chain - check the event page in a moment before " +
        "trying again.",
    );
    this.name = "AdenaSilentError";
  }
}

/** Hard ceiling for one wallet request (sign + broadcast + commit wait). */
export const WALLET_TX_TIMEOUT_MS = 90_000;

function rejectAfter<T>(ms: number, make: () => T): Promise<never> {
  return new Promise((_resolve, reject) => {
    setTimeout(() => reject(make()), ms);
  });
}

/** The user-facing failure inside a deliver_tx the wallet reported. */
export function broadcastFailureMessage(tx: DeliverTxLike | undefined): string | null {
  if (!tx || typeof tx !== "object") return null;
  const base = tx.ResponseBase;
  const err = base?.Error ?? tx.Error;
  if (typeof err === "string" && err.trim()) return err.trim();
  if (err && typeof err === "object") {
    /* tx.Error is unknown; the object form is the protobuf-JSON Any shape. */
    const obj = err as DeliverTxErrorLike;
    const value = obj.value ?? obj.Value;
    if (typeof value === "string" && value.trim()) return value.trim();
  }
  const log = base?.Log ?? tx.Log;
  if (typeof log === "string" && /success:false/i.test(log)) {
    return parseRealmFailureLog(log);
  }
  return null;
}

/**
 * Sign and broadcast one realm call through Adena.
 *
 * BOUNDED: the extension's answer can stall indefinitely when the chain
 * RPC behind the wallet is degraded (Onyx outages) - the reported
 * production freeze. The whole request (account read + prompt + broadcast
 * + commit wait) is raced against WALLET_TX_TIMEOUT_MS; on expiry the
 * result is UNKNOWN (AdenaSilentError), never a claimed success or
 * failure, and never a reason to resubmit.
 *
 * A code 0 response means the wallet relayed the transaction. When it
 * carries commit evidence (height + deliverTx) the transaction is
 * already included in a block - that evidence is returned so callers do
 * not need a second, RPC-bound confirmation round-trip.
 */
export async function adenaCallRealm(
  call: RealmCall,
): Promise<AdenaBroadcastResult> {
  const adena = requireAdena();

  const run = async (): Promise<AdenaResponse> => {
    const account = await adenaGetAccount();
    if (!account?.address) throw new Error("Adena returned no account.");
    return adena.DoContract({
      messages: [mCallMessage(account.address, call)],
      gasFee: 1,
      gasWanted: call.gasWanted ?? 3_000_000,
    });
  };

  /* The loser of this race can settle after the winner (a stalled wallet
     answering after the silent bound, or the timer firing after a late
     wallet response); a no-op catch on the runner keeps that late
     settlement from surfacing as an unhandled promise rejection. */
  const runP = run();
  runP.catch(() => {});

  const res = await Promise.race([
    runP,
    rejectAfter(WALLET_TX_TIMEOUT_MS, () => new AdenaSilentError()),
  ]);

  if (res.code !== 0) throw new AdenaError(res);
  return parseBroadcastData(res.data);
}

/* ------------------------------------------------------------------ */
/* Transaction confirmation                                            */
/* ------------------------------------------------------------------ */

/** Structural shape of the tm2 provider's TxResult (subset we read). */
interface RpcTxResult {
  height: string;
  tx_result?: {
    ResponseBase?: {
      /**
       * Real Onyx shape for failed execution:
       * { "@type": "/abci.StringError", value: "turnup: …panic message…" }
       */
      Error?: { value?: string; [key: string]: string | undefined } | null;
      Log?: string;
    };
  };
}

/** The clean realm message inside deliver_tx's Error object, when present. */
function deliverTxErrorValue(
  err: { value?: unknown } | null | undefined,
): string | null {
  if (!err || typeof err !== "object") return null;
  const v = err.value;
  return typeof v === "string" && v.trim() ? v.trim() : null;
}

/** Outcome of watching a submitted transaction. */
export type TxOutcome =
  | { status: "committed"; height: number }
  | { status: "failed"; message: string }
  | { status: "pending" };

/** The transaction was included in a block but execution FAILED. */
export class TxExecutionError extends Error {
  constructor(message: string) {
    super(message);
    this.name = "TxExecutionError";
  }
}

/**
 * The transaction was submitted but not observed as included within the
 * confirmation budget. It may still land; the UI must say so honestly
 * and must never claim success or definite failure.
 */
export class TxPendingError extends Error {
  constructor(message = "Still confirming on-chain. Check again in a moment.") {
    super(message);
    this.name = "TxPendingError";
  }
}

export const TX_CONFIRM_TIMEOUT_MS = 45_000;
export const TX_CONFIRM_INTERVAL_MS = 2_000;

/**
 * Wait until a wallet-submitted transaction is actually included in a
 * committed block, and check its execution result.
 *
 * The tm2 SDK's `waitForTransaction` scans blocks *forward* from the
 * current height, so a transaction Adena already broadcast (and which is
 * often already included by the time DoContract resolves) is missed and
 * reported as a timeout. Polling the RPC `tx` endpoint by hash instead
 * has no such race: it returns the transaction exactly once it is
 * committed, with the deliver_tx result we still need to check - a
 * "tx not found" error simply means "not included yet", which we retry
 * inside the bounded budget below.
 *
 * - committed: included AND executed successfully (deliver_tx ok)
 * - failed:    included but the realm rejected it (panic -> message)
 * - pending:  not observed within the budget (may still land)
 */
export async function confirmTransaction(
  hash: string,
  opts: { timeoutMs?: number; intervalMs?: number } = {},
): Promise<TxOutcome> {
  const hexHash = normalizeTxHash(hash);
  if (!hexHash) return { status: "pending" };

  const timeoutMs = opts.timeoutMs ?? TX_CONFIRM_TIMEOUT_MS;
  const intervalMs = opts.intervalMs ?? TX_CONFIRM_INTERVAL_MS;
  const deadline = Date.now() + timeoutMs;

  const { getGnoProvider } = await import("@/lib/gno/client");
  const provider = await getGnoProvider();

  for (;;) {
    let tx: RpcTxResult | null = null;
    try {
      tx = (await provider.getTransaction(hexHash)) as unknown as RpcTxResult;
    } catch {
      /* "Could not find tx result for hash ..." or a transient network
         error: the transaction is not committed/visible yet - retry. */
      tx = null;
    }

    if (tx) {
      const base = tx.tx_result?.ResponseBase;
      const log = base?.Log ?? "";
      const failed = base?.Error != null || /success:false/.test(log);
      if (failed) {
        /* Real Onyx responses carry the realm panic verbatim inside the
           deliver_tx Error object; the log is the fallback. */
        const message = deliverTxErrorValue(base?.Error) ?? parseRealmFailureLog(log);
        return { status: "failed", message };
      }
      return { status: "committed", height: Number(tx.height) || 0 };
    }

    if (Date.now() >= deadline) return { status: "pending" };
    await new Promise((r) => setTimeout(r, intervalMs));
  }
}
