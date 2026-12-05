import { useNavigate } from "react-router-dom";
import { useApp } from "@/lib/wallet/WalletProvider";
import { useDemoBalance } from "@/lib/wallet/useDemoBalance";
import { formatGnot, shortAddress } from "@/lib/format";
import { Badge } from "@/components/ui/Badge";
import { Button } from "@/components/ui/Button";
import { cn } from "@/lib/cn";

/**
 * WalletButton — connection state in one control.
 * Disconnected → CTA; connecting → spinner; connected → address chip +
 * balance (tabular numerals). In demo mode the chip is explicitly tagged.
 */
export function WalletButton({ className }: { className?: string }) {
  const { wallet, connect, isDemo } = useApp();
  const navigate = useNavigate();
  const demoBalance = useDemoBalance(
    isDemo && wallet.status === "connected",
  );

  if (wallet.status === "disconnected") {
    return (
      <Button
        variant="secondary"
        size="sm"
        onClick={() => void connect()}
        className={className}
      >
        Connect wallet
      </Button>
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

  const balance =
    isDemo ? demoBalance.data : wallet.balanceUgnot;

  return (
    <button
      type="button"
      onClick={() => navigate("/app/profile")}
      aria-label="Wallet — open profile"
      className={cn(
        "inline-flex items-center gap-2 rounded-lg border border-border-strong bg-surface px-3 py-2",
        "shadow-card transition-colors hover:bg-cream",
        className,
      )}
    >
      {isDemo && <Badge tone="warning">Demo</Badge>}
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
