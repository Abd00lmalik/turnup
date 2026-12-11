import { Card } from "@/components/ui/Card";
import { Button } from "@/components/ui/Button";
import { LogoMark } from "@/design/Logo";
import { useApp } from "@/lib/wallet/WalletProvider";
import { useConnectWallet } from "@/components/app/ConnectWallet";
import { usePreviewMode } from "@/lib/preview/PreviewProvider";
import { CHAIN_ID, GNO_RPC_URL, REALM_PATH, GOOGLE_MAPS_API_KEY } from "@/lib/config";
import { copyText, formatGnot, shortAddress } from "@/lib/format";
import { useToast } from "@/components/ui/Toast";

/** Profile - wallet, network and about. */
export function ProfilePage() {
  const { wallet, disconnect } = useApp();
  const { toast } = useToast();
  const { openDialog, connectDialog } = useConnectWallet();
  const { preview, setPreview } = usePreviewMode();
  const balance = wallet.balanceUgnot;

  return (
    <div className="mx-auto max-w-2xl space-y-5">
      <div>
        <h1 className="font-display text-2xl font-extrabold tracking-tight text-ink sm:text-3xl">
          Profile
        </h1>
        <p className="mt-1 text-sm text-ink-muted">
          Wallet and network.
        </p>
      </div>

      {/* ---- wallet card ---- */}
      <Card className="p-5">
        {/* min-w-0 down the chain lets the full g1 address wrap inside
            the card instead of pushing the Disconnect button off-screen
            (reported on ~360px phones). */}
        <div className="flex items-start justify-between gap-3 sm:gap-4">
          <div className="flex min-w-0 items-start gap-3">
            <span className="flex h-11 w-11 shrink-0 items-center justify-center rounded-xl bg-accent-soft text-accent-strong">
              <LogoMark size={24} variant="filled" />
            </span>
            <div className="min-w-0">
              <h2 className="font-display text-base font-bold text-ink">Wallet</h2>
              {wallet.address ? (
                <button
                  type="button"
                  className="num mt-0.5 block max-w-full text-left text-[13px] font-semibold text-accent-deep underline decoration-accent/40 underline-offset-4"
                  onClick={async () => {
                    const ok = await copyText(wallet.address!);
                    toast(
                      ok
                        ? { tone: "success", title: "Full address copied" }
                        : { tone: "error", title: "Copy failed" },
                    );
                  }}
                  title={`Copy full address: ${wallet.address}`}
                >
                  {shortAddress(wallet.address)}
                </button>
              ) : (
                <p className="mt-0.5 text-[13px] text-ink-muted">Not connected</p>
              )}
            </div>
          </div>
          {wallet.status === "connected" ? (
            <Button
              variant="secondary"
              size="sm"
              onClick={disconnect}
              className="shrink-0"
            >
              Disconnect
            </Button>
          ) : (
            <Button size="sm" onClick={openDialog} className="shrink-0">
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
          </div>
        )}
        {wallet.error && (
          <p className="mt-3 text-[13px] font-medium text-error">{wallet.error}</p>
        )}
      </Card>

      {/* ---- network card ---- */}
      <Card className="p-5">
        <h2 className="font-display text-base font-bold text-ink">Network</h2>
        <dl className="mt-3 space-y-2.5 text-sm">
          <div className="flex items-start justify-between gap-3">
            <dt className="shrink-0 text-ink-muted">Chain</dt>
            <dd className="num min-w-0 break-words text-right font-semibold text-ink">
              {CHAIN_ID}
            </dd>
          </div>
          <div className="flex items-start justify-between gap-3">
            <dt className="shrink-0 text-ink-muted">RPC</dt>
            <dd className="num min-w-0 break-all text-right font-semibold text-ink">
              {GNO_RPC_URL}
            </dd>
          </div>
          <div className="flex items-start justify-between gap-3">
            <dt className="shrink-0 text-ink-muted">Wallet type</dt>
            <dd className="min-w-0 text-right font-semibold text-ink">
              {wallet.status === "connected" ? "Adena" : "-"}
            </dd>
          </div>
          <div className="flex items-start justify-between gap-3">
            <dt className="shrink-0 text-ink-muted">Realm</dt>
            <dd className="num min-w-0 break-all text-right font-semibold text-ink">
              {REALM_PATH}
            </dd>
          </div>
          <div className="flex items-start justify-between gap-3">
            <dt className="shrink-0 text-ink-muted">Google Maps places</dt>
            <dd className="min-w-0 text-right font-semibold text-ink">
              {GOOGLE_MAPS_API_KEY ? "Configured" : "Not configured (manual entry)"}
            </dd>
          </div>
        </dl>
      </Card>

      {/* ---- preview mode card (explicit, labeled, view-only) ---- */}
      <Card className="p-5">
        <div className="flex items-start justify-between gap-4">
          <div>
            <h2 className="font-display text-base font-bold text-ink">
              Preview mode
            </h2>
            <p className="mt-1 max-w-sm text-[13px] leading-relaxed text-ink-muted">
              An independent design preview with clearly labeled sample
              events. It never mixes with live Onyx data and never replaces
              a failed chain read - off is the default.
            </p>
          </div>
          <label className="flex shrink-0 cursor-pointer items-center gap-2">
            <span className="text-[13px] font-semibold text-ink">
              {preview ? "On" : "Off"}
            </span>
            <input
              type="checkbox"
              role="switch"
              aria-label="Toggle preview mode"
              checked={preview}
              onChange={(e) => setPreview(e.target.checked)}
              className="h-5 w-9 cursor-pointer appearance-none rounded-full bg-border-strong transition-colors checked:bg-accent-strong before:block before:h-4 before:w-4 before:translate-x-0.5 before:translate-y-0.5 before:rounded-full before:bg-white before:transition-transform checked:before:translate-x-[18px]"
            />
          </label>
        </div>
        {preview && (
          <p className="mt-3 rounded-lg bg-accent-soft px-3 py-2 text-[12px] font-semibold text-accent-deep">
            Preview mode is on: Home and Explore show sample events under a
            banner. Turn it off to see the real Onyx events.
          </p>
        )}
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
