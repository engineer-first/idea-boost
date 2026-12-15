// @vitest-environment node
import { fileURLToPath } from "node:url";
import { afterEach, expect, it, vi } from "vitest";
import { unstable_readConfig } from "wrangler";

afterEach(() => vi.unstubAllEnvs());

it.each(["workers/wrangler.jsonc", "wrangler.jsonc"])(
  "%s は環境変数なしで本番 D1 の所有アカウントを選ぶ",
  (path) => {
    vi.stubEnv("CLOUDFLARE_ACCOUNT_ID", undefined);
    const config = unstable_readConfig({
      config: fileURLToPath(new URL(`../${path}`, import.meta.url)),
    });
    expect(config.account_id).toBe("b50fc9e60dea7830912d07e616822266");
  },
);

it("本番の api-worker は、自分の AI からつなぐ OAuth の保存先 OAUTH_KV を持ち、つなぐ URL は設定に書かない", () => {
  const config = unstable_readConfig({
    config: fileURLToPath(
      new URL("../workers/wrangler.jsonc", import.meta.url),
    ),
  });
  expect(config.kv_namespaces).toEqual([
    expect.objectContaining({
      binding: "OAUTH_KV",
      id: "459a426c184544c7aa4b83efb48a937d",
    }),
  ]);
  // MCP_RESOURCE は本番だけ secret で入れる。設定に書くとローカルの開発でも本番の URL を案内してしまう。
  expect(config.vars).not.toHaveProperty("MCP_RESOURCE");
});

// WebSocket の握手などブラウザからの /api は、アプリの Worker（Next.js を含む大きな bundle）を
// 起こさずに api-worker へ直接届ける（ADR 0067）。
it("本番の api-worker は ideaboost.dev の /api を直接受け、アプリの Worker は同じホストの残りを受ける", () => {
  const read = (path: string) =>
    unstable_readConfig({
      config: fileURLToPath(new URL(`../${path}`, import.meta.url)),
    });
  const api = read("workers/wrangler.jsonc");
  expect(api.routes).toEqual([
    { pattern: "ideaboost.dev/api/*", zone_name: "ideaboost.dev" },
  ]);
  // wrangler は、経路があると workers.dev を既定で閉じる。経路を足しただけで入口の数を変えない。
  expect(api.workers_dev).toBe(true);
  expect(read("wrangler.jsonc").routes).toEqual([
    {
      pattern: "ideaboost.dev",
      zone_name: "ideaboost.dev",
      custom_domain: true,
    },
  ]);
});
