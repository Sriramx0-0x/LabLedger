/**
 * Integration tests: real server code against the real dev database.
 * Kept apart from unit tests because they need Postgres running (pnpm db:up).
 */
import path from "node:path";
import { defineConfig } from "vitest/config";

// Node's built-in .env loader: gives the tests the same DATABASE_URL as `pnpm dev`
process.loadEnvFile(".env");

export default defineConfig({
  resolve: { alias: { "@": path.resolve(import.meta.dirname, "src") } },
  test: {
    include: ["tests/integration/**/*.test.ts"],
    environment: "node",
    fileParallelism: false, // tests share one database
    globalSetup: ["./tests/global-setup.ts"], // re-seed: same demo data every run
  },
});
