import { useEffect, useState } from "react";
import QRCode from "qrcode";
import { Button } from "@/components/ui/Button";
import { copyText } from "@/lib/format";
import { useToast } from "@/components/ui/Toast";
import { cn } from "@/lib/cn";

/**
 * QRDisplay - renders the realm-issued event QR payload locally (the
 * `qrcode` package generates it in-browser; nothing leaves the device).
 * The raw payload is shown for manual entry as a fallback. The organizer
 * can save the QR as a PNG, share the payload, or copy the raw code -
 * all offline; the payload itself is the realm's check-in authorization.
 */
export function QRDisplay({
  payload,
  size = 220,
  caption,
  eventId,
  className,
}: {
  payload: string;
  size?: number;
  caption?: string;
  /** Included in the suggested PNG filename when provided. */
  eventId?: number;
  className?: string;
}) {
  const [dataUrl, setDataUrl] = useState<string | null>(null);
  const [failed, setFailed] = useState(false);
  const { toast } = useToast();

  useEffect(() => {
    let cancelled = false;
    setFailed(false);
    setDataUrl(null);
    QRCode.toDataURL(payload, {
      width: size * 2,
      margin: 1,
      errorCorrectionLevel: "M",
      color: { dark: "#292929", light: "#FFFFFF" },
    })
      .then((url) => {
        if (!cancelled) setDataUrl(url);
      })
      .catch(() => {
        if (!cancelled) {
          setFailed(true);
          setDataUrl(null);
        }
      });
    return () => {
      cancelled = true;
    };
  }, [payload, size]);

  const savePng = () => {
    if (!dataUrl) return;
    const a = document.createElement("a");
    a.href = dataUrl;
    a.download = eventId
      ? `turnup-checkin-qr-${eventId}.png`
      : "turnup-checkin-qr.png";
    document.body.appendChild(a);
    a.click();
    a.remove();
  };

  const share = async () => {
    if (typeof navigator.share === "function") {
      try {
        await navigator.share({
          title: "TurnUp check-in code",
          text: payload,
        });
        return;
      } catch {
        /* user dismissed the share sheet, or sharing failed: fall back */
      }
    }
    const ok = await copyText(payload);
    toast(
      ok
        ? { tone: "success", title: "Code copied", description: "Share it with your attendees." }
        : { tone: "error", title: "Copy failed", description: "Select and copy the code manually." },
    );
  };

  return (
    <figure className={cn("flex flex-col items-center", className)}>
      <div
        className="rounded-2xl border border-border bg-surface p-4 shadow-card"
        style={{ width: size + 32, height: size + 32 }}
      >
        {dataUrl ? (
          <img
            src={dataUrl}
            width={size}
            height={size}
            alt={`Check-in QR code for this event. Manual code: ${payload}`}
            className="h-auto w-full"
          />
        ) : (
          <div
            className="flex items-center justify-center text-center text-[13px] text-ink-muted"
            style={{ width: size, height: size }}
          >
            {failed
              ? "QR could not be generated. Use the manual code below."
              : "Generating QR…"}
          </div>
        )}
      </div>
      {caption && (
        <figcaption className="mt-3 max-w-xs text-center text-[13px] leading-relaxed text-ink-muted">
          {caption}
        </figcaption>
      )}
      <code className="num mt-3 max-w-full truncate rounded-lg bg-cream px-3 py-1.5 text-[12px] font-semibold text-ink">
        {payload}
      </code>
      <div className="mt-1 flex flex-wrap items-center justify-center gap-1">
        <Button variant="ghost" size="sm" disabled={!dataUrl} onClick={savePng}>
          Save QR
        </Button>
        <Button variant="ghost" size="sm" onClick={share}>
          Share code
        </Button>
        <Button
          variant="ghost"
          size="sm"
          onClick={async () => {
            const ok = await copyText(payload);
            toast(
              ok
                ? { tone: "success", title: "Code copied" }
                : { tone: "error", title: "Copy failed", description: "Select and copy the code manually." },
            );
          }}
        >
          Copy code
        </Button>
      </div>
    </figure>
  );
}
