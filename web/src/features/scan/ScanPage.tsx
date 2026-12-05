import { useCallback, useEffect, useRef, useState } from "react";
import { useNavigate } from "react-router-dom";
import jsQR from "jsqr";
import { Card } from "@/components/ui/Card";
import { Button } from "@/components/ui/Button";
import { Input } from "@/components/ui/Input";
import { useToast } from "@/components/ui/Toast";
import { LogoMark } from "@/design/Logo";
import { useApp } from "@/lib/wallet/WalletProvider";
import { useCheckIn } from "@/hooks/useMutations";
import { QR_PAYLOAD_PREFIX } from "@/lib/gno/constants";

/**
 * Scan to check in.
 *
 * The scanner reads the realm-issued QR payload
 * (turnup://checkin/<eventID>/<secret>) with the device camera via jsQR —
 * decoding is fully local. Manual entry is always available as a fallback.
 *
 * The payload alone proves nothing: the realm (or, in demo mode, the demo
 * store with the same rules) independently verifies the reservation and the
 * check-in window.
 */

interface ParsedPayload {
  eventId: number;
  secret: string;
}

function parsePayload(raw: string): ParsedPayload | null {
  const value = raw.trim();
  if (value.startsWith(QR_PAYLOAD_PREFIX)) {
    const rest = value.slice(QR_PAYLOAD_PREFIX.length);
    const parts = rest.split("/");
    if (parts.length === 2 && Number.isInteger(Number(parts[0])) && parts[1] !== "") {
      return { eventId: Number(parts[0]), secret: parts[1] };
    }
  }
  return null;
}

