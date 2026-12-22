// Build for Vercel: a static single-page app. It runs in demo mode (VITE_API_MODE=mock): the data lives in the browser,
// so every visitor gets their own private copy of the sample data. Real data needs the Node + MySQL server (server/).
import { defineConfig } from "@lovable.dev/vite-tanstack-config";

export default defineConfig({
  nitro: false,
  vite: { base: "/" },
  tanstackStart: {
    spa: { enabled: true, prerender: { outputPath: "/index.html" } },
  },
});
