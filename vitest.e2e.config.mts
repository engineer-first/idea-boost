import { defineConfig } from "vitest/config";

// 本物の画面とサーバーを通す E2E。サーバーの起動は scripts/e2e.mts（npm run test:e2e）が行う。
export default defineConfig({
  test: {
    environment: "node",
    include: ["tests/e2e/**/*.spec.ts"],
    testTimeout: 120_000,
  },
});