export function ScanPage() {
  const navigate = useNavigate();
  const { toast } = useToast();
  const { wallet } = useApp();
  const checkIn = useCheckIn();

  const videoRef = useRef<HTMLVideoElement>(null);
  const canvasRef = useRef<HTMLCanvasElement>(null);
  const streamRef = useRef<MediaStream | null>(null);
  const rafRef = useRef(0);
  const handledRef = useRef<string | null>(null);

  const [cameraState, setCameraState] = useState<
    "idle" | "starting" | "running" | "denied" | "unavailable"
  >("idle");
  const [manualPayload, setManualPayload] = useState("");
  const [lastResult, setLastResult] = useState<
    { ok: boolean; title: string; description?: string } | null
  >(null);

  /** Perform the check-in once per unique payload. */
  const handlePayload = useCallback(
    (parsed: ParsedPayload) => {
      const key = `${parsed.eventId}:${parsed.secret}`;
      if (handledRef.current === key) return;
      handledRef.current = key;

      checkIn.mutate(parsed, {
        onSuccess: () => {
          setLastResult({
            ok: true,
            title: "Checked in — deposit refunded",
            description:
              "Your deposit returned in the same transaction. Enjoy the event!",
          });
          toast({ tone: "success", title: "Checked in" });
        },
        onError: (err) => {
          const message =
            err instanceof Error ? err.message : "Something went wrong.";
          setLastResult({
            ok: false,
            title: "Check-in failed",
            description: message,
          });
          handledRef.current = null;
        },
      });
    },
    [checkIn, toast],
  );

  /* ---- camera lifecycle ---- */
  useEffect(() => {
    if (!navigator.mediaDevices?.getUserMedia) {
      setCameraState("unavailable");
      return;
    }
    let cancelled = false;

    const start = async () => {
      setCameraState("starting");
      try {
        const stream = await navigator.mediaDevices.getUserMedia({
          video: { facingMode: "environment" },
        });
        if (cancelled) {
          stream.getTracks().forEach((t) => t.stop());
          return;
        }
        streamRef.current = stream;
        if (videoRef.current) {
          videoRef.current.srcObject = stream;
          await videoRef.current.play();
        }
        setCameraState("running");
      } catch (err) {
        if (cancelled) return;
        setCameraState(
          err instanceof DOMException && err.name === "NotAllowedError"
            ? "denied"
            : "unavailable",
        );
      }
    };
    void start();

    return () => {
      cancelled = true;
      cancelAnimationFrame(rafRef.current);
      streamRef.current?.getTracks().forEach((t) => t.stop());
      streamRef.current = null;
    };
  }, []);

  /* ---- decode loop ---- */
  useEffect(() => {
    if (cameraState !== "running") return;
    let running = true;

    const tick = () => {
      if (!running) return;
      const video = videoRef.current;
      const canvas = canvasRef.current;
      if (video && canvas && video.readyState === video.HAVE_ENOUGH_DATA) {
        const w = video.videoWidth;
        const h = video.videoHeight;
        if (w && h) {
          canvas.width = w;
          canvas.height = h;
          const ctx = canvas.getContext("2d", { willReadFrequently: true });
          if (ctx) {
            ctx.drawImage(video, 0, 0, w, h);
            const image = ctx.getImageData(0, 0, w, h);
            const code = jsQR(image.data, w, h, {
              inversionAttempts: "attemptBoth",
            });
            if (code?.data) {
              const parsed = parsePayload(code.data);
              if (parsed) {
                setLastResult(null);
                handlePayload(parsed);
              }
            }
          }
        }
      }
      rafRef.current = requestAnimationFrame(tick);
    };
    rafRef.current = requestAnimationFrame(tick);

    return () => {
      running = false;
      cancelAnimationFrame(rafRef.current);
    };
  }, [cameraState, handlePayload]);

  const manualParsed = parsePayload(manualPayload);

  if (!wallet.address) {
    return (
      <div className="mx-auto max-w-lg pt-10 text-center">
        <LogoMark size={44} className="mx-auto text-accent" />
        <h1 className="mt-5 font-display text-2xl font-extrabold text-ink">
          Connect your wallet first
        </h1>
        <p className="mt-2 text-sm text-ink-muted">
          Check-in signs a transaction with the wallet holding the reservation.
        </p>
        <Button className="mt-6" onClick={() => navigate("/app/profile")}>
          Go to profile
        </Button>
      </div>
    );
  }

  return (
    <div className="mx-auto max-w-md space-y-5">
      <div>
        <h1 className="font-display text-2xl font-extrabold tracking-tight text-ink">
          Scan to check in
        </h1>
        <p className="mt-1 text-sm text-ink-muted">
          Point the camera at the event QR — the deposit returns in the same
          transaction.
        </p>
      </div>

      {/* ---- result banner ---- */}
      {lastResult && (
        <Card
          className={
            lastResult.ok
              ? "border-transparent bg-success-soft p-4"
              : "border-transparent bg-error-soft p-4"
          }
        >
          <p
            className={`font-display text-[15px] font-bold ${
              lastResult.ok ? "text-success-strong" : "text-error-strong"
            }`}
          >
            {lastResult.title}
          </p>
          {lastResult.description && (
            <p
              className={`mt-1 text-[13px] leading-relaxed ${
                lastResult.ok ? "text-success-strong/90" : "text-error-strong/90"
              }`}
            >
              {lastResult.description}
            </p>
          )}
          {lastResult.ok && (
            <Button
              className="mt-3"
              size="sm"
              variant="secondary"
              onClick={() => navigate("/app/my-spots")}
            >
              View my spots
            </Button>
          )}
        </Card>
      )}

      {/* ---- camera ---- */}
      <div className="relative overflow-hidden rounded-2xl border border-border bg-[#292929] shadow-card">
        <div className="aspect-square w-full">
          <video
            ref={videoRef}
            className="h-full w-full object-cover"
            playsInline
            muted
            aria-label="Camera preview for QR scanning"
          />
          <canvas ref={canvasRef} className="hidden" aria-hidden="true" />
        </div>
        {/* framing guide */}
        <div
          aria-hidden="true"
          className="pointer-events-none absolute inset-0 flex items-center justify-center"
        >
          <div className="relative h-56 w-56 rounded-2xl border-2 border-white/70">
            {[
              "left-[-2px] top-[-2px] border-l-4 border-t-4 rounded-tl-2xl",
              "right-[-2px] top-[-2px] border-r-4 border-t-4 rounded-tr-2xl",
              "left-[-2px] bottom-[-2px] border-l-4 border-b-4 rounded-bl-2xl",
              "right-[-2px] bottom-[-2px] border-r-4 border-b-4 rounded-br-2xl",
            ].map((pos) => (
              <span
                key={pos}
                className={`absolute h-8 w-8 border-accent ${pos}`}
              />
            ))}
          </div>
        </div>
        {cameraState !== "running" && (
          <div className="absolute inset-0 flex flex-col items-center justify-center gap-3 bg-cream/95 p-6 text-center">
            {cameraState === "starting" && (
              <p className="text-sm font-semibold text-ink-muted">
                Starting camera…
              </p>
            )}
            {cameraState === "denied" && (
              <>
                <p className="text-sm font-semibold text-ink">
                  Camera permission denied
                </p>
                <p className="text-[13px] leading-relaxed text-ink-muted">
                  Allow camera access in your browser settings, or enter the
                  code manually below.
                </p>
              </>
            )}
            {cameraState === "unavailable" && (
              <>
                <p className="text-sm font-semibold text-ink">
                  Camera unavailable
                </p>
                <p className="text-[13px] leading-relaxed text-ink-muted">
                  This device or context does not expose a camera. Use the
                  manual code below.
                </p>
              </>
            )}
          </div>
        )}
      </div>

      {/* ---- manual fallback ---- */}
      <Card className="p-5">
        <h2 className="font-display text-base font-bold text-ink">
          Enter the code manually
        </h2>
        <p className="mt-1 text-[13px] leading-relaxed text-ink-muted">
          Ask the organizer for the check-in code — it looks like{" "}
          <code className="num rounded bg-cream px-1.5 py-0.5 text-[12px]">
            turnup://checkin/1/secret
          </code>
          .
        </p>
        <div className="mt-3 space-y-3">
          <Input
            label="Check-in code"
            placeholder="turnup://checkin/…"
            value={manualPayload}
            onChange={(e) => setManualPayload(e.target.value)}
            error={
              manualPayload.trim() && !manualParsed
                ? "Unrecognized code — expected turnup://checkin/<eventID>/<secret>"
                : undefined
            }
          />
          <Button
            disabled={!manualParsed}
            loading={checkIn.isPending}
            onClick={() => manualParsed && handlePayload(manualParsed)}
          >
            Check in
          </Button>
        </div>
      </Card>

      <p className="text-center text-[12px] leading-relaxed text-ink-muted">
        The QR alone proves nothing — the contract independently verifies your
        reservation and the check-in window.
      </p>
    </div>
  );
}
