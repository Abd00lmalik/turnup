import { Reveal } from "@/components/landing/Reveal";

/* Step illustrations - simple, warm, on-brand line art. */

function StepArt({ step }: { step: 1 | 2 | 3 }) {
  return (
    <div className="flex h-16 w-16 items-center justify-center rounded-2xl bg-accent-soft text-accent-strong transition-transform duration-300 ease-[cubic-bezier(0.22,1,0.36,1)] group-hover:scale-105 group-hover:rotate-[-2deg]">
      {step === 1 && (
        <svg viewBox="0 0 32 32" width="30" height="30" aria-hidden="true">
          <path
            d="M16 4c5.4 0 9.8 4.3 9.8 9.6 0 6.5-6.5 13.4-9.8 13.4S6.2 20.1 6.2 13.6C6.2 8.3 10.6 4 16 4Z"
            fill="none"
            stroke="currentColor"
            strokeWidth="2.2"
          />
          <circle cx="16" cy="13" r="3.4" fill="currentColor" />
          <circle cx="23" cy="23" r="4.6" fill="none" stroke="currentColor" strokeWidth="2" />
          <path d="M21.4 23l1.2 1.2 2-2.2" fill="none" stroke="currentColor" strokeWidth="1.6" strokeLinecap="round" strokeLinejoin="round" />
        </svg>
      )}
      {step === 2 && (
        <svg viewBox="0 0 32 32" width="30" height="30" aria-hidden="true">
          <rect x="4" y="6" width="24" height="20" rx="4" fill="none" stroke="currentColor" strokeWidth="2.2" />
          <rect x="9" y="11" width="9" height="9" fill="currentColor" opacity="0.25" />
          <path d="M9 20.2l3-3 2.4 2.4 3.6-4" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" />
          <path d="M4 11.5h24" stroke="currentColor" strokeWidth="1.4" />
        </svg>
      )}
      {step === 3 && (
        <svg viewBox="0 0 32 32" width="30" height="30" aria-hidden="true">
          <circle cx="16" cy="16" r="11" fill="none" stroke="currentColor" strokeWidth="2.2" />
          <path d="M10.5 16.3l3.7 3.7 7.3-7.9" fill="none" stroke="currentColor" strokeWidth="2.4" strokeLinecap="round" strokeLinejoin="round" />
        </svg>
      )}
    </div>
  );
}

const steps = [
  {
    step: 1 as const,
    title: "Reserve with a deposit",
    body: "Pick an event and lock your spot with a refundable $GNOT deposit. The amount is set by the organizer and never changes.",
  },
  {
    step: 2 as const,
    title: "Show up and check in",
    body: "At the venue, scan the event's shared QR code. Check-in is open only while the organizer keeps it live.",
  },
  {
    step: 3 as const,
    title: "Get your deposit back",
    body: "The refund happens on-chain in the same check-in transaction. No claims, no forms, no waiting.",
  },
];

export function HowItWorks() {
  return (
    <section id="how-it-works" className="scroll-mt-16 bg-surface">
      <div className="mx-auto max-w-6xl px-4 py-16 sm:px-6 sm:py-24">
        <Reveal>
          <h2 className="text-center font-display text-3xl font-extrabold tracking-tight text-ink sm:text-4xl">
            Three steps. Zero no-shows.
          </h2>
          <p className="mx-auto mt-3 max-w-xl text-center text-ink-muted">
            The deposit is not the price of the event; it is the proof that
            you meant it.
          </p>
        </Reveal>
        <ol className="mt-12 grid gap-10 sm:grid-cols-3 sm:gap-6">
          {steps.map((s, i) => (
            <Reveal as="li" key={s.step} delay={i * 120} className="h-full">
              <div className="group relative flex h-full flex-col items-center text-center sm:items-start sm:text-left">
                {/* dashed connector between steps (desktop only) */}
                {i < steps.length - 1 && (
                  <span
                    aria-hidden="true"
                    className="absolute left-20 top-8 hidden h-0.5 w-[calc(100%-4.5rem)] border-t-2 border-dashed border-border-strong/70 sm:block"
                  />
                )}
                <StepArt step={s.step} />
                <p className="mt-4 font-display text-xs font-bold uppercase tracking-[0.14em] text-accent-strong">
                  Step {s.step}
                </p>
                <h3 className="mt-1.5 font-display text-lg font-bold text-ink">
                  {s.title}
                </h3>
                <p className="mt-2 max-w-xs text-[15px] leading-relaxed text-ink-muted">
                  {s.body}
                </p>
              </div>
            </Reveal>
          ))}
        </ol>
      </div>
    </section>
  );
}
