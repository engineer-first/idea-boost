// 公開の静的ページ（LP・解説・規約など）を、ログインしていない閲覧者にだけ
// Cloudflare のキャッシュから返す。ログイン中や利用者のデータがある画面は今までどおり毎回描く。
import { describe, expect, it, vi } from "vitest";
import { LANDING_VARIANT_HEADER } from "../../contracts/landing-test";
import { SESSION_COOKIE_NAME } from "../../contracts/session-cookie";
import { publicPageCacheKey, servePublicPage } from "./public-page-cache";

const VERSION = "version-1";

function get(path: string, init: RequestInit = {}): Request {
  return new Request(`https://ideaboost.dev${path}`, init);
}

describe("publicPageCacheKey", () => {
  it.each([
    "/",
    "/en",
    "/guides",
    "/guides/hackathon-idea",
    "/en/guides",
    "/en/guides/online-brainstorming-tools",
    "/terms",
    "/privacy",
    "/security",
  ])("公開の静的ページ %s はキャッシュの対象にする", (path) => {
    expect(publicPageCacheKey(get(path), VERSION)).not.toBeNull();
  });

  it.each([
    "/home",
    "/login",
    "/about",
    "/rooms/abc",
    "/account",
    "/admin",
    "/guidesx",
    "/api/rooms",
  ])("それ以外の %s は対象にしない", (path) => {
    expect(publicPageCacheKey(get(path), VERSION)).toBeNull();
  });

  it("セッションの Cookie を持つリクエストは対象にしない", () => {
    const request = get("/guides", {
      headers: { cookie: `a=1; ${SESSION_COOKIE_NAME}=token` },
    });
    expect(publicPageCacheKey(request, VERSION)).toBeNull();
  });

  it.each([
    `${SESSION_COOKIE_NAME}=token`,
    `a=1;${SESSION_COOKIE_NAME}=token`,
    `a=1;   ${SESSION_COOKIE_NAME}=token; b=2`,
  ])(
    "Cookie の書き方が違ってもセッションがあれば対象にしない（%s）",
    (cookie) => {
      expect(
        publicPageCacheKey(get("/guides", { headers: { cookie } }), VERSION),
      ).toBeNull();
    },
  );

  it("GET 以外・クエリ付き・RSC のリクエストは対象にしない", () => {
    expect(
      publicPageCacheKey(get("/guides", { method: "POST" }), VERSION),
    ).toBeNull();
    expect(publicPageCacheKey(get("/guides?next=/home"), VERSION)).toBeNull();
    expect(
      publicPageCacheKey(get("/guides", { headers: { rsc: "1" } }), VERSION),
    ).toBeNull();
    expect(
      publicPageCacheKey(
        get("/guides", { headers: { "next-router-prefetch": "1" } }),
        VERSION,
      ),
    ).toBeNull();
  });

  it("デプロイの版が分からないときは対象にしない", () => {
    expect(publicPageCacheKey(get("/guides"), undefined)).toBeNull();
  });

  it("ブラウザの言語（ja / en）と版ごとに別のキーにする", () => {
    const ja = publicPageCacheKey(
      get("/", { headers: { "accept-language": "ja-JP,ja;q=0.9" } }),
      VERSION,
    );
    const en = publicPageCacheKey(
      get("/", { headers: { "accept-language": "en-US" } }),
      VERSION,
    );
    const next = publicPageCacheKey(
      get("/", { headers: { "accept-language": "en-US" } }),
      "version-2",
    );
    expect(new Set([ja, en, next]).size).toBe(3);
    // 言語の書き方が違っても、同じ言語なら同じキーにする。
    expect(
      publicPageCacheKey(
        get("/", { headers: { "accept-language": "en-GB" } }),
        VERSION,
      ),
    ).toBe(en);
  });

  it("LP の変種（Worker が付けたヘッダー）ごとに別のキーにし、変種なし（クローラー）とも分ける", () => {
    const none = publicPageCacheKey(get("/"), VERSION);
    const control = publicPageCacheKey(
      get("/", { headers: { [LANDING_VARIANT_HEADER]: "control" } }),
      VERSION,
    );
    const b = publicPageCacheKey(
      get("/", { headers: { [LANDING_VARIANT_HEADER]: "b" } }),
      VERSION,
    );
    expect(new Set([none, control, b]).size).toBe(3);
  });
});

describe("servePublicPage", () => {
  const ctx = () => {
    const pending: Promise<unknown>[] = [];
    return {
      waitUntil: (promise: Promise<unknown>) => pending.push(promise),
      settle: () => Promise.all(pending),
    };
  };
  const html = (init: ResponseInit = {}) =>
    new Response("<html>page</html>", {
      status: 200,
      headers: {
        "content-type": "text/html; charset=utf-8",
        "cache-control":
          "private, no-cache, no-store, max-age=0, must-revalidate",
      },
      ...init,
    });

  it("2回目は Next.js を呼ばずにキャッシュから返す", async () => {
    const path = `/guides/cache-hit-${crypto.randomUUID()}`;
    const render = vi.fn(async () => html());
    const first = ctx();
    const miss = await servePublicPage(get(path), VERSION, first, render);
    await first.settle();
    expect(miss.headers.get("x-ideaboost-cache")).toBe("MISS");
    expect(await miss.text()).toBe("<html>page</html>");

    const hit = await servePublicPage(get(path), VERSION, ctx(), render);
    expect(render).toHaveBeenCalledTimes(1);
    expect(hit.headers.get("x-ideaboost-cache")).toBe("HIT");
    expect(await hit.text()).toBe("<html>page</html>");
  });

  it("閲覧者や共有プロキシには保存させない（cache-control は Next.js のまま）", async () => {
    const path = `/guides/cache-header-${crypto.randomUUID()}`;
    const render = async () => html();
    const first = ctx();
    const miss = await servePublicPage(get(path), VERSION, first, render);
    await first.settle();
    const hit = await servePublicPage(get(path), VERSION, ctx(), render);
    for (const response of [miss, hit])
      expect(response.headers.get("cache-control")).toBe(
        "private, no-cache, no-store, max-age=0, must-revalidate",
      );
  });

  it("Set-Cookie を含む応答や 200 以外の応答は保存しない", async () => {
    for (const response of [
      () =>
        html({ headers: { "set-cookie": "x=1", "content-type": "text/html" } }),
      () =>
        new Response("missing", {
          status: 404,
          headers: { "content-type": "text/html" },
        }),
      () => new Response(null, { status: 307, headers: { location: "/home" } }),
    ]) {
      const path = `/guides/no-store-${crypto.randomUUID()}`;
      const render = vi.fn(async () => response());
      const first = ctx();
      const served = await servePublicPage(get(path), VERSION, first, render);
      await first.settle();
      expect(served.headers.get("x-ideaboost-cache")).toBe("BYPASS");
      await servePublicPage(get(path), VERSION, ctx(), render);
      expect(render).toHaveBeenCalledTimes(2);
    }
  });

  it("対象外のリクエストは、応答に手を加えずそのまま返す", async () => {
    const original = html();
    const response = await servePublicPage(
      get("/home"),
      VERSION,
      ctx(),
      async () => original,
    );
    expect(response).toBe(original);
  });
});
