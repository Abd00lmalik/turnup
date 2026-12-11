import { NavLink, Outlet, useLocation } from "react-router-dom";
import { LogoLockup, LogoMark } from "@/design/Logo";
import { WalletButton } from "@/components/app/WalletButton";
import { PageErrorBoundary } from "@/components/app/PageErrorBoundary";
import { PreviewBanner } from "@/lib/preview/PreviewProvider";
import { useMyReservations } from "@/hooks/useEvents";
import { ReservationState } from "@/lib/gno/constants";
import { cn } from "@/lib/cn";

/* ---- nav icons (outline style, 1.7 stroke) ---- */
/* Each icon must be wrapped in an <svg> so React renders real SVG elements;
   bare <path>/<circle> fragments inside a <span> become invalid DOM children
   and the icons silently disappear in the mobile bottom tab bar. */

function NavIcon({ children }: { children: React.ReactNode }) {
  return (
    <svg
      viewBox="0 0 24 24"
      width="22"
      height="22"
      fill="none"
      stroke="currentColor"
      strokeWidth="1.7"
      strokeLinecap="round"
      strokeLinejoin="round"
      aria-hidden="true"
    >
      {children}
    </svg>
  );
}

const icons = {
  home: (
    <NavIcon>
      <path d="M4 11l8-7 8 7" />
      <path d="M6 9.5V20h4.5v-5h3v5H18V9.5" />
    </NavIcon>
  ),
  explore: (
    <NavIcon>
      <circle cx="12" cy="12" r="8.4" />
      <path d="M15.2 8.8l-2 4.4-4.4 2 2-4.4z" />
    </NavIcon>
  ),
  spots: (
    <NavIcon>
      <path d="M12 4.5c3.4 0 6.2 2.7 6.2 6.1 0 4.2-4.2 8.9-6.2 8.9s-6.2-4.7-6.2-8.9c0-3.4 2.8-6.1 6.2-6.1z" />
      <path d="M9.8 11.4l1.5 1.5 3-3.2" />
    </NavIcon>
  ),
  dashboard: (
    <NavIcon>
      <path d="M4.5 19.5h15" />
      <path d="M7 16v-4.5M12 16V7.5M17 16v-6.5" />
    </NavIcon>
  ),
  profile: (
    <NavIcon>
      <circle cx="12" cy="8.4" r="3.4" />
      <path d="M5 19.5c1.2-3.2 4-4.8 7-4.8s5.8 1.6 7 4.8" />
    </NavIcon>
  ),
} as const;

interface NavItem {
  to: string;
  label: string;
  icon: React.ReactNode;
  /** Optional badge count (active reservations). */
  badge?: number;
}

/**
 * AppShell - the authenticated-feeling application frame.
 * Mobile: fixed bottom tab bar (thumb reach) + slim top header.
 * Desktop (sm+): single top navigation.
 * The same five destinations exist everywhere - every wallet is both a
 * guest and an organizer.
 */
export function AppShell() {
  const location = useLocation();
  const reservations = useMyReservations();
  const activeCount =
    reservations.data?.filter((r) => r.state === ReservationState.Active)
      .length ?? 0;

  const items: NavItem[] = [
    { to: "/app/home", label: "Home", icon: icons.home },
    { to: "/app/explore", label: "Explore", icon: icons.explore },
    { to: "/app/my-spots", label: "My Spots", icon: icons.spots, badge: activeCount || undefined },
    { to: "/app/dashboard", label: "Dashboard", icon: icons.dashboard },
    { to: "/app/profile", label: "Profile", icon: icons.profile },
  ];

  const navLinkClass = (isActive: boolean) =>
    cn(
      "inline-flex items-center gap-2 rounded-lg px-3 py-2 font-display text-sm font-semibold transition-colors",
      isActive ? "bg-accent-soft text-accent-deep" : "text-ink-muted hover:text-ink",
    );

  return (
    <div className="flex min-h-dvh flex-col bg-cream">
      {/* ---- preview-mode banner (explicit, labeled, live data never shown) ---- */}
      <PreviewBanner />

      {/* ---- top header (all sizes; nav links hidden on mobile) ---- */}
      <header className="sticky top-0 z-[var(--z-nav)] border-b border-border/70 bg-cream/90 backdrop-blur-md">
        <nav
          aria-label="App"
          className="mx-auto flex max-w-6xl items-center justify-between gap-3 px-4 py-3 sm:px-6"
        >
          <NavLink to="/app/home" aria-label="TurnUp home" className="shrink-0">
            <span className="hidden sm:inline-flex">
              <LogoLockup size={24} />
            </span>
            <span className="sm:hidden">
              <LogoMark size={28} className="text-accent" />
            </span>
          </NavLink>

          <div className="hidden items-center gap-1 sm:flex">
            {items.map((item) => (
              <NavLink key={item.to} to={item.to} className={({ isActive }) => navLinkClass(isActive)}>
                {item.label}
                {item.badge ? (
                  <span className="num rounded-full bg-accent-strong px-1.5 text-[11px] font-bold text-white">
                    {item.badge}
                  </span>
                ) : null}
              </NavLink>
            ))}
          </div>

          <div className="flex items-center gap-2">
            <WalletButton />
          </div>
        </nav>
      </header>

      {/* ---- main ---- */}
      <main
        id="main-content"
        key={location.pathname}
        className="mx-auto w-full max-w-6xl flex-1 px-4 pb-28 pt-6 sm:px-6 sm:pb-12"
      >
        {/* A crash inside any page is contained here; navigation and the
            wallet button stay interactive (post-creation freeze lesson). */}
        <PageErrorBoundary label="app-page">
          <Outlet />
        </PageErrorBoundary>
      </main>

      {/* ---- mobile bottom tab bar ---- */}
      <nav
        aria-label="App sections"
        className={cn(
          "fixed inset-x-0 bottom-0 z-[var(--z-nav)] border-t border-border bg-surface/95",
          "pb-[env(safe-area-inset-bottom)] backdrop-blur-md sm:hidden",
        )}
      >
        <ul className="mx-auto grid max-w-lg grid-cols-5">
          {items.map((item) => (
            <li key={item.to}>
              <NavLink
                to={item.to}
                className={({ isActive }) =>
                  cn(
                    "relative flex h-16 flex-col items-center justify-center gap-1",
                    isActive ? "text-accent-strong" : "text-ink-muted",
                  )
                }
              >
                {({ isActive }) => (
                  <>
                    <span className={cn(isActive && "scale-110 transition-transform")}>
                      {item.icon}
                    </span>
                    <span className="font-display text-[11px] font-semibold leading-none">
                      {item.label}
                    </span>
                    {item.badge ? (
                      <span className="num absolute right-3 top-2.5 rounded-full bg-accent-strong px-1.5 text-[10px] font-bold leading-4 text-white">
                        {item.badge}
                      </span>
                    ) : null}
                  </>
                )}
              </NavLink>
            </li>
          ))}
        </ul>
      </nav>
    </div>
  );
}
