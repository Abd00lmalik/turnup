import { lazy, Suspense } from "react";
import { Navigate, Route, Routes } from "react-router-dom";
import { LandingPage } from "@/features/landing/LandingPage";
import { DesignSystemPage } from "@/features/DesignSystemPage";
import { NotFoundPage } from "@/features/NotFoundPage";
import { AppProvider } from "@/lib/wallet/WalletProvider";
import { PreviewProvider } from "@/lib/preview/PreviewProvider";
import { Spinner } from "@/components/ui/Spinner";

/* App routes are code-split so the landing page ships as a small bundle. */
const AppShell = lazy(() =>
  import("@/components/app/AppShell").then((m) => ({ default: m.AppShell })),
);
const HomePage = lazy(() =>
  import("@/features/home/HomePage").then((m) => ({ default: m.HomePage })),
);
const ExplorePage = lazy(() =>
  import("@/features/explore/ExplorePage").then((m) => ({ default: m.ExplorePage })),
);
const MySpotsPage = lazy(() =>
  import("@/features/myspots/MySpotsPage").then((m) => ({ default: m.MySpotsPage })),
);
const DashboardPage = lazy(() =>
  import("@/features/dashboard/DashboardPage").then((m) => ({ default: m.DashboardPage })),
);
const ProfilePage = lazy(() =>
  import("@/features/profile/ProfilePage").then((m) => ({ default: m.ProfilePage })),
);
const ScanPage = lazy(() =>
  import("@/features/scan/ScanPage").then((m) => ({ default: m.ScanPage })),
);
const CreateEventPage = lazy(() =>
  import("@/features/create/CreateEventPage").then((m) => ({ default: m.CreateEventPage })),
);
const EventDetailPage = lazy(() =>
  import("@/features/event/EventDetailPage").then((m) => ({ default: m.EventDetailPage })),
);
const ManageEventPage = lazy(() =>
  import("@/features/event/ManageEventPage").then((m) => ({ default: m.ManageEventPage })),
);

function RouteFallback() {
  return (
    <div className="flex min-h-[50dvh] items-center justify-center" role="status" aria-label="Loading">
      <Spinner size={28} className="text-accent-strong" />
    </div>
  );
}

/**
 * Route map.
 *
 * `/`            landing page (static import - first paint)
 * `/design`      living style guide (internal QA)
 * `/app/*`       application shell (code-split with all app pages)
 */
export function App() {
  return (
    <AppProvider>
      {/* Preview mode is an explicit, labeled design preview that never
          mixes with live data (see lib/preview). */}
      <PreviewProvider>
        <Suspense fallback={<RouteFallback />}>
          <Routes>
            <Route path="/" element={<LandingPage />} />
            <Route path="/design" element={<DesignSystemPage />} />

            <Route path="/app" element={<AppShell />}>
              <Route index element={<Navigate to="/app/home" replace />} />
              <Route path="home" element={<HomePage />} />
              <Route path="explore" element={<ExplorePage />} />
              <Route path="my-spots" element={<MySpotsPage />} />
              <Route path="dashboard" element={<DashboardPage />} />
              <Route path="profile" element={<ProfilePage />} />
              <Route path="scan" element={<ScanPage />} />
              <Route path="create" element={<CreateEventPage />} />
              <Route path="events/:eventId" element={<EventDetailPage />} />
              <Route path="events/:eventId/manage" element={<ManageEventPage />} />
            </Route>

            <Route path="*" element={<NotFoundPage />} />
          </Routes>
        </Suspense>
      </PreviewProvider>
    </AppProvider>
  );
}
