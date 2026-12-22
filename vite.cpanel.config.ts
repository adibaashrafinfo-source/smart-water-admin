// Build for a cPanel Node.js app: a static single-page app (dist/client) that talks to the server in server/.
// Lovable keeps using vite.config.ts; this file is only used by `npm run build:cpanel`.
import path from "node:path";
import { defineConfig } from "@lovable.dev/vite-tanstack-config";

const stub = path.resolve(__dirname, "src/api/mock-entry.stub.ts");

export default defineConfig({
  nitro: false,
  vite: {
    base: "/",
    plugins: [
      {
        // Real-server build: leave the demo data and demo business logic out of the browser bundle.
        name: "uh-http-mode",
        enforce: "pre",
        resolveId(source: string, importer?: string) {
          if (importer && /(^|\/)mock-entry$/.test(source) && !importer.includes("mock-entry")) return stub;
          return null;
        },
      },
    ],
  },
  tanstackStart: {
    spa: { enabled: true, prerender: { outputPath: "/index.html" } },
  },
});
