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
it("api-worker の設定は /api の経路を持たず、アプリの Worker は ideaboost.dev を受ける", () => {
  const read = (path: string) =>
    unstable_readConfig({
      config: fileURLToPath(new URL(`../${path}`, import.meta.url)),
    });
  const api = read("workers/wrangler.jsonc");
  // /api を api-worker が直接受ける経路（ideaboost.dev/api/*）は、Cloudflare のゾーンに置く。
  // 設定に書くと、デプロイのたびにゾーンの経路を変える権限が要り、権限の無いデプロイが途中で止まる。
  expect(api.routes).toBeUndefined();
  expect(api.workers_dev).toBe(true);
  expect(read("wrangler.jsonc").routes).toEqual([
    {
      pattern: "ideaboost.dev",
      zone_name: "ideaboost.dev",
      custom_domain: true,
    },
  ]);
});

// 管理の Worker は Access を置いた admin.ideaboost.dev だけで受け、ほかの入口を開けない（ADR 0071）。
it("管理の Worker は admin.ideaboost.dev だけで受け、api-worker の管理用の入口だけを呼ぶ", () => {
  const admin = unstable_readConfig({
    config: fileURLToPath(new URL("../wrangler.admin.jsonc", import.meta.url)),
  });
  expect(admin.account_id).toBe("b50fc9e60dea7830912d07e616822266");
  expect(admin.workers_dev).toBe(false);
  expect(admin.preview_urls).toBe(false);
  expect(admin.routes).toEqual([
    {
      pattern: "admin.ideaboost.dev",
      zone_name: "ideaboost.dev",
      custom_domain: true,
    },
  ]);
  expect(admin.services).toEqual([
    { binding: "API_WORKER", service: "idea-flow-api", entrypoint: "AdminApi" },
  ]);
  expect(admin.vars).not.toHaveProperty("SESSION_SECRET");
  expect(admin.vars).toMatchObject({
    ACCESS_TEAM_DOMAIN: expect.stringMatching(
      /^https:\/\/.+\.cloudflareaccess\.com$/,
    ),
  });
});

// 公開の Worker で管理の口を閉じる ADMIN_ORIGIN は、本番だけ secret で入れる。
// 設定に書くと手元の開発・テストでも管理の口が閉じる（ADR 0071）。
it.each(["workers/wrangler.jsonc", "wrangler.jsonc"])(
  "%s は ADMIN_ORIGIN を設定に書かない",
  (path) => {
    const config = unstable_readConfig({
      config: fileURLToPath(new URL(`../${path}`, import.meta.url)),
    });
    expect(config.vars ?? {}).not.toHaveProperty("ADMIN_ORIGIN");
  },
);
