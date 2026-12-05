import { LogoLockup, LogoMark } from "@/design/Logo";
import { Button } from "@/components/ui/Button";

/**
 * Landing page — Stage 4C will expand this into the full narrative
 * (hero, three-step flow, features, event preview, organizer section,
 * footer). Placeholder shell for the 4B foundation commit.
 */
export function LandingPage() {
  return (
    <main id="main-content" className="min-h-dvh">
      <nav aria-label="Primary" className="mx-auto flex max-w-6xl items-center justify-between px-6 py-5">
        <LogoLockup size={26} />
        <div className="flex gap-2">
          <Button variant="ghost" size="sm">
            Explore events
          </Button>
          <Button size="sm">Open app</Button>
        </div>
      </nav>
      <section className="mx-auto max-w-6xl px-6 pt-16 pb-24 text-center">
        <LogoMark size={56} className="mx-auto text-accent" />
        <h1 className="mx-auto mt-6 max-w-2xl font-display text-4xl font-extrabold tracking-tight text-ink sm:text-6xl">
          Make every spot count
        </h1>
        <p className="mx-auto mt-4 max-w-xl text-lg text-ink-muted">
          Reserve your spot. Show up. Get your deposit back.
        </p>
      </section>
    </main>
  );
}
