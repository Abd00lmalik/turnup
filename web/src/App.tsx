import { Route, Routes } from "react-router-dom";
import { LandingPage } from "@/features/landing/LandingPage";
import { NotFoundPage } from "@/features/NotFoundPage";
import { DesignSystemPage } from "@/features/DesignSystemPage";

/**
 * Route map.
 *
 * `/`            landing page (Stage 4C)
 * `/design`      living style guide (internal QA — tokens & components)
 * `/app/*`       application shell (Stage 4D)
 */
export function App() {
  return (
    <Routes>
      <Route path="/" element={<LandingPage />} />
      <Route path="/design" element={<DesignSystemPage />} />
      <Route path="*" element={<NotFoundPage />} />
    </Routes>
  );
}
