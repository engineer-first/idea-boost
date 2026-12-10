// @vitest-environment node
// 本番に出した変更を Bing などへすぐ知らせる（IndexNow）。ChatGPT の検索は Bing の索引を使う。
import { readdirSync, readFileSync } from "node:fs";
import { describe, expect, it, vi } from "vitest";
import {
  changedUrls,
  INDEXNOW_ENDPOINT,
  INDEXNOW_KEY_PATH,
  type IndexNowDeps,
  parseSitemap,
  runIndexNow,
} from "./indexnow.mts";

const ORIGIN = "https://ideaboost.dev";
const SITEMAP_URLS = [
  `${ORIGIN}/`,
  `${ORIGIN}/en`,
  `${ORIGIN}/guides`,
  `${ORIGIN}/guides/hackathon-idea`,
  `${ORIGIN}/guides/idea-voting`,
  `${ORIGIN}/en/guides`,
  `${ORIGIN}/en/guides/idea-voting`,
  `${ORIGIN}/about`,
  `${ORIGIN}/en/about`,
];
const SITEMAP = `<?xml version="1.0" encoding="UTF-8"?>
<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">
${SITEMAP_URLS.map((url) => `<url>\n<loc>${url}</loc>\n<lastmod>2026-11-28</lastmod>\n</url>`).join("\n")}
</urlset>`;
const KEY = "0123456789abcdef0123456789abcdef";
const PREVIOUS = "a".repeat(40);
const CURRENT = "b".repeat(40);

describe("変わった URL を選ぶ", () => {
  it("サイトマップの URL を順に読む", () => {
    expect(parseSitemap(SITEMAP)).toEqual(SITEMAP_URLS);
  });

  it("解説の本文を変えたら、その解説と一覧だけを送る", () => {
    expect(
      changedUrls(
        ["features/landing/logic/guide-idea-voting.ts"],
        SITEMAP_URLS,
      ),
    ).toEqual([`${ORIGIN}/guides`, `${ORIGIN}/guides/idea-voting`]);
  });

  it("解説を新しく足したら、本番のサイトマップに載った新しい日本語と英語の URL を送る", () => {
    const withNewGuide = [
      ...SITEMAP_URLS,
      `${ORIGIN}/guides/lightning-decision-jam`,
      `${ORIGIN}/en/guides/lightning-decision-jam`,
    ];
    expect(
      changedUrls(
        [
          "features/landing/logic/guide-content.ts",
          "features/landing/logic/guide-lightning-decision-jam.ts",
          "features/landing/logic/guide-lightning-decision-jam.en.ts",
        ],
        withNewGuide,
      ),
    ).toEqual(
      expect.arrayContaining([
        `${ORIGIN}/guides/lightning-decision-jam`,
        `${ORIGIN}/en/guides/lightning-decision-jam`,
      ]),
    );
  });

  it("英語の解説の本文を変えたら、その英語の解説と英語の一覧だけを送る", () => {
    expect(
      changedUrls(
        ["features/landing/logic/guide-idea-voting.en.ts"],
        SITEMAP_URLS,
      ),
    ).toEqual([`${ORIGIN}/en/guides`, `${ORIGIN}/en/guides/idea-voting`]);
  });

  it("英語の解説の画面を変えたら、全ページを送る", () => {
    expect(
      changedUrls(["app/en/guides/[slug]/page.tsx"], SITEMAP_URLS),
    ).toEqual(SITEMAP_URLS);
  });

  it("LP だけの部品や英語の LP を変えたら、LP だけを送る", () => {
    for (const file of [
      "features/landing/molecules/landing-hero-section.tsx",
      "features/landing/logic/landing-outcomes.ts",
      "app/en/page.tsx",
    ])
      expect(changedUrls([file], SITEMAP_URLS)).toEqual([
        `${ORIGIN}/`,
        `${ORIGIN}/en`,
      ]);
  });

  it("LP と解説で共有する部品や全体のレイアウトを変えたら、全部を送る", () => {
    for (const file of [
      "features/landing/molecules/guide-article-view.tsx",
      "features/landing/molecules/landing.module.css",
      "features/landing/logic/landing-styles.ts",
      "lib/paper-shadow.ts",
      "app/layout.tsx",
    ])
      expect(changedUrls([file], SITEMAP_URLS)).toEqual(SITEMAP_URLS);
  });

  it("運営者のページだけを変えたら、日本語と英語の /about だけを送る", () => {
    for (const file of [
      "app/en/about/page.tsx",
      "app/about/page.tsx",
      "features/landing/molecules/about-view.tsx",
      "features/landing/logic/about-content.ts",
    ])
      expect(changedUrls([file], SITEMAP_URLS)).toEqual([
        `${ORIGIN}/about`,
        `${ORIGIN}/en/about`,
      ]);
  });

  it("LP の文言（/about の冒頭の一言とコピーも作る）を変えたら、/about も送る", () => {
    expect(changedUrls(["messages/ja/landing.json"], SITEMAP_URLS)).toEqual([
      `${ORIGIN}/`,
      `${ORIGIN}/en`,
      `${ORIGIN}/about`,
      `${ORIGIN}/en/about`,
    ]);
  });

  it("公開ページに関わらない変更・テスト・stories だけなら送らない", () => {
    expect(
      changedUrls(
        [
          "workers/src/room-do.ts",
          "features/board/organisms/board.tsx",
          "features/landing/logic/guide-content.spec.ts",
          "features/landing/molecules/landing-view.stories.tsx",
          "docs/prd.md",
          "features/landing/logic/landing-llms-text.ts",
        ],
        SITEMAP_URLS,
      ),
    ).toEqual([]);
  });

  it("解説の画面が使う LP の部品を変えたら、解説にも送る", () => {
    const dir = "features/landing/molecules";
    const used = new Set(
      readdirSync(dir)
        .filter((name) => /^guide-.+\.tsx$/.test(name))
        .flatMap((name) =>
          [
            ...readFileSync(`${dir}/${name}`, "utf8").matchAll(
              /from "\.\/(landing-[^"]+)"/g,
            ),
          ].map((match) => match[1]),
        ),
    );
    expect(used.size).toBeGreaterThan(0);
    for (const module of used)
      expect(changedUrls([`${dir}/${module}.tsx`], SITEMAP_URLS)).toEqual(
        SITEMAP_URLS,
      );
  });

  it("解説のファイル名は slug と同じにする（変わった解説を名前で見分けるため）", () => {
    const dir = "features/landing/logic";
    const shared = ["guide-content.ts", "guide-metadata.ts", "guide-types.ts"];
    const files = readdirSync(dir).filter(
      (name) =>
        /^guide-.+\.ts$/.test(name) &&
        !name.endsWith(".spec.ts") &&
        !shared.includes(name),
    );
    expect(files.length).toBeGreaterThan(0);
    for (const name of files) {
      const slug = name.slice("guide-".length).replace(/(\.en)?\.ts$/, "");
      expect(readFileSync(`${dir}/${name}`, "utf8")).toContain(
        `slug: "${slug}"`,
      );
    }
  });
});

