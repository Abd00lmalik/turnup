import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import {
  confirmTransaction,
  TX_CONFIRM_INTERVAL_MS,
} from "@/lib/wallet/adena";

/**
 * confirmTransaction polls the RPC `tx` endpoint by hash until the
 * transaction is committed, and reports the deliver_tx result:
 * committed (included + executed), failed (realm panicked) or pending
 * (bounded timeout - never an indefinite wait, never a false success).
 *
 * The gno provider is mocked at its single surface (getTransaction).
 */

const HEX = "7ac300c0200fef2e1b29d818823c8c14017951102ca7551239cfcc5d828f326e";
const B64 = "esMAwCAP7y4bKdgYgjyMFAF5URAsp1USOc/MXYKPMm4=";

const getTransaction = vi.fn();

vi.mock("@/lib/gno/client", () => ({
  getGnoProvider: async () => ({ getTransaction }),
}));

/** tendermint-style result for an included transaction. */
function txResult(opts: { error?: unknown; log?: string }) {
  return {
    hash: HEX,
    height: "1669082",
    index: 0,
    tx_result: {
      ResponseBase: {
        Error: opts.error ?? null,
        Data: null,
        Events: null,
        Log: opts.log ?? "msg:0,success:true,log:,events:[]",
        Info: "",
      },
      GasWanted: "250000000",
      GasUsed: "187681869",
    },
  };
}

beforeEach(() => {
  vi.useFakeTimers();
  getTransaction.mockReset();
});

afterEach(() => {
  vi.useRealTimers();
});

describe("confirmTransaction", () => {
  it("reports committed for an included, successfully executed tx (base64 hash)", async () => {
    getTransaction.mockResolvedValueOnce(txResult({}));

    const outcome = await confirmTransaction(B64, { timeoutMs: 5_000 });

    expect(outcome).toEqual({ status: "committed", height: 1669082 });
    expect(getTransaction).toHaveBeenCalledWith(HEX);
  });

  it("reports committed for a hex hash without converting it", async () => {
    getTransaction.mockResolvedValueOnce(txResult({}));

    const outcome = await confirmTransaction(HEX, { timeoutMs: 5_000 });

    expect(outcome.status).toBe("committed");
  });

  it("retries while the RPC reports tx-not-found, then commits (delayed inclusion)", async () => {
    getTransaction
      .mockRejectedValueOnce(new Error("Could not find tx result for hash #…"))
      .mockRejectedValueOnce(new Error("Could not find tx result for hash #…"))
      .mockResolvedValueOnce(txResult({}));

    const promise = confirmTransaction(B64, { timeoutMs: 30_000 });
    /* advance past the two retry intervals */
    await vi.advanceTimersByTimeAsync(2 * TX_CONFIRM_INTERVAL_MS);
    const outcome = await promise;

    expect(getTransaction).toHaveBeenCalledTimes(3);
    expect(outcome.status).toBe("committed");
  });

  it("reports failed with the realm panic message when deliver_tx errored", async () => {
    getTransaction.mockResolvedValueOnce(
      txResult({
        error: { "@type": "/abci.StringError" },
        log: 'msg:0,success:false,log:"panic: turnup: one reservation per wallet per event\\n"',
      }),
    );

    const outcome = await confirmTransaction(B64, { timeoutMs: 5_000 });

    expect(outcome).toEqual({
      status: "failed",
      message: "turnup: one reservation per wallet per event",
    });
  });

  it("prefers the clean realm message inside the real Onyx Error object (captured live)", async () => {
    /* Verbatim deliver_tx ResponseBase from a real rejected CheckIn on
       Onyx (event 31, revoked secret, height 1712793+) - the Error object
       carries the realm panic as its value. */
    getTransaction.mockResolvedValueOnce({
      hash: HEX,
      height: "1712794",
      index: 0,
      tx_result: {
        ResponseBase: {
          Error: {
            "@type": "/abci.StringError",
            value: "turnup: invalid check-in authorization",
          },
          Data: null,
          Events: null,
          Log: "msg:0,success:false,log:--= Error =--\nData: errors.FmtError{format:\"turnup: invalid check-in authorization\", args:[]interface {}(nil)}\nMsg Traces:\n    0  /gnoroot/tm2/pkg/errors/errors.go:103 - VM panic: turnup: invalid check-in authorization\nStacktrace:\npanic: turnup: invalid check-in authorization\n",
          Info: "",
        },
        GasWanted: "8000000",
        GasUsed: "1200000",
      },
    });

    const outcome = await confirmTransaction(B64, { timeoutMs: 5_000 });

    expect(outcome).toEqual({
      status: "failed",
      message: "turnup: invalid check-in authorization",
    });
  });

  it("treats success:false in the log as a failure even without an Error object", async () => {
    getTransaction.mockResolvedValueOnce(
      txResult({ log: "msg:0,success:false,log:out of gas" }),
    );

    const outcome = await confirmTransaction(B64, { timeoutMs: 5_000 });

    expect(outcome.status).toBe("failed");
    expect(outcome.status === "failed" && outcome.message).toBe("out of gas");
  });

  it("reports pending after the bounded timeout instead of hanging forever", async () => {
    getTransaction.mockRejectedValue(new Error("Could not find tx result for hash #…"));

    const promise = confirmTransaction(B64, { timeoutMs: 10_000, intervalMs: 2_000 });
    await vi.advanceTimersByTimeAsync(11_000);
    const outcome = await promise;

    expect(outcome).toEqual({ status: "pending" });
    /* bounded polling: 5 attempts within 10s at a 2s interval */
    expect(getTransaction.mock.calls.length).toBeLessThanOrEqual(6);
  });

  it("reports pending immediately when the wallet returned no usable hash", async () => {
    const outcome = await confirmTransaction("", { timeoutMs: 5_000 });
    expect(outcome).toEqual({ status: "pending" });
    expect(getTransaction).not.toHaveBeenCalled();
  });
});

