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

export type AdenaResponse = AdenaResponseBase & {
  data?: AdenaAccount & { hash?: string; txHash?: string };
};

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

/** User-facing messages for every documented Adena response code. */
const CODE_MESSAGES: Record<string, string> = {
  "1000": "Adena is not connected to this site yet. Connect first.",
  "1001": "Another Adena request is still open. Answer it first.",
  "1002": "The request format was rejected by Adena.",
  "2000": "Your Adena wallet is locked. Unlock it and try again.",
  "3001": "The connected account does not match the caller.",
  "3002": "No account found in Adena. Create or restore one.",
  "4000": "Request rejected in your wallet.",
  "4001": "Adena could not execute the request.",
  "4005": "This request type is not supported by Adena.",
  "9000": "Adena reported an unexpected error.",
};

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
    const friendly = CODE_MESSAGES[String(res.code)] ?? res.message;
    super(friendly);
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
  const data = res.data;
  if (!data?.address) return null;
  assertChain(data.chainId);
  return {
    address: data.address,
    balanceUgnot: data.coins ? parseCoins(data.coins) : undefined,
    chainId: data.chainId ?? CHAIN_ID,
  };
}

/**
 * Establish the site connection (the explicit approval prompt in the
 * wallet) and load the actual account. Verifies the wallet is on the
 * expected chain.
 */
export async function adenaConnect(): Promise<AdenaAccountSummary> {
  const adena = requireAdena();

  const establish = await adena.AddEstablish("TurnUp");
  if (establish.code !== 0) {
    /* 4001 ALREADY_CONNECTED is effectively a success state. */
    if (!(establish.code === 4001 && /ALREADY_CONNECTED/i.test(establish.type))) {
      throw new AdenaError(establish);
    }
  }

  const summary = await currentAccountSummary();
  if (!summary) throw new Error("Adena returned no account.");
  return summary;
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

function extractHash(data: unknown): string {
  if (typeof data === "string") return data;
  if (data && typeof data === "object") {
    const d = data as { hash?: string; txHash?: string; tx_hash?: string };
    if (typeof d.hash === "string") return d.hash;
    if (typeof d.txHash === "string") return d.txHash;
    if (typeof d.tx_hash === "string") return d.tx_hash;
  }
  return "";
}

/**
 * Sign and broadcast one realm call. Returns the transaction hash when
 * Adena reports one. A `code 0` response means the wallet submitted the
 * transaction - it is NOT yet on-chain confirmation (callers use
 * confirmTransaction for that).
 */
export async function adenaCallRealm(call: RealmCall): Promise<string> {
  const adena = requireAdena();
  const account = await adenaGetAccount();
  if (!account?.address) throw new Error("Adena returned no account.");

  const res = await adena.DoContract({
    messages: [mCallMessage(account.address, call)],
    gasFee: 1,
    gasWanted: call.gasWanted ?? 3_000_000,
  });

  if (res.code !== 0) throw new AdenaError(res);
  return extractHash(res.data);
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
