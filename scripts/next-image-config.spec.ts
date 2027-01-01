// @vitest-environment node
import { fileURLToPath } from "node:url";
import { expect, it } from "vitest";
import { unstable_readConfig } from "wrangler";
import nextConfig from "../next.config";

// 本番のアプリの Worker には画像を変換する binding（IMAGES）が無く、/_next/image は元の絵をそのまま返す。
// 絵 1 枚ごとに入口とアプリの 2 つの Worker が動いて遅くなるだけなので、置いてあるファイルを直接読む。
it("画像を変換する binding が無い間は、画像を変換する道を使わない", () => {
  const worker = unstable_readConfig({
    config: fileURLToPath(new URL("../wrangler.jsonc", import.meta.url)),
  });
  expect(worker.images).toBeUndefined();
  expect(nextConfig.images?.unoptimized).toBe(true);
});
