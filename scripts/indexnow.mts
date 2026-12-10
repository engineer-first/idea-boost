import { appendFileSync } from "node:fs";
import { pathToFileURL } from "node:url";
import { gitReleaseDiff } from "./release-diff.mts";
import { githubApi, prepareRelease } from "./release-history.mts";

/** 送り先。参加している検索エンジン（Bing・Yandex など）すべてに共有される。 */
export const INDEXNOW_ENDPOINT = "https://api.indexnow.org/indexnow";
/** 鍵ファイルの場所。ルート直下に置き、サイト全体の URL を送れるようにする。 */
export const INDEXNOW_KEY_PATH = "/indexnow-key.txt";

export type IndexNowDeps = {
  /** 直前の本番 commit。 */
  previousCommit: (commit: string) => Promise<string>;
  /** 2つの commit の間で変わったファイル。 */
  changedFiles: (previous: string, commit: string) => Promise<string[]>;
  fetch: typeof fetch;
};

export function parseSitemap(xml: string): string[] {
  return [...xml.matchAll(/<loc>\s*([^<\s]+)\s*<\/loc>/g)].map(
    (match) => match[1],
  );
}

/** 解説の本文。日本語は guide-<slug>.ts、英語は guide-<slug>.en.ts。 */
const GUIDE_FILE = /^features\/landing\/logic\/guide-([a-z0-9-]+?)(\.en)?\.ts$/;
const SHARED_GUIDE_FILES = ["content", "metadata", "types"];
/** 公開ページの中身に効かないファイル。 */
const IGNORED = [
  /\.(spec|stories)\.[cm]?tsx?$/,
  /^features\/landing\/logic\/landing-llms-text\.ts$/,
];
/** LP の部品のうち、解説の画面も使うもの（scripts/indexnow.spec.ts が guide-*.tsx の import から確かめる）。 */
const SHARED_LANDING_PARTS = [
  /^features\/landing\/molecules\/landing-site-nav\.tsx$/,
];
/**
 * LP だけに効くファイル。解説の「始める」ボタンの文言も landing.json から来るが、
 * LP の文言を直すたびに全解説を送り直さないよう、LP だけを送る。
 */
const LANDING_ONLY = [
  /^app\/page\.tsx$/,
  /^app\/en\/page\.tsx$/,
  /^public\/landing\//,
  /^features\/landing\/molecules\/landing-[^/]+\.tsx$/,
  /^features\/landing\/logic\/landing-(board-copy|outcomes)\.ts$/,
];
/** LP の文言。/about の冒頭（一言とキャッチコピー）もここから作る。 */
const LANDING_COPY = /^messages\/[^/]+\/landing\.json$/;
/** 運営者のページ（/about・/en/about）だけに効くファイル。 */
const ABOUT_ONLY = [
  /^app\/(en\/)?about\//,
  /^features\/landing\/molecules\/about-[^/]+\.tsx$/,
  /^features\/landing\/logic\/about-[^/]+\.ts$/,
];
/** LP と解説の両方の見た目・中身に効くファイル。 */
const ALL_PAGES = [
  /^features\/landing\//,
  /^app\/(en\/)?guides\//,
  /^app\/(layout\.tsx|globals\.css|design-tokens\.css)$/,
  /^lib\/(share-image|paper-shadow)\.ts$/,
];

/**
 * 変わったファイルから、内容が変わった公開ページの URL を選ぶ。送る候補はサイトマップの URL だけ。
 * 解説の本文（guide-<slug>.ts・英語は guide-<slug>.en.ts）は同じ言語のその解説と一覧に、LP の文言は LP に、
 * 運営者のページの部品はそのページに、共有の部品は全ページに効く。
 */