function deps(overrides: Partial<IndexNowDeps> = {}): IndexNowDeps {
  return {
    previousCommit: vi.fn(async () => PREVIOUS),
    changedFiles: vi.fn(async () => [
      "features/landing/logic/guide-idea-voting.ts",
    ]),
    fetch: vi.fn<typeof fetch>(async (input) => {
      const url = String(input);
      if (url === `${ORIGIN}/sitemap.xml`) return new Response(SITEMAP);
      if (url === `${ORIGIN}${INDEXNOW_KEY_PATH}`) return new Response(KEY);
      if (url === INDEXNOW_ENDPOINT) return new Response(null, { status: 202 });
      return new Response(null, { status: 404 });
    }),
    ...overrides,
  };
}
const env = {
  INDEXNOW_KEY: KEY,
  NEXT_PUBLIC_SITE_URL: ORIGIN,
  TARGET_SHA: CURRENT,
};

describe("リリース後に送る", () => {
  it("前回の本番との差分で変わった URL を、公開した鍵の場所と一緒に1回で送る", async () => {
    const d = deps();
    const output = await runIndexNow(env, d);
    expect(d.changedFiles).toHaveBeenCalledWith(PREVIOUS, CURRENT);
    const call = vi
      .mocked(d.fetch)
      .mock.calls.find(([url]) => String(url) === INDEXNOW_ENDPOINT);
    expect(call?.[1]?.method).toBe("POST");
    expect(JSON.parse(String(call?.[1]?.body))).toEqual({
      host: "ideaboost.dev",
      key: KEY,
      keyLocation: `${ORIGIN}${INDEXNOW_KEY_PATH}`,
      urlList: [`${ORIGIN}/guides`, `${ORIGIN}/guides/idea-voting`],
    });
    expect(output).toContain("2件");
  });

  it("鍵が未設定なら、明示して送らない", async () => {
    const d = deps();
    const output = await runIndexNow({ ...env, INDEXNOW_KEY: "" }, d);
    expect(output).toContain("未設定");
    expect(d.fetch).not.toHaveBeenCalled();
  });

  it("本番の鍵ファイルが設定と違えば、送らずに失敗を知らせる（403 で無効になる送信をしない）", async () => {
    const d = deps();
    await expect(
      runIndexNow({ ...env, INDEXNOW_KEY: "other-key-123" }, d),
    ).rejects.toThrow("鍵ファイル");
    expect(
      vi
        .mocked(d.fetch)
        .mock.calls.some(([url]) => String(url) === INDEXNOW_ENDPOINT),
    ).toBe(false);
  });

  it("同じ commit の再公開や、公開ページが変わらないリリースでは送らない", async () => {
    const same = deps({ previousCommit: vi.fn(async () => CURRENT) });
    expect(await runIndexNow(env, same)).toContain("送る URL はありません");
    const none = deps({ changedFiles: vi.fn(async () => ["workers/a.ts"]) });
    expect(await runIndexNow(env, none)).toContain("送る URL はありません");
    for (const d of [same, none])
      expect(
        vi
          .mocked(d.fetch)
          .mock.calls.some(([url]) => String(url) === INDEXNOW_ENDPOINT),
      ).toBe(false);
  });

  it("IndexNow が受け付けなかったら、応答コードを示して失敗にする", async () => {
    const d = deps({
      fetch: vi.fn<typeof fetch>(async (input) => {
        const url = String(input);
        if (url === `${ORIGIN}/sitemap.xml`) return new Response(SITEMAP);
        if (url === `${ORIGIN}${INDEXNOW_KEY_PATH}`) return new Response(KEY);
        return new Response(null, { status: 422 });
      }),
    });
    await expect(runIndexNow(env, d)).rejects.toThrow("422");
  });
});
