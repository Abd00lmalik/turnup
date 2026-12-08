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
