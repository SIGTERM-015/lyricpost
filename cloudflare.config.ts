import { defineConfig } from "cf/config";
import * as entrypoint from "./worker/index.ts" with { type: "cf-worker" };

export default defineConfig({
  worker: {
    name: "lyricpost",
    compatibilityDate: "2026-11-01",
    entrypoint,
    assets: {
      notFoundHandling: "single-page-application",
      runWorkerFirst: ["/api/*"],
    },
    domains: ["lyricpost.sigterm.vodka"],
    observability: { enabled: true },
  },
});