/* ------------------------------------------------------------------ */
/* Broadcast evidence from the wallet (DoContract response data)       */
/* ------------------------------------------------------------------ */

import {
  parseBroadcastData,
  broadcastFailureMessage,
  adenaCallRealm,
  AdenaError,
  AdenaSilentError,
  WALLET_TX_TIMEOUT_MS,
} from "@/lib/wallet/adena";

describe("parseBroadcastData (Adena DoContract data)", () => {
  it("recognizes the documented Adena commit result (camelCase, base64 hash)", () => {
    /* Shape from docs.adena.app Sign & Send a Transaction */
    const result = parseBroadcastData({
      height: "4027",
      hash: B64,
      deliverTx: {},
      checkTx: {},
    });
    expect(result.broadcast).toBe("commit");
    expect(result.height).toBe(4027);
    expect(result.hash).toBe(HEX);
  });

  it("recognizes the tm2-js-client BroadcastTxCommitResult (snake_case, hex hash)", () => {
    const result = parseBroadcastData({
      hash: HEX,
      height: "1669082",
      check_tx: { ResponseBase: { Error: null, Log: "msg:0,success:true" } },
      deliver_tx: { ResponseBase: { Error: null, Log: "msg:0,success:true" } },
    });
    expect(result.broadcast).toBe("commit");
    expect(result.hash).toBe(HEX);
    expect(result.checkTx).toBeDefined();
  });

  it("treats a hash-only response as a sync broadcast to watch on-chain", () => {
    const result = parseBroadcastData({ hash: B64 });
    expect(result.broadcast).toBe("sync");
    expect(result.height).toBe(0);
    expect(result.deliverTx).toBeUndefined();
  });

  it("normalizes a bare hash string of unknown mode", () => {
    const result = parseBroadcastData(B64);
    expect(result.broadcast).toBe("unknown");
    expect(result.hash).toBe(HEX);
  });

  it("returns unknown with no hash for unusable data", () => {
    expect(parseBroadcastData(undefined)).toEqual({
      hash: "",
      height: 0,
      broadcast: "unknown",
    });
    expect(parseBroadcastData({ nope: true }).hash).toBe("");
  });

  it("keeps a height without deliverTx as non-evidence (sync)", () => {
    const result = parseBroadcastData({ hash: HEX, height: 500 });
    expect(result.broadcast).toBe("sync");
  });
});

describe("broadcastFailureMessage (deliver_tx the wallet reported)", () => {
  it("reads the real Onyx StringError value", () => {
    expect(
      broadcastFailureMessage({
        ResponseBase: {
          Error: { "@type": "/abci.StringError", value: "turnup: the event is full" },
          Log: "",
        },
      }),
    ).toBe("turnup: the event is full");
  });

  it("accepts the Error as a plain string", () => {
    expect(broadcastFailureMessage({ ResponseBase: { Error: "turnup: no-show" } })).toBe(
      "turnup: no-show",
    );
  });

  it("parses success:false logs when no Error object exists", () => {
    expect(
      broadcastFailureMessage({
        ResponseBase: { Error: null, Log: "msg:0,success:false,log:invalid check-in authorization,events:[]" },
      }),
    ).toBe("invalid check-in authorization");
  });

  it("returns null for a clean deliver_tx (no failure)", () => {
    expect(
      broadcastFailureMessage({ ResponseBase: { Error: null, Log: "msg:0,success:true" } }),
    ).toBeNull();
    expect(broadcastFailureMessage(undefined)).toBeNull();
    expect(broadcastFailureMessage({})).toBeNull();
  });
});

