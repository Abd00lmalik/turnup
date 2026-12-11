/// <reference types="vitest/config" />
import { defineConfig } from "vitest/config";
import react from "@vitejs/plugin-react";
import tailwindcss from "@tailwindcss/vite";
import { fileURLToPath, URL } from "node:url";

// https://vite.dev/config/
export default defineConfig({
  plugins: [react(), tailwindcss()],
  resolve: {
    alias: {
      "@": fileURLToPath(new URL("./src", import.meta.url)),
      /* The tm2 RPC client imports `fetch` from the cross-fetch
         ponyfill, which captures the native fetch at module-evaluation
         time. Alias it to our guarded shim so every chain request gets
         the bounded timeout (see src/lib/gno/fetchShim.ts). */
      "cross-fetch": fileURLToPath(new URL("./src/lib/gno/fetchShim.ts", import.meta.url)),
    },
  },
  build: {
    target: "es2020",
  },
  test: {
    environment: "jsdom",
    globals: true,
    setupFiles: ["./src/test/setup.ts"],
  },
});
