import path from "node:path";
import { fileURLToPath } from "node:url";
import { defineConfig } from "vitest/config";

const __dirname = path.dirname(fileURLToPath(import.meta.url));

export default defineConfig({
  resolve: {
    alias: {
      "@": path.resolve(__dirname, "src"),
    },
  },
  test: {
    exclude: ["**/node_modules/**", "**/dist/**"],
    coverage: {
      provider: "istanbul",
      reporter: ["text", "json", "html"],
      reportsDirectory: "./coverage",
    },
    // `yarn test` runs both; `yarn test:lib` runs only the library for a fast loop.
    projects: [
      { extends: true, test: { name: "lib", include: ["src/**/*.test.ts"] } },
      // Git hook and release tooling in temporary repositories, and benchmark helpers; slower.
      { extends: true, test: { name: "tooling", include: ["scripts/**/*.test.mjs", "benchmarks/**/*.test.mjs"] } },
    ],
  },
});
