import { StrictMode } from "react";
import { createRoot } from "react-dom/client";
import { BrowserRouter } from "react-router-dom";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";

/* Browser Buffer polyfill - must run before any @gnolang/gno-js-client
   import (the live read layer lazy-imports it). */
import "@/lib/buffer-polyfill";

/* Brand fonts - self-hosted via @fontsource (no runtime font CDN). */
import "@fontsource-variable/plus-jakarta-sans";
import "@fontsource-variable/inter";

import "@/styles/tokens.css";
import "@/styles/base.css";

import { ToastProvider } from "@/components/ui/Toast";
import { App } from "@/App";

const queryClient = new QueryClient({
  defaultOptions: {
    queries: {
      /* Chain reads are cheap and change on every block; poll or refetch
         manually rather than aggressively refetching. */
      staleTime: 15_000,
      /* One retry, then a visible, recoverable error state. Combined with
         the per-request timeout in @/lib/gno/fetchShim (8s), a dead or
         degraded RPC surfaces a Retry error card within ~17s instead of
         skeletoning for ~40s (the reported post-creation freeze). The
         20s refetch interval and window-focus refetches keep retrying in
         the background, so the error heals itself as soon as the chain
         answers. */
      retry: 1,
      refetchOnWindowFocus: true,
    },
  },
});

createRoot(document.getElementById("root")!).render(
  <StrictMode>
    <QueryClientProvider client={queryClient}>
      <BrowserRouter>
        <ToastProvider>
          <a className="skip-link" href="#main-content">
            Skip to main content
          </a>
          <App />
        </ToastProvider>
      </BrowserRouter>
    </QueryClientProvider>
  </StrictMode>,
);
