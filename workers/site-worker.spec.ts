import { describe, expect, it, vi } from "vitest";
import { LANDING_TEST_COOKIE } from "../contracts/landing-test";
import { SESSION_COOKIE_NAME } from "../contracts/session-cookie";
import siteWorker from "./site-worker";

const BROWSER =
  "Mozilla/5.0 (iPhone; CPU iPhone OS 19_0 like Mac OS X) Safari/605";

function setup({ missing = false } = {}) {
  const assets = vi.fn(async (_url: string) =>
    missing
      ? new Response("Not Found", { status: 404 })
      : new Response("<html>描いておいたページ</html>"),
  );
  const app = vi.fn(
    async (_request: Request) => new Response("アプリの Worker"),
  );
  const env = {
    ASSETS: { fetch: assets as unknown as typeof fetch },
    APP_WORKER: { fetch: app as unknown as typeof fetch },
  };
  const open = (path: string, init: RequestInit = {}) => {
    const request = new Request(`https://ideaboost.dev${path}`, {
      ...init,
      headers: {
        "user-agent": BROWSER,
        "accept-language": "ja",
        ...(init.headers as Record<string, string>),
      },
    });
    return { request, response: siteWorker.fetch(request, env) };
  };
  const file = () => new URL(assets.mock.calls[0][0]).pathname;
  return { assets, app, open, file };
}

describe("描いておいた HTML を返す", () => {
  it.each([
    ["/guides", "/_prerendered/ja/guides.txt"],
    ["/guides/brainstorming", "/_prerendered/ja/guides__brainstorming.txt"],
    ["/en", "/_prerendered/ja/en.txt"],
    ["/yt", "/_prerendered/ja/yt.txt"],
    [
      "/guides?utm_source=x&utm_content=post-1&fbclid=a",
      "/_prerendered/ja/guides.txt",
    ],
  ])("%s は、アプリの Worker を起こさずに返す", async (path, expected) => {
    const { app, open, file } = setup();
    const response = await open(path).response;
    expect(await response.text()).toBe("<html>描いておいたページ</html>");
    expect(file()).toBe(expected);
    expect(app).not.toHaveBeenCalled();
    expect(response.headers.get("content-type")).toBe(
      "text/html; charset=utf-8",
    );
    // ブラウザや共有プロキシに残ると、同じ URL を開いたログイン中の人に LP が返る。
    expect(response.headers.get("cache-control")).toContain("no-store");
  });

  it("ブラウザの言語ごとに、別の HTML を返す", async () => {
    const { open, file } = setup();
    await open("/en", { headers: { "accept-language": "en-US" } }).response;
    expect(file()).toBe("/_prerendered/en/en.txt");
  });
});

describe("トップの A/B テスト", () => {
  it("初めての人には変種を選んで覚えさせ、その変種の HTML を返す", async () => {
    const { open, file } = setup();
    const response = await open("/").response;
    const variant = response.headers
      .get("set-cookie")
      ?.match(/^ib_lp=hero-copy-1\.([a-z-]+);/)?.[1];
    expect(variant).toBeTruthy();
    expect(file()).toBe(`/_prerendered/ja/index.${variant}.txt`);
  });

  it("覚えている人には同じ変種を返し、Cookie を渡し直さない", async () => {
    const { open, file } = setup();
    const response = await open("/", {
      headers: { cookie: `${LANDING_TEST_COOKIE}=hero-copy-1.meeting` },
    }).response;
    expect(file()).toBe("/_prerendered/ja/index.meeting.txt");
    expect(response.headers.has("set-cookie")).toBe(false);
  });

  it("YouTube から来た人には動画の人向けの入口を、クローラーには変種なしを返す", async () => {
    const video = setup();
    await video.open("/?utm_source=youtube").response;
    expect(video.file()).toBe("/_prerendered/ja/index.from-video.txt");
    const crawler = setup();
    const response = await crawler.open("/", {
      headers: { "user-agent": "Googlebot/2.1" },
    }).response;
    expect(crawler.file()).toBe("/_prerendered/ja/index.txt");
    expect(response.headers.has("set-cookie")).toBe(false);
  });
});

describe("アプリの Worker へ、届いた要求のまま渡す", () => {
  it.each<[string, string, RequestInit]>([
    [
      "ログイン中の人",
      "/",
      { headers: { cookie: `a=1; ${SESSION_COOKIE_NAME}=token` } },
    ],
    ["画面の中の移動・先読み", "/guides", { headers: { rsc: "1" } }],
    ["Server Action", "/guides", { method: "POST", body: "x" }],
    ["中身を変えるクエリ", "/?view=lp", {}],
    ["公開後の確認（deploy.yml）", "/?check=app", {}],
    ["リンクカードを選ぶクエリ", "/?utm_content=og-d", {}],
    ["アプリの画面", "/login", {}],
    ["実行時の設定を読むページ", "/privacy", {}],
    ["似た名前の別のページ", "/guidesx", {}],
  ])("%s", async (_name, path, init) => {
    const { assets, app, open } = setup();
    const { request, response } = open(path, init);
    expect(await (await response).text()).toBe("アプリの Worker");
    expect(app).toHaveBeenCalledWith(request);
    expect(assets).not.toHaveBeenCalled();
  });

  it("描いた HTML が見つからないときも、今までどおりアプリの Worker が描く", async () => {
    const { app, open } = setup({ missing: true });
    const { request, response } = open("/guides/new-article");
    expect(await (await response).text()).toBe("アプリの Worker");
    expect(app).toHaveBeenCalledWith(request);
  });
});

it("描いておいた HTML を、置き場のパスのままは配らない", async () => {
  const { assets, open } = setup();
  expect((await open("/_prerendered/ja/index.txt").response).status).toBe(404);
  expect(assets).not.toHaveBeenCalled();
});
