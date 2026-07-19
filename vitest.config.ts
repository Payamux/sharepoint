import path from "node:path";
import { defineConfig } from "vitest/config";

export default defineConfig({
  resolve: {
    alias: {
      "@": path.resolve(__dirname, "."),
    },
  },
  test: {
    environment: "node",
    // Valeurs fixes pour des tests déterministes, indépendantes du .env
    // local (certains modules lisent ces variables au chargement).
    env: {
      RATE_LIMIT_MAX_ATTEMPTS: "5",
      RATE_LIMIT_WINDOW_MINUTES: "15",
    },
  },
});
