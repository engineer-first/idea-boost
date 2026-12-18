// ミューテーションテスト（npm run test:mutation）が使う Vitest 設定。
// 認可・可視性・セッションの純粋なロジックのテストだけを Node で回す（docs/development/testing.md）。
import { defineConfig } from "vitest/config";

export default defineConfig({
  resolve: { tsconfigPaths: true },
  test: {
    environment: "node",
    include: ["workers/visibility.spec.ts", "lib/session/token.spec.ts"],
  },
});
