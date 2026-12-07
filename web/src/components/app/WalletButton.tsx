import { useEffect, useRef } from "react";
import { useNavigate } from "react-router-dom";
import { useApp } from "@/lib/wallet/WalletProvider";
import { useConnectWallet } from "@/components/app/ConnectWallet";
import { useDemoBalance } from "@/lib/wallet/useDemoBalance";
import { useToast } from "@/components/ui/Toast";
import { formatGnot, shortAddress } from "@/lib/format";
import { Badge } from "@/components/ui/Badge";
import { Button } from "@/components/ui/Button";
import { cn } from "@/lib/cn";

/**
 * WalletButton - connection state in one control.
 * Disconnected -> CTA; connecting -> spinner; connected -> address chip +
 * balance (tabular numerals). The chip is explicitly tagged "Demo" when the
 * connection is the simulated demo wallet (a real Adena connection is
 * never tagged, even while the app shows demo data).
 */
export function WalletButton({ className }: { className?: string }) {
  const { wallet } = useApp();
  const navigate = useNavigate();
  const { openConnect, connectDialog } = useConnectWallet();
  const { toast } = useToast();

  const isDemoWallet = wallet.kind === "demo";
  const demoBalance = useDemoBalance(
    isDemoWallet && wallet.status === "connected",
  );

  /* Surface connect failures (rejected wallet prompts, wrong chain...)
     wherever the button is mounted - not every page renders the error. */
  const lastErrorRef = useRef<string | undefined>(undefined);
  useEffect(() => {
    if (wallet.error && wallet.error !== lastErrorRef.current) {
      toast({
        tone: "error",
        title: "Wallet connection failed",
        description: wallet.error,
      });
    }
    lastErrorRef.current = wallet.error;
  }, [wallet.error, toast]);

  if (wallet.status === "disconnected") {
    return (
      <>
        <Button
          variant="secondary"
          size="sm"
          onClick={openConnect}
          className={className}
        >
          Connect wallet
        </Button>
        {connectDialog}
      </>
    );
  }

  if (wallet.status === "connecting") {
    return (
      <Button
        variant="secondary"
        size="sm"
        loading
        className={cn("pointer-events-none", className)}
      >
        Connecting
      </Button>
    );
  }

  const balance = isDemoWallet ? demoBalance.data : wallet.balanceUgnot;

  return (
    <button
      type="button"
      onClick={() => navigate("/app/profile")}
      aria-label="Wallet · open profile"
      className={cn(
        "inline-flex items-center gap-2 rounded-lg border border-border-strong bg-surface px-3 py-2",
        "shadow-card transition-colors hover:bg-cream",
        className,
      )}
    >
      {isDemoWallet && <Badge tone="warning">Demo</Badge>}
      <span className="num text-[13px] font-semibold text-ink">
        {shortAddress(wallet.address ?? "")}
      </span>
      {balance !== undefined && (
        <span className="num text-[13px] font-bold text-accent-deep">
          {formatGnot(balance)} GNOT
        </span>
      )}
    </button>
  );
}
