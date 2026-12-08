import { useEffect, useRef } from "react";
import { useNavigate } from "react-router-dom";
import { useApp } from "@/lib/wallet/WalletProvider";
import { useConnectWallet } from "@/components/app/ConnectWallet";
import { useToast } from "@/components/ui/Toast";
import { formatGnot, shortAddress } from "@/lib/format";
import { Button } from "@/components/ui/Button";
import { cn } from "@/lib/cn";

/**
 * WalletButton - connection state in one control.
 * Disconnected -> CTA; connecting -> spinner; connected -> address chip +
 * balance (tabular numerals). The chip only ever shows the actual Adena
 * account; there is no simulated wallet, so nothing here needs a badge.
 */
export function WalletButton({ className }: { className?: string }) {
  const { wallet } = useApp();
  const navigate = useNavigate();
  const { openConnect, connectDialog } = useConnectWallet();
  const { toast } = useToast();

  /* Surface connect failures (not installed, rejected prompt, locked
     wallet, network errors) wherever the button is mounted - not every
     page renders the error. */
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
      <span className="num text-[13px] font-semibold text-ink">
        {shortAddress(wallet.address ?? "")}
      </span>
      {wallet.balanceUgnot !== undefined && (
        <span className="num text-[13px] font-bold text-accent-deep">
          {formatGnot(wallet.balanceUgnot)} GNOT
        </span>
      )}
    </button>
  );
}
