// Durable Object / Worker のテスト用 Vitest 設定。
// アプリ側 (jsdom) の vitest.config.mts とは実行環境が異なるため分離する。
// Workers の実行環境は cloudflareTest プラグインで構成する。
// 実行: npm run test:workers
import { cloudflareTest, readD1Migrations } from "@cloudflare/vitest-plugin";
import { defineConfig } from "vitest/config";

const migrations = await readD1Migrations("./workers/migrations");

export default defineConfig({
  plugins: [
    cloudflareTest({
      wrangler: { configPath: "./workers/wrangler.jsonc" },
      remoteBindings: false,
      miniflare: {
        bindings: {
          TEST_MIGRATIONS: migrations,
          // テスト専用のセッション秘密。SESSION_SECRET は本番構成（wrangler.jsonc）に
          // 置かず、ここで注入する。既知漏洩値でも短すぎる値でもない任意の固定値。
          SESSION_SECRET: "test-only-session-secret-not-committed-to-prod",
          // 自分の AI からつなぐ MCP の資源 URL。本番は vars で設定する。
          MCP_RESOURCE: "https://api.test/api/mcp",
        },
        kvNamespaces: ["OAUTH_KV"],
        // 共有のテスト用ユーザーが多数のテストで参加しても、招待コードの試行回数の上限
        // （本番は1分30回）に当たらないようにする。上限に当たったときの応答は
        // deployment-settings.spec.ts で制限器を差し替えて確かめる。
        ratelimits: {
          INVITE_CODE_RATE_LIMITER: {
            namespace_id: "1001",
            simple: { limit: 1_000_000, period: 60 },
          },
        },
      },
    }),
  ],
  test: {
    include: ["workers/**/*.spec.ts"],
    exclude: [
      "workers/**/*.verification.spec.ts",
      "workers/**/*.preview.spec.ts",
      // 重さの計測（npm run perf:room）は CI の必須チェックに入れない。
      ...(process.env.IDEA_BOOST_PERF === "1"
        ? []
        : ["workers/**/*.perf.spec.ts"]),
    ],
    setupFiles: ["./workers/test-setup.ts"],
  },
});
