import { useNavigate } from "react-router-dom";
import { LogoLockup } from "@/design/Logo";
import { Button } from "@/components/ui/Button";
import { Hero } from "@/features/landing/sections/Hero";
import { HowItWorks } from "@/features/landing/sections/HowItWorks";
import { Features } from "@/features/landing/sections/Features";
import { EventPreview } from "@/features/landing/sections/EventPreview";
import { Organizers } from "@/features/landing/sections/Organizers";
import { Footer } from "@/features/landing/sections/Footer";

function LandingHeader() {
  const navigate = useNavigate();
  return (
    <header className="sticky top-0 z-[var(--z-nav)] border-b border-border/70 bg-cream/85 backdrop-blur-md">
      <nav
        aria-label="Primary"
        className="mx-auto flex max-w-6xl items-center justify-between gap-2 px-4 py-3.5 sm:gap-3 sm:px-6"
      >
        <a href="/" aria-label="TurnUp home" className="shrink-0">
          <LogoLockup size={24} />
        </a>
        <div className="flex items-center gap-1.5 sm:gap-3">
          {/* Hidden below sm: on small phones the header keeps just the
              primary CTA (Explore is one screen away in the hero + app). */}
          <span className="hidden sm:inline-block">
            <Button
              variant="ghost"
              size="sm"
              onClick={() => navigate("/app/explore")}
            >
              Explore
            </Button>
          </span>
          <Button size="sm" onClick={() => navigate("/app/home")}>
            Open app
          </Button>
        </div>
      </nav>
    </header>
  );
}

/**
 * Landing page - the public story of TurnUp:
 * hero → how it works → features → event preview → organizers → footer.
 */
export function LandingPage() {
  return (
    <div className="min-h-dvh bg-cream">
      <LandingHeader />
      <main id="main-content">
        <Hero />
        <HowItWorks />
        <Features />
        <EventPreview />
        <Organizers />
      </main>
      <Footer />
    </div>
  );
}
