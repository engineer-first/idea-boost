// LP の A/B テストの変種を、アプリの Worker で訪問者ごとに決めて Cookie で覚える。
// 検索エンジンと AI のクローラーには、変種を付けず今の LP（対照）を返す。
import { describe, expect, it } from "vitest";
import type { LandingTest } from "../../contracts/landing-test";
import {
  LANDING_FROM_VIDEO,
  LANDING_VARIANT_HEADER,
} from "../../contracts/landing-test";
import { SESSION_COOKIE_NAME } from "../../contracts/session-cookie";
import { assignLandingVariant, isCrawler } from "./landing-test";

const RUNNING: LandingTest = { id: "hero-copy-1", variants: ["control", "b"] };
const CONTROL_ONLY: LandingTest = { id: "hero-copy-1", variants: ["control"] };
const CHROME =
  "Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0.0.0 Safari/537.36";

function get(path: string, headers: Record<string, string> = {}): Request {
  return new Request(`https://ideaboost.dev${path}`, {
    headers: { "user-agent": CHROME, ...headers },
  });
}

describe("isCrawler", () => {
  it.each([
    "Mozilla/5.0 (compatible; Googlebot/2.1; +http://www.google.com/bot.html)",
    "Mozilla/5.0 AppleWebKit/537.36 (KHTML, like Gecko; compatible; bingbot/2.0; +http://www.bing.com/bingbot.htm) Chrome/116.0.1938.76 Safari/537.36",
    "Mozilla/5.0 AppleWebKit/537.36 (KHTML, like Gecko); compatible; GPTBot/1.2; +https://openai.com/gptbot",
    "Mozilla/5.0 AppleWebKit/537.36 (KHTML, like Gecko); compatible; OAI-SearchBot/1.0; +https://openai.com/searchbot",
    "Mozilla/5.0 AppleWebKit/537.36 (KHTML, like Gecko); compatible; ChatGPT-User/1.0; +https://openai.com/bot",
    "Mozilla/5.0 AppleWebKit/537.36 (KHTML, like Gecko; compatible; ClaudeBot/1.0; +claudebot@anthropic.com)",
    "Claude-User/1.0",
    "Mozilla/5.0 AppleWebKit/537.36 (KHTML, like Gecko; compatible; PerplexityBot/1.0; +https://perplexity.ai/perplexitybot)",
    "Perplexity-User/1.0",
    "Mozilla/5.0 (compatible; Google-InspectionTool/1.0;)",
    "Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/17.0 Safari/605.1.15 (Applebot/0.1; +http://www.apple.com/go/applebot)",
    "meta-externalagent/1.1 (+https://developers.facebook.com/docs/sharing/webmasters/crawler)",
    "facebookexternalhit/1.1",
    "Twitterbot/1.0",
    "Mozilla/5.0 (compatible; Bytespider; spider-feedback@bytedance.com)",
    "CCBot/2.0 (https://commoncrawl.org/faq/)",
    "Mozilla/5.0 (Linux; Android 11; moto g power (2022)) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0.0.0 Mobile Safari/537.36 Chrome-Lighthouse",
    "curl/8.7.1",
    "",
  ])("クローラー・プレビュー取得・計測の道具は対照に回す（%s）", (ua) => {
    expect(isCrawler(ua)).toBe(true);
  });

  it.each([
    CHROME,
    "Mozilla/5.0 (iPhone; CPU iPhone OS 18_0 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/18.0 Mobile/15E148 Safari/604.1",
    "Mozilla/5.0 (iPhone; CPU iPhone OS 18_0 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Mobile/15E148 Safari Line/14.20.0",
    "Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0.0.0 Safari/537.36 Edg/131.0.0.0",
    "Mozilla/5.0 (Linux; Android 10; CUBOT X30) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0.0.0 Mobile Safari/537.36",
  ])("ふつうのブラウザ・アプリ内ブラウザは人として扱う（%s）", (ua) => {
    expect(isCrawler(ua)).toBe(false);
  });
});

