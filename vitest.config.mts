import react from "@vitejs/plugin-react";
import { defineConfig } from "vitest/config";

export default defineConfig({
  plugins: [react()],
  resolve: {
    tsconfigPaths: true,
  },
  test: {
    // 子プロセス（forks）より起動が軽い。ファイルごとの分離（isolate）は既定のまま保つ。
    // 全件で約75秒が約58秒になった（手元、2026-12-10）。
    pool: "threads",
    environment: "jsdom",
    setupFiles: ["./vitest.setup.ts"],
    include: [
      "app/**/*.{test,spec}.{ts,tsx}",
      "features/**/*.{test,spec}.{ts,tsx}",
      "lib/**/*.{test,spec}.{ts,tsx}",
      "contracts/**/*.{test,spec}.{ts,tsx}",
      "components/**/*.{test,spec}.{ts,tsx}",
      ".claude/hooks/**/*.spec.ts",
      ".github/scripts/**/*.spec.ts",
      "scripts/**/*.spec.ts",
    ],
    coverage: {
      provider: "v8",
      reporter: ["text"],
      include: [
        "app/**/*.{ts,tsx}",
        "features/**/*.{ts,tsx}",
        "lib/**/*.{ts,tsx}",
        "contracts/**/*.{ts,tsx}",
        "scripts/**/*.mjs",
      ],
      exclude: ["**/*.{test,spec}.{ts,tsx}"],
    },
  },
});
