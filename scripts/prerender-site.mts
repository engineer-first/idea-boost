// 公開ページを公開の前に描き、入口の Worker（workers/site-worker.ts）が返す HTML を作る（ADR 0073）。
// npm run build:cf の後に動かす。同じビルドを next start で立ち上げ、言語と A/B テストの変種ごとに取りに行く。
import { spawn } from "node:child_process";
import { cpSync, mkdirSync, rmSync, writeFileSync } from "node:fs";
import { createServer } from "node:net";
import { dirname, join } from "node:path";
import { APP_LOCALES } from "../contracts/app-locale.ts";
import {
  DOCUMENT_LANG_HEADER,
  documentLangForPath,
} from "../contracts/document-lang.ts";
import { LANDING_VARIANT_HEADER } from "../contracts/landing-test.ts";
import {
  isPrerenderedPath,
  prerenderedFile,
  prerenderedVariants,
} from "../workers/lib/prerendered-page.ts";

const outDir = ".open-next/site-assets";

async function freePort(): Promise<number> {
  return new Promise((resolve, reject) => {
    const server = createServer();
    server.once("error", reject);
    server.listen(0, "127.0.0.1", () => {
      const address = server.address();
      server.close(() =>
        typeof address === "object" && address
          ? resolve(address.port)
          : reject(new Error("空いているポートを取れません。")),
      );
    });
  });
}

const port = await freePort();
const origin = `http://127.0.0.1:${port}`;
const next = spawn(
  process.execPath,
  [
    "node_modules/next/dist/bin/next",
    "start",
    "-H",
    "127.0.0.1",
    "-p",
    String(port),
  ],
  { stdio: ["ignore", "ignore", "inherit"] },
);

async function get(path: string, headers: Record<string, string> = {}) {
  const response = await fetch(origin + path, { headers, redirect: "manual" });
  if (response.status !== 200)
    throw new Error(`${path} を描けません（${response.status}）。`);
  return response.text();
}

async function waitUntilReady(): Promise<void> {
  for (let attempt = 0; attempt < 100; attempt++) {
    if (next.exitCode !== null) throw new Error("next start が終了しました。");
    try {
      await get("/robots.txt");
      return;
    } catch {
      await new Promise((resolve) => setTimeout(resolve, 200));
    }
  }
  throw new Error("next start が立ち上がりません。");
}

try {
  await waitUntilReady();
  const listed = [
    ...(await get("/sitemap.xml")).matchAll(/<loc>([^<]+)<\/loc>/g),
  ]
    .map(([, url]) => new URL(url).pathname)
    .filter(isPrerenderedPath);
  // 動画の入口は sitemap に載せていない。
  const paths = [...new Set([...listed, "/yt"])];

  rmSync(outDir, { recursive: true, force: true });
  cpSync(".open-next/assets", outDir, { recursive: true });
  let count = 0;
  for (const path of paths)
    for (const locale of APP_LOCALES)
      for (const variant of prerenderedVariants(path)) {
        const lang = documentLangForPath(path);
        const html = await get(path, {
          "accept-language": locale,
          ...(lang ? { [DOCUMENT_LANG_HEADER]: lang } : {}),
          ...(variant ? { [LANDING_VARIANT_HEADER]: variant } : {}),
        });
        if (!html.includes("</html>"))
          throw new Error(`${path} が途中で切れています。`);
        const file = join(outDir, prerenderedFile(path, locale, variant));
        mkdirSync(dirname(file), { recursive: true });
        writeFileSync(file, html);
        count++;
      }
  process.stdout.write(
    `公開ページを ${paths.length} ページ・${count} 通り描きました。\n`,
  );
} finally {
  next.kill();
}
