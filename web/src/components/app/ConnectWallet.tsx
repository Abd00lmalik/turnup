import { useCallback, useState, type ReactNode } from "react";
import { Modal } from "@/components/ui/Modal";
import { Button } from "@/components/ui/Button";
import { Badge } from "@/components/ui/Badge";
import { LogoMark } from "@/design/Logo";
import { useApp, type WalletKind } from "@/lib/wallet/WalletProvider";
import { detectAdena } from "@/lib/wallet/adena";

/**
 * Wallet picker + connect flow.
 *
 * "Connect wallet" must use the real Adena wallet whenever it is present
 * in the browser. The picker only appears when it matters:
 *  - no compatible wallet detected -> offer to install Adena (and, while
 *    the app runs on demo data, the clearly-labeled demo wallet);
 *  - the user opens it from Profile -> explicit choice between every
 *    available option.
 *
 * No EVM wallets: Adena for real connections, the simulated demo wallet
 * only inside demo mode.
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
  onPick: (kind: WalletKind) => void;
}

function ConnectWalletDialog({
  open,
  detected,
  onClose,
  onPick,
}: ConnectWalletDialogProps) {
  const { isDemo } = useApp();

  return (
    <Modal
      open={open}
      onClose={onClose}
      title="Connect a wallet"
      description="TurnUp runs on Gno.land. Adena is the standard Gno.land wallet."
    >
      <div className="space-y-3 pb-4">
        {/* ---- Adena (the real wallet) ---- */}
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
              <Button size="sm" onClick={() => onPick("adena")}>
                Connect
              </Button>
            )}
          </div>
        </div>

        {/* ---- demo wallet (demo data only, clearly labeled) ---- */}
        {isDemo && (
          <div className="flex items-center gap-3 rounded-xl border border-dashed border-border-strong bg-surface p-3.5">
            <span className="flex h-11 w-11 shrink-0 items-center justify-center rounded-xl bg-cream text-ink-muted">
              <LogoMark size={22} variant="outline" />
            </span>
            <div className="min-w-0 flex-1">
              <p className="flex flex-wrap items-center gap-2 font-display text-sm font-bold text-ink">
                Demo wallet
                <Badge tone="warning">Simulated</Badge>
              </p>
              <p className="mt-0.5 text-[13px] leading-relaxed text-ink-muted">
                Try the app with a simulated wallet. No real funds
                involved, clearly labeled everywhere.
              </p>
            </div>
            <div className="shrink-0">
              <Button
                size="sm"
                variant="secondary"
                onClick={() => onPick("demo")}
              >
                Use demo
              </Button>
            </div>
          </div>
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
 * The shared connect flow. Returns the trigger functions plus the picker
 * dialog to render.
 *
 * - `openConnect()`: the default "Connect wallet" behavior. Detects Adena;
 *   if present it connects the real wallet straight away (one click, no
 *   detour). Only when no wallet is detected does the picker open.
 * - `openPicker()`: always opens the explicit picker (Profile page), so a
 *   user running demo data can still intentionally choose the demo wallet
 *   while Adena is installed.
 */
export function useConnectWallet(): {
  openConnect: () => void;
  openPicker: () => void;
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
        /* Real wallet present: connect it directly. */
        void connect("adena");
      } else {
        setOpen(true);
      }
    });
  }, [connect, detecting, runDetection]);

  const openPicker = useCallback(() => {
    if (detecting) return;
    void runDetection();
    setOpen(true);
  }, [detecting, runDetection]);

  const pick = useCallback(
    (kind: WalletKind) => {
      setOpen(false);
      void connect(kind);
    },
    [connect],
  );

  const connectDialog = (
    <ConnectWalletDialog
      open={open}
      detected={detected}
      onClose={() => setOpen(false)}
      onPick={pick}
    />
  );

  return { openConnect, openPicker, connectDialog };
}
