import { Reveal } from "@/components/landing/Reveal";

const features = [
  {
    title: "Refunds at check-in",
    body: "Your deposit comes back in the same transaction that records your attendance. The organizer never holds guest money.",
    icon: (
      <svg viewBox="0 0 24 24" width="22" height="22" aria-hidden="true">
        <path
          d="M4 12a8 8 0 0 1 14.5-4.6M20 12a8 8 0 0 1-14.5 4.6"
          fill="none"
          stroke="currentColor"
          strokeWidth="2"
          strokeLinecap="round"
        />
        <path d="M18.5 3.5v4h-4M5.5 20.5v-4h4" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" />
      </svg>
    ),
  },
  {
    title: "No-shows pay the ones who came",
    body: "Choose what happens to forfeited deposits: split among attendees, returned to the organizer, or sent to a beneficiary.",
    icon: (
      <svg viewBox="0 0 24 24" width="22" height="22" aria-hidden="true">
        <circle cx="12" cy="12" r="8.6" fill="none" stroke="currentColor" strokeWidth="2" />
        <path d="M12 7.5v9M7.5 12h9" stroke="currentColor" strokeWidth="2" strokeLinecap="round" />
      </svg>
    ),
  },
  {
    title: "Organizers can commit too",
    body: "Post an optional bond with your event. Cancel or fail to open check-in, and the bond compensates your reservation holders.",
    icon: (
      <svg viewBox="0 0 24 24" width="22" height="22" aria-hidden="true">
        <path
          d="M12 3l7.5 3v5.5c0 4.6-3.2 8-7.5 9.5-4.3-1.5-7.5-4.9-7.5-9.5V6z"
          fill="none"
          stroke="currentColor"
          strokeWidth="2"
          strokeLinejoin="round"
        />
        <path d="M8.8 12.2l2.3 2.3 4.2-4.6" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" />
      </svg>
    ),
  },
  {
    title: "One shared QR, honest rules",
    body: "A single QR per event, displayed at the door or in the meeting room. The contract, not the app, decides if it counts.",
    icon: (
      <svg viewBox="0 0 24 24" width="22" height="22" aria-hidden="true">
        <rect x="3.5" y="3.5" width="7" height="7" rx="1.5" fill="none" stroke="currentColor" strokeWidth="2" />
        <rect x="13.5" y="3.5" width="7" height="7" rx="1.5" fill="none" stroke="currentColor" strokeWidth="2" />
        <rect x="3.5" y="13.5" width="7" height="7" rx="1.5" fill="none" stroke="currentColor" strokeWidth="2" />
        <path d="M13.5 13.5h3v3h-3zM17.5 17.5h3v3h-3z" fill="currentColor" />
      </svg>
    ),
  },
  {
    title: "Spots move freely",
    body: "Can't make it? Give your reservation to another wallet before the cutoff. No resale, no fees: a straight transfer.",
    icon: (
      <svg viewBox="0 0 24 24" width="22" height="22" aria-hidden="true">
        <path d="M3 9h15M14.5 5.5L18 9l-3.5 3.5" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" />
        <path d="M21 15H6M9.5 11.5L6 15l3.5 3.5" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" />
      </svg>
    ),
  },
  {
    title: "Nobody holds funds hostage",
    body: "Settlement is permissionless. Once an event ends, anyone can finalize payouts. The money always finds its owner.",
    icon: (
      <svg viewBox="0 0 24 24" width="22" height="22" aria-hidden="true">
        <path d="M12 3v18M5 7l14 10M19 7L5 17" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" />
        <circle cx="12" cy="3" r="1.6" fill="currentColor" />
        <circle cx="12" cy="21" r="1.6" fill="currentColor" />
      </svg>
    ),
  },
];

export function Features() {
  return (
    <section className="mx-auto max-w-6xl px-4 py-16 sm:px-6 sm:py-24">
      <Reveal>
        <h2 className="text-center font-display text-3xl font-extrabold tracking-tight text-ink sm:text-4xl">
          Built on promises you can verify
        </h2>
        <p className="mx-auto mt-3 max-w-xl text-center text-ink-muted">
          Every rule lives in one open Gno.land realm. What the contract says
          is what happens.
        </p>
      </Reveal>
      <div className="mt-12 grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
        {features.map((f, i) => (
          <Reveal key={f.title} delay={(i % 3) * 100} className="h-full">
            <div className="group h-full rounded-xl border border-border bg-surface p-6 shadow-card transition-[transform,box-shadow,border-color] duration-300 ease-[cubic-bezier(0.22,1,0.36,1)] hover:-translate-y-1 hover:border-accent-strong/30 hover:shadow-pop">
              <div className="flex h-11 w-11 items-center justify-center rounded-xl bg-accent-soft text-accent-strong transition-transform duration-300 ease-[cubic-bezier(0.22,1,0.36,1)] group-hover:scale-110">
                {f.icon}
              </div>
              <h3 className="mt-4 font-display text-base font-bold text-ink">
                {f.title}
              </h3>
              <p className="mt-1.5 text-[15px] leading-relaxed text-ink-muted">
                {f.body}
              </p>
            </div>
          </Reveal>
        ))}
      </div>
    </section>
  );
}
