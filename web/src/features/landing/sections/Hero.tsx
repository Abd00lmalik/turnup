import { useNavigate } from "react-router-dom";
import { Button } from "@/components/ui/Button";
import { HeroCanvas } from "@/components/landing/HeroCanvas";
import { Reveal } from "@/components/landing/Reveal";

export function Hero() {
  const navigate = useNavigate();
  return (
    <section className="relative overflow-hidden">
      <HeroCanvas />
      <div className="relative mx-auto max-w-6xl px-6 pt-14 pb-16 text-center sm:pt-24 sm:pb-24">
        <Reveal>
          <p className="mx-auto inline-flex items-center gap-2 rounded-full border border-border-strong bg-surface px-4 py-1.5 text-[13px] font-medium text-ink-muted shadow-card">
            <span className="inline-block h-2 w-2 rounded-full bg-accent" aria-hidden="true" />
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
          <div className="mt-9 flex flex-col items-center justify-center gap-3 sm:flex-row">
            <Button size="lg" onClick={() => navigate("/app/explore")}>
              Explore events
            </Button>
            <Button
              size="lg"
              variant="secondary"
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
