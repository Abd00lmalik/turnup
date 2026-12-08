import { useCallback, useState, type ReactNode } from "react";
import { Modal } from "@/components/ui/Modal";
import { Button } from "@/components/ui/Button";
import { Badge } from "@/components/ui/Badge";
import { detectAdena } from "@/lib/wallet/adena";
import { useApp } from "@/lib/wallet/WalletProvider";

/**
 * Connect flow - Adena only, real wallet only.
 *
 * "Connect wallet" detects the Adena extension through its injected
 * provider. When present, the connection request goes straight to the
 * wallet (its prompt is the explicit approval). When absent, this dialog
 * states clearly that Adena is not installed and links to the install
 * page. There is no fallback wallet of any kind: no simulated wallet, no
 * fabricated address, nothing presented as connected that is not the
 * actual Adena account.
 *
 * The simulated dataset remains available as a separate, clearly labeled
 * preview (Profile -> App mode) - it is a data preview, never a wallet.
 */

function AdenaGlyph() {
  return (
    <svg
      viewBox="0 0 24 24"
      width="22"
      height="22"
      aria-hidden="true"
      fill="none"
      stroke="currentColor"
      strokeWidth="2"
      strokeLinecap="round"
      strokeLinejoin="round"
    >
      <path d="M4 7.5h16l-1.6 11a2 2 0 0 1-2 1.7H7.6a2 2 0 0 1-2-1.7L4 7.5Z" />
      <path d="M8.5 10.5V6.8a3.5 3.5 0 0 1 7 0v3.7" />
    </svg>
  );
}

function ExternalLinkGlyph() {
  return (
    <svg
      viewBox="0 0 14 14"
      width="12"
      height="12"
      aria-hidden="true"
      fill="none"
      stroke="currentColor"
      strokeWidth="1.8"
      strokeLinecap="round"
      strokeLinejoin="round"
    >
      <path d="M5.5 2.5h6v6M11 2.8L6.2 7.6M9.5 11.5h-7v-7" />
    </svg>
  );
}

interface ConnectWalletDialogProps {
  open: boolean;
  /** null while detection is still running. */
  detected: boolean | null;
  onClose: () => void;
  onConnect: () => void;
}

function ConnectWalletDialog({
  open,
  detected,
  onClose,
  onConnect,
}: ConnectWalletDialogProps) {
  return (
    <Modal
      open={open}
      onClose={onClose}
      title="Connect a wallet"
      description="TurnUp runs on Gno.land. Adena is the standard Gno.land wallet."
    >
      <div className="space-y-3 pb-4">
        {/* ---- Adena: the only wallet ---- */}
        <div className="flex items-center gap-3 rounded-xl border border-border bg-cream/60 p-3.5 transition-colors hover:border-accent-strong/40">
          <span className="flex h-11 w-11 shrink-0 items-center justify-center rounded-xl bg-accent-soft text-accent-strong">
            <AdenaGlyph />
          </span>
          <div className="min-w-0 flex-1">
            <p className="flex flex-wrap items-center gap-2 font-display text-sm font-bold text-ink">
              Adena
              {detected === true && <Badge tone="success">Detected</Badge>}
              {detected === false && <Badge tone="neutral">Not detected</Badge>}
            </p>
            <p className="mt-0.5 text-[13px] leading-relaxed text-ink-muted">
              Signs reservations, check-ins and transfers with your g1
              account.
            </p>
          </div>
          <div className="shrink-0">
            {detected === false ? (
              <a
                href="https://adena.app"
                target="_blank"
                rel="noreferrer"
                className="inline-flex h-9 items-center gap-1.5 rounded-lg border border-border-strong bg-surface px-3.5 font-display text-sm font-semibold text-ink shadow-card transition-colors hover:bg-cream"
              >
                Install
                <ExternalLinkGlyph />
              </a>
            ) : (
              <Button size="sm" onClick={onConnect}>
                Connect
              </Button>
            )}
          </div>
        </div>

        {/* ---- explicit guidance when Adena is missing ---- */}
        {detected === false && (
          <p
            role="alert"
            className="rounded-xl border border-border-strong/70 bg-surface p-3.5 text-[13px] leading-relaxed text-ink-muted"
          >
            The Adena wallet extension is not installed in this browser, so no
            wallet can be connected. Install Adena from{" "}
            <a
              href="https://adena.app"
              target="_blank"
              rel="noreferrer"
              className="font-semibold text-accent-deep underline decoration-accent/40 underline-offset-2"
            >
              adena.app
            </a>{" "}
            and reload this page. TurnUp does not offer a simulated wallet as
            a substitute.
          </p>
        )}

        <p className="pt-1 text-[12px] leading-relaxed text-ink-muted">
          TurnUp is Gno.land only: g1 addresses, no EVM wallets such as
          MetaMask.
        </p>
      </div>
    </Modal>
  );
}

/**
 * The shared connect flow. Returns the trigger functions plus the dialog
 * to render.
 *
 * - `openConnect()`: the default "Connect wallet" behavior. Detects Adena;
 *   when the extension is present the real wallet is connected straight
 *   away (one click, the approval prompt happens inside Adena). When it
 *   is absent the dialog opens with a clear not-installed message and the
 *   install link - never a fallback wallet.
 * - `openDialog()`: opens the dialog directly (Profile page).
 */
export function useConnectWallet(): {
  openConnect: () => void;
  openDialog: () => void;
  connectDialog: ReactNode;
} {
  const { connect } = useApp();
  const [open, setOpen] = useState(false);
  const [detected, setDetected] = useState<boolean | null>(null);
  const [detecting, setDetecting] = useState(false);

  const runDetection = useCallback(async () => {
    setDetecting(true);
    const has = await detectAdena(1_200);
    setDetected(has);
    setDetecting(false);
    return has;
  }, []);

  const openConnect = useCallback(() => {
    if (detecting) return;
    void runDetection().then((has) => {
      if (has) {
        /* Real wallet present: request the connection directly. */
        void connect();
      } else {
        setOpen(true);
      }
    });
  }, [connect, detecting, runDetection]);

  const openDialog = useCallback(() => {
    if (detecting) return;
    void runDetection();
    setOpen(true);
  }, [detecting, runDetection]);

  const connectFromDialog = useCallback(() => {
    setOpen(false);
    void connect();
  }, [connect]);

  const connectDialog = (
    <ConnectWalletDialog
      open={open}
      detected={detected}
      onClose={() => setOpen(false)}
      onConnect={connectFromDialog}
    />
  );

  return { openConnect, openDialog, connectDialog };
}
