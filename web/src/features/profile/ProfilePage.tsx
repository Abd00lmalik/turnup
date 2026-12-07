import { Card } from "@/components/ui/Card";
import { Button } from "@/components/ui/Button";
import { Badge } from "@/components/ui/Badge";
import { LogoMark } from "@/design/Logo";
import { useApp } from "@/lib/wallet/WalletProvider";
import { useConnectWallet } from "@/components/app/ConnectWallet";
import { useDemoBalance } from "@/lib/wallet/useDemoBalance";
import { CHAIN_ID, GNO_RPC_URL, LIVE_MODE_AVAILABLE, REALM_PATH } from "@/lib/config";
import { copyText, formatGnot } from "@/lib/format";
import { useToast } from "@/components/ui/Toast";

/** Profile - wallet, network, mode and about. */
export function ProfilePage() {
  const { wallet, disconnect, setMode, liveAvailable, isDemo } = useApp();
  const { toast } = useToast();
  const { openPicker, connectDialog } = useConnectWallet();
  const isDemoWallet = wallet.kind === "demo";
  const demoBalance = useDemoBalance(isDemoWallet && wallet.status === "connected");

  const balance = isDemoWallet ? demoBalance.data : wallet.balanceUgnot;

  return (
    <div className="mx-auto max-w-2xl space-y-5">
      <div>
        <h1 className="font-display text-2xl font-extrabold tracking-tight text-ink sm:text-3xl">
          Profile
        </h1>
        <p className="mt-1 text-sm text-ink-muted">
          Wallet, network and app settings.
        </p>
      </div>

      {/* ---- wallet card ---- */}
      <Card className="p-5">
        <div className="flex items-start justify-between gap-4">
          <div className="flex items-center gap-3">
            <span className="flex h-11 w-11 items-center justify-center rounded-xl bg-accent-soft text-accent-strong">
              <LogoMark size={24} variant="filled" />
            </span>
            <div>
              <h2 className="font-display text-base font-bold text-ink">Wallet</h2>
              {wallet.address ? (
                <button
                  type="button"
                  className="num mt-0.5 text-[13px] font-semibold text-accent-deep underline decoration-accent/40 underline-offset-4"
                  onClick={async () => {
                    const ok = await copyText(wallet.address!);
                    toast(
                      ok
                        ? { tone: "success", title: "Address copied" }
                        : { tone: "error", title: "Copy failed" },
                    );
                  }}
                  title="Copy full address"
                >
                  {wallet.address}
                </button>
              ) : (
                <p className="mt-0.5 text-[13px] text-ink-muted">Not connected</p>
              )}
            </div>
          </div>
          {wallet.status === "connected" ? (
            <Button variant="secondary" size="sm" onClick={disconnect}>
              Disconnect
            </Button>
          ) : (
            <Button size="sm" onClick={openPicker}>
              Connect
            </Button>
          )}
        </div>

        {wallet.status === "connected" && balance !== undefined && (
          <div className="mt-4 rounded-xl bg-cream p-4">
            <p className="text-[11px] font-semibold uppercase tracking-wider text-ink-muted">
              Balance
            </p>
            <p className="num mt-0.5 font-display text-2xl font-extrabold text-ink">
              {formatGnot(balance)} <span className="text-sm text-ink-muted">GNOT</span>
            </p>
            {isDemoWallet && (
              <p className="mt-1 text-[12px] text-ink-muted">
                Simulated balance for the demo wallet.
              </p>
            )}
          </div>
        )}
        {wallet.error && (
          <p className="mt-3 text-[13px] font-medium text-error">{wallet.error}</p>
        )}
      </Card>

      {/* ---- mode card ---- */}
      <Card className="p-5">
        <div className="flex flex-wrap items-start justify-between gap-3">
          <div>
            <h2 className="font-display text-base font-bold text-ink">App mode</h2>
            <p className="mt-1 max-w-sm text-[13px] leading-relaxed text-ink-muted">
              {isDemo
                ? "Demo mode: all data is simulated locally. Nothing touches the blockchain."
                : "Live mode: events, deposits and actions come from the realm via Onyx."}
            </p>
          </div>
          <Badge tone={isDemo ? "warning" : "success"} dot>
            {isDemo ? "Demo data" : "Live chain"}
          </Badge>
        </div>
        <div className="mt-4 flex gap-2">
          <Button
            size="sm"
            variant={isDemo ? "primary" : "secondary"}
            onClick={() => setMode("demo")}
          >
            Demo
          </Button>
          <Button
            size="sm"
            variant={!isDemo ? "primary" : "secondary"}
            disabled={!liveAvailable}
            onClick={() => setMode("live")}
            title={
              liveAvailable
                ? "Read events from the realm"
                : "A deployed realm path (VITE_REALM_PATH) is required first"
            }
          >
            Live
          </Button>
        </div>
        {!LIVE_MODE_AVAILABLE && (
          <p className="mt-3 text-[12px] leading-relaxed text-ink-muted">
            Live mode unlocks once the realm is deployed and its path is
            configured (VITE_REALM_PATH).
          </p>
        )}
      </Card>

      {/* ---- network card ---- */}
      <Card className="p-5">
        <h2 className="font-display text-base font-bold text-ink">Network</h2>
        <dl className="mt-3 space-y-2 text-sm">
          <div className="flex justify-between gap-4">
            <dt className="text-ink-muted">Chain</dt>
            <dd className="num font-semibold text-ink">{CHAIN_ID}</dd>
          </div>
          <div className="flex justify-between gap-4">
            <dt className="text-ink-muted">RPC</dt>
            <dd className="num truncate font-semibold text-ink">{GNO_RPC_URL}</dd>
          </div>
          <div className="flex justify-between gap-4">
            <dt className="text-ink-muted">Wallet type</dt>
            <dd className="font-semibold text-ink">
              {wallet.status === "connected"
                ? isDemoWallet
                  ? "Simulated (demo)"
                  : "Adena"
                : "-"}
            </dd>
          </div>
          {!isDemo && (
            <div className="flex justify-between gap-4">
              <dt className="text-ink-muted">Realm</dt>
              <dd className="num truncate font-semibold text-ink">{REALM_PATH}</dd>
            </div>
          )}
        </dl>
      </Card>

      {/* ---- about card ---- */}
      <Card className="flex items-start gap-4 p-5">
        <LogoMark variant="outline" size={32} className="mt-0.5 text-ink-muted" />
        <div>
          <h2 className="font-display text-base font-bold text-ink">TurnUp</h2>
          <p className="mt-1 text-[13px] leading-relaxed text-ink-muted">
            Event reservations with refundable GNOT deposits on Gno.land.
            Deposits are held by the realm contract and released at check-in;
            the app never touches your funds.
          </p>
        </div>
      </Card>

      {connectDialog}
    </div>
  );
}
