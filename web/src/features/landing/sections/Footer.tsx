import { Link } from "react-router-dom";
import { LogoLockup } from "@/design/Logo";

const linkClass =
  "w-fit text-ink-muted transition-colors hover:text-ink hover:underline hover:decoration-accent/60 hover:underline-offset-4";

export function Footer() {
  return (
    <footer className="border-t border-border bg-cream">
      <div className="mx-auto max-w-6xl px-4 py-12 sm:px-6">
        <div className="flex flex-col gap-10 sm:flex-row sm:justify-between">
          <div className="max-w-xs">
            <LogoLockup size={26} />
            <p className="mt-3 text-sm leading-relaxed text-ink-muted">
              Event reservations with refundable GNOT deposits, built on{" "}
              <a
                href="https://gno.land"
                target="_blank"
                rel="noreferrer"
                className="font-semibold text-accent-deep underline decoration-accent/40 underline-offset-4 transition-colors hover:text-accent-strong"
              >
                Gno.land
              </a>
              .
            </p>
          </div>
          <nav
            aria-label="Footer"
            className="grid grid-cols-2 gap-x-8 gap-y-2 text-sm sm:grid-cols-2 sm:gap-x-12"
          >
            <div className="flex flex-col items-start gap-2">
              <p className="font-display text-[13px] font-bold uppercase tracking-wider text-ink">
                App
              </p>
              <Link to="/app/explore" className={linkClass}>
                Explore events
              </Link>
              <Link to="/app/my-spots" className={linkClass}>
                My spots
              </Link>
              <Link to="/app/create" className={linkClass}>
                Create an event
              </Link>
            </div>
            <div className="flex flex-col items-start gap-2">
              <p className="font-display text-[13px] font-bold uppercase tracking-wider text-ink">
                Project
              </p>
              <Link to="/#how-it-works" className={linkClass}>
                How it works
              </Link>
              <a
                href="https://github.com/Abd00lmalik/turnup"
                target="_blank"
                rel="noreferrer"
                className={linkClass}
              >
                Source code
              </a>
              <a
                href="https://docs.gno.land"
                target="_blank"
                rel="noreferrer"
                className={linkClass}
              >
                Gno docs
              </a>
            </div>
          </nav>
        </div>
        <div className="mt-10 flex flex-col items-start justify-between gap-3 border-t border-border pt-6 text-[13px] text-ink-muted sm:flex-row sm:items-center">
          <p>TurnUp · Onyx testnet (onyx-1) · MIT License</p>
          <p>Not financial advice. Deposits are governed by the realm contract.</p>
        </div>
      </div>
    </footer>
  );
}
