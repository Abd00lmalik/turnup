import { useNavigate } from "react-router-dom";
import { Button } from "@/components/ui/Button";
import { HeroCanvas } from "@/components/landing/HeroCanvas";
import { Reveal } from "@/components/landing/Reveal";

export function Hero() {
  const navigate = useNavigate();
  return (
    <section className="relative overflow-hidden">
      {/* warm glow behind the headline (decorative, static) */}
      <div
        aria-hidden="true"
        className="pointer-events-none absolute inset-x-0 top-0 h-72 bg-gradient-to-b from-accent-soft/60 to-transparent"
      />
      <HeroCanvas />
      <div className="relative mx-auto max-w-6xl px-4 pb-16 pt-14 text-center sm:px-6 sm:pb-24 sm:pt-24">
        <Reveal>
          <p className="mx-auto inline-flex items-center gap-2 rounded-full border border-border-strong bg-surface px-4 py-1.5 text-[13px] font-medium text-ink-muted shadow-card">
            <span
              className="inline-block h-2 w-2 rounded-full bg-accent animate-[pulse-dot_2.4s_ease-in-out_infinite]"
              aria-hidden="true"
            />
            Event reservations on Gno.land
          </p>
        </Reveal>
        <Reveal delay={80}>
          <h1 className="mx-auto mt-6 max-w-3xl font-display text-4xl font-extrabold leading-[1.08] tracking-tight text-ink sm:text-6xl">
            Make every spot{" "}
            <span className="relative inline-block text-accent-strong">
              count
              <svg
                viewBox="0 0 120 12"
                className="absolute -bottom-1 left-0 w-full"
                aria-hidden="true"
              >
                <path
                  d="M3 9c25-6 65-8 114-3"
                  fill="none"
                  stroke="#EA7137"
                  strokeWidth="3.2"
                  strokeLinecap="round"
                  className="[stroke-dasharray:130] animate-[draw-line_900ms_cubic-bezier(0.22,1,0.36,1)_600ms_both]"
                />
              </svg>
            </span>
          </h1>
        </Reveal>
        <Reveal delay={160}>
          <p className="mx-auto mt-6 max-w-xl text-lg leading-relaxed text-ink-muted sm:text-xl">
            Reserve your spot. Show up. Get your deposit back.
          </p>
        </Reveal>
        <Reveal delay={240}>
          <div className="mt-9 flex w-full flex-col items-center justify-center gap-3 sm:w-auto sm:flex-row">
            <Button
              size="lg"
              className="w-full sm:w-auto"
              onClick={() => navigate("/app/explore")}
              rightIcon={
                <svg
                  viewBox="0 0 16 16"
                  width="16"
                  height="16"
                  aria-hidden="true"
                  fill="none"
                  stroke="currentColor"
                  strokeWidth="2"
                  strokeLinecap="round"
                  strokeLinejoin="round"
                  className="transition-transform duration-200 group-hover/btn:translate-x-0.5"
                >
                  <path d="M2.5 8h11M9.5 4l4 4-4 4" />
                </svg>
              }
            >
              Explore events
            </Button>
            <Button
              size="lg"
              variant="secondary"
              className="w-full sm:w-auto"
              onClick={() =>
                document
                  .getElementById("how-it-works")
                  ?.scrollIntoView({ behavior: "smooth" })
              }
            >
              How it works
            </Button>
          </div>
        </Reveal>
        <Reveal delay={320}>
          <p className="mt-8 text-[13px] text-ink-muted">
            Deposits in $GNOT · refunds on-chain · no intermediaries
          </p>
        </Reveal>
      </div>
    </section>
  );
}