describe("assignLandingVariant", () => {
  it("初めての訪問者には変種を選び、画面へヘッダーで渡し、Cookie で覚える", () => {
    const { request, setCookie } = assignLandingVariant(
      get("/"),
      RUNNING,
      () => 0.7,
    );
    expect(request.headers.get(LANDING_VARIANT_HEADER)).toBe("b");
    expect(setCookie).toMatch(/^ib_lp=hero-copy-1\.b; /);
    expect(setCookie).toContain("Path=/");
    expect(setCookie).toContain("SameSite=Lax");
    expect(setCookie).toContain("Secure");
    expect(setCookie).toMatch(/Max-Age=\d+/);
    expect(setCookie).not.toContain("HttpOnly");
  });

  it("同じ人には、覚えた変種を出し続ける（Cookie は書き直さない）", () => {
    const { request, setCookie } = assignLandingVariant(
      get("/", { cookie: "ib_lp=hero-copy-1.b" }),
      RUNNING,
      () => 0,
    );
    expect(request.headers.get(LANDING_VARIANT_HEADER)).toBe("b");
    expect(setCookie).toBeNull();
  });

  it("途中で一覧から外した変種の人は、対照に戻して Cookie を書き直す", () => {
    const { request, setCookie } = assignLandingVariant(
      get("/", { cookie: "ib_lp=hero-copy-1.retired" }),
      RUNNING,
      () => 0.9,
    );
    expect(request.headers.get(LANDING_VARIANT_HEADER)).toBe("control");
    expect(setCookie).toMatch(/^ib_lp=hero-copy-1\.control; /);
  });

  it("前のテストの Cookie は、今のテストで選び直す", () => {
    const { request, setCookie } = assignLandingVariant(
      get("/", { cookie: "ib_lp=old-test.b" }),
      RUNNING,
      () => 0,
    );
    expect(request.headers.get(LANDING_VARIANT_HEADER)).toBe("control");
    expect(setCookie).toMatch(/^ib_lp=hero-copy-1\.control; /);
  });

  it("クローラーには変種を付けず、Cookie も渡さない（今の LP を返す）", () => {
    const { request, setCookie } = assignLandingVariant(
      get("/", { "user-agent": "Mozilla/5.0 (compatible; Googlebot/2.1)" }),
      RUNNING,
      () => 0.7,
    );
    expect(request.headers.has(LANDING_VARIANT_HEADER)).toBe(false);
    expect(setCookie).toBeNull();
  });

  it("ログイン中・トップ以外・GET でないリクエストには付けない", () => {
    for (const request of [
      get("/", { cookie: `${SESSION_COOKIE_NAME}=token` }),
      get("/en"),
      get("/guides"),
      new Request("https://ideaboost.dev/", {
        method: "POST",
        headers: { "user-agent": CHROME },
      }),
    ]) {
      const assigned = assignLandingVariant(request, RUNNING, () => 0.7);
      expect(assigned.request.headers.has(LANDING_VARIANT_HEADER)).toBe(false);
      expect(assigned.setCookie).toBeNull();
    }
  });

  it("対照だけのときは何もしない", () => {
    const { request, setCookie } = assignLandingVariant(
      get("/"),
      CONTROL_ONLY,
      () => 0.7,
    );
    expect(request.headers.has(LANDING_VARIANT_HEADER)).toBe(false);
    expect(setCookie).toBeNull();
  });

  it("クローラーが / に同名のヘッダーを付けてきても捨てる（今の LP のキャッシュを汚さない）", () => {
    const { request } = assignLandingVariant(
      get("/", {
        "user-agent": "Googlebot/2.1",
        [LANDING_VARIANT_HEADER]: "b",
      }),
      RUNNING,
      () => 0.7,
    );
    expect(request.headers.has(LANDING_VARIANT_HEADER)).toBe(false);
  });

  it("利用者が送ってきた同名のヘッダーは捨てる", () => {
    const { request } = assignLandingVariant(
      get("/guides", { [LANDING_VARIANT_HEADER]: "b" }),
      RUNNING,
      () => 0.7,
    );
    expect(request.headers.has(LANDING_VARIANT_HEADER)).toBe(false);
  });
});

describe("YouTube から来た人", () => {
  it.each([
    ["/", "https://www.youtube.com/"],
    ["/", "https://m.youtube.com/watch?v=x"],
    ["/", "https://youtube.com/"],
    ["/", "https://youtu.be/x"],
    ["/", "android-app://com.google.android.youtube/"],
    ["/?utm_source=youtube&utm_medium=video", ""],
    ["/?utm_source=agent-check", "https://www.youtube.com/"],
  ])(
    "A/B テストに入れず、動画の人向けの 1 画面目にする（%s %s）",
    (path, referer) => {
      for (const test of [RUNNING, CONTROL_ONLY]) {
        const { request, setCookie } = assignLandingVariant(
          get(path, referer ? { referer } : {}),
          test,
          () => 0.7,
        );
        expect(request.headers.get(LANDING_VARIANT_HEADER)).toBe(
          LANDING_FROM_VIDEO,
        );
        expect(setCookie).toBeNull();
      }
    },
  );

  it.each([
    ["/", "https://www.google.com/"],
    ["/", "https://youtube.com.example.com/"],
    ["/", "https://notyoutube.com/"],
    ["/", "https://example.com/?u=youtube.com"],
    ["/", "not a url"],
    ["/?utm_source=x", ""],
  ])(
    "ほかから来た人は今までどおり A/B テストに入れる（%s %s）",
    (path, referer) => {
      const { request } = assignLandingVariant(
        get(path, referer ? { referer } : {}),
        RUNNING,
        () => 0.7,
      );
      expect(request.headers.get(LANDING_VARIANT_HEADER)).toBe("b");
    },
  );

  it("クローラー・ログイン中・トップ以外には出さない", () => {
    const referer = "https://www.youtube.com/";
    for (const request of [
      get("/", { referer, "user-agent": "Googlebot/2.1" }),
      get("/?utm_source=youtube", { "user-agent": "Googlebot/2.1" }),
      get("/", { referer, cookie: `${SESSION_COOKIE_NAME}=token` }),
      get("/en", { referer }),
      get("/guides", { referer }),
    ])
      expect(
        assignLandingVariant(request, RUNNING).request.headers.has(
          LANDING_VARIANT_HEADER,
        ),
      ).toBe(false);
  });
});