export function changedUrls(
  files: readonly string[],
  sitemapUrls: readonly string[],
): string[] {
  const sources = files.filter(
    (file) => !IGNORED.some((pattern) => pattern.test(file)),
  );
  let landing = false;
  let about = false;
  let all = false;
  const guides = new Set<string>();
  for (const file of sources) {
    const [, guide, en] = GUIDE_FILE.exec(file) ?? [];
    if (guide && !SHARED_GUIDE_FILES.includes(guide))
      guides.add(`${en ? "/en" : ""}/guides/${guide}`);
    else if (SHARED_LANDING_PARTS.some((pattern) => pattern.test(file)))
      all = true;
    else if (LANDING_COPY.test(file)) {
      // /about の冒頭の一言とキャッチコピーも LP の文言から作る。
      landing = true;
      about = true;
    } else if (LANDING_ONLY.some((pattern) => pattern.test(file)))
      landing = true;
    else if (ABOUT_ONLY.some((pattern) => pattern.test(file))) about = true;
    else if (ALL_PAGES.some((pattern) => pattern.test(file))) all = true;
  }
  return sitemapUrls.filter((url) => {
    if (all) return true;
    const path = new URL(url).pathname.replace(/\/$/, "");
    if (path === "" || path === "/en") return landing;
    if (path === "/about" || path === "/en/about") return about;
    if (path === "/guides" || path === "/en/guides")
      return [...guides].some((guide) => guide.startsWith(`${path}/`));
    return guides.has(path);
  });
}

async function readText(
  send: typeof fetch,
  url: string,
): Promise<string | undefined> {
  const response = await send(url, { signal: AbortSignal.timeout(15_000) });
  return response.ok ? response.text() : undefined;
}

/** 本番公開のあと、前回の本番から変わった公開ページを IndexNow に送る。 */
export async function runIndexNow(
  env: Record<string, string | undefined>,
  deps: IndexNowDeps,
): Promise<string> {
  const key = env.INDEXNOW_KEY?.trim();
  if (!key) return "IndexNow：INDEXNOW_KEY が未設定のため送りませんでした。";
  const commit = env.TARGET_SHA;
  if (!commit) throw new Error("TARGET_SHA が未設定です。");
  const origin = new URL(env.NEXT_PUBLIC_SITE_URL || "https://ideaboost.dev")
    .origin;
  const keyLocation = `${origin}${INDEXNOW_KEY_PATH}`;
  const published = await readText(deps.fetch, keyLocation);
  // 鍵ファイルが壊れたまま気付かれないよう、送らずに失敗にする（記録ジョブは続く）。
  if (published?.trim() !== key)
    throw new Error(
      `本番の鍵ファイル（${keyLocation}）が INDEXNOW_KEY と一致しないため、IndexNow に送りませんでした。`,
    );

  const previous = await deps.previousCommit(commit);
  const files =
    previous === commit ? [] : await deps.changedFiles(previous, commit);
  const sitemap = await readText(deps.fetch, `${origin}/sitemap.xml`);
  if (sitemap === undefined)
    throw new Error("本番のサイトマップを読めませんでした。");
  const urlList = changedUrls(files, parseSitemap(sitemap)).filter(
    (url) => new URL(url).origin === origin,
  );
  if (urlList.length === 0)
    return "IndexNow：公開ページの変更がないため、送る URL はありません。";

  const response = await deps.fetch(INDEXNOW_ENDPOINT, {
    method: "POST",
    headers: { "Content-Type": "application/json; charset=utf-8" },
    signal: AbortSignal.timeout(15_000),
    body: JSON.stringify({
      host: new URL(origin).host,
      key,
      keyLocation,
      urlList,
    }),
  });
  // 200 は受付、202 は鍵の確認待ち。どちらも送信は届いている。
  if (response.status !== 200 && response.status !== 202)
    throw new Error(
      `IndexNow への送信に失敗しました（HTTP ${response.status}）。本番の公開は完了しています。`,
    );
  return [
    `IndexNow：${urlList.length}件の URL を送りました（HTTP ${response.status}）。`,
    ...urlList.map((url) => `- ${url}`),
  ].join("\n");
}

if (
  process.argv[1] &&
  import.meta.url === pathToFileURL(process.argv[1]).href
) {
  try {
    const output = await runIndexNow(process.env, {
      previousCommit: async (commit) =>
        (await prepareRelease(commit, githubApi)).previousCommit,
      changedFiles: async (previous, commit) =>
        (await gitReleaseDiff(previous, commit)).map((file) => file.filename),
      fetch,
    });
    console.log(output);
    if (process.env.GITHUB_STEP_SUMMARY)
      appendFileSync(process.env.GITHUB_STEP_SUMMARY, `${output}\n`);
  } catch (error) {
    console.error(error instanceof Error ? error.message : error);
    process.exitCode = 1;
  }
}