describe("adenaCallRealm bound", () => {
  const CALL = { func: "Reserve", args: ["5"], send: "5000000ugnot" };

  function installAdena(overrides: Partial<{ doContract: unknown }> = {}) {
    const doContract =
      overrides.doContract ??
      vi.fn().mockResolvedValue({
        code: 0,
        status: "success",
        type: "TRANSACTION_SUCCESS",
        message: "ok",
        data: { height: "4027", hash: B64, deliverTx: {}, checkTx: {} },
      });
    vi.stubGlobal("adena", {
      AddEstablish: vi.fn(),
      GetAccount: vi.fn().mockResolvedValue({
        code: 0,
        status: "success",
        type: "",
        message: "",
        data: {
          address: "g1hp5kcru0v4u0zktpuc5mjp2hgndc3eq5sy2hnr",
          coins: "300000000ugnot",
          chainId: "onyx-1",
        },
      }),
      DoContract: doContract,
    });
    return vi.mocked(doContract as ReturnType<typeof vi.fn>);
  }

  afterEach(() => {
    vi.unstubAllGlobals();
  });

  it("returns the commit evidence from a code 0 response", async () => {
    const doContract = installAdena();
    const result = await adenaCallRealm(CALL);
    expect(result.broadcast).toBe("commit");
    expect(result.hash).toBe(HEX);
    expect(result.height).toBe(4027);
    expect(doContract).toHaveBeenCalledTimes(1);
  });

  it("rejects with AdenaSilentError when the extension stalls forever", async () => {
    const doContract = installAdena({
      doContract: vi.fn().mockImplementation(() => new Promise(() => {})),
    });

    const promise = adenaCallRealm(CALL);
    const expectation = expect(promise).rejects.toBeInstanceOf(AdenaSilentError);
    await vi.advanceTimersByTimeAsync(WALLET_TX_TIMEOUT_MS + 1);
    await expectation;
    /* exactly one submission - a timeout never resubmits */
    expect(doContract).toHaveBeenCalledTimes(1);
  });

  it("surfaces a wallet rejection as AdenaError (code 4000)", async () => {
    installAdena({
      doContract: vi.fn().mockResolvedValue({
        code: 4000,
        status: "failure",
        type: "TRANSACTION_REJECTED",
        message: "rejected",
        data: {},
      }),
    });

    await expect(adenaCallRealm(CALL)).rejects.toThrow(/rejected in your wallet/i);
  });
});

describe("AdenaError (type-aware messages + chain failure detail)", () => {
  it("matches the overloaded 4001 by its type, not just the code", () => {
    /* 4001 covers ALREADY_CONNECTED, TRANSACTION_FAILED, NETWORK_TIMEOUT
       and more (docs.adena.app/integrations/errors) - the type decides. */
    const already = new AdenaError({
      code: 4001, status: "failure", type: "ALREADY_CONNECTED", message: "x",
    });
    const timeout = new AdenaError({
      code: 4001, status: "failure", type: "NETWORK_TIMEOUT", message: "x",
    });
    const unknown = new AdenaError({
      code: 4242, status: "failure", type: "SOMETHING_NEW", message: "wallet said this",
    });
    expect(already.message).toMatch(/already connected/i);
    expect(timeout.message).toMatch(/network connection timed out/i);
    expect(unknown.message).toBe("wallet said this");
  });

  it("appends the chain's real rejection reason the wallet relayed in data", () => {
    const err = new AdenaError({
      code: 4001,
      status: "failure",
      type: "TRANSACTION_FAILED",
      message: "x",
      data: { error: "turnup: the event is full" },
    });
    expect(err.message).toMatch(/the wallet could not execute the transaction/i);
    expect(err.message).toMatch(/turnup: the event is full/i);
  });

  it("extracts the reason from data.error objects (message/value) and success:false logs", () => {
    const objectErr = new AdenaError({
      code: 4001, status: "failure", type: "TRANSACTION_FAILED", message: "x",
      data: { error: { message: "turnup: invalid check-in authorization" } },
    });
    expect(objectErr.message).toMatch(/invalid check-in authorization/i);

    const logErr = new AdenaError({
      code: 4001, status: "failure", type: "TRANSACTION_FAILED", message: "x",
      data: { log: "msg:0,success:false,log:turnup: one reservation per wallet per event,events:[]" },
    });
    expect(logErr.message).toMatch(/one reservation per wallet per event/i);
  });

  it("keeps the friendly message when data carries nothing usable", () => {
    const err = new AdenaError({
      code: 4000, status: "failure", type: "TRANSACTION_REJECTED", message: "x",
      data: {},
    });
    expect(err.message).toMatch(/rejected in your wallet/i);
  });
});
