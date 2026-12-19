// LP（/）の A/B テストの変種を、アプリの Worker で訪問者ごとに決める（contracts/landing-test.ts）。
// 画面へはヘッダーで渡し、初めての訪問者には Cookie で覚えさせる。公開ページのキャッシュは変種ごとに分ける。
// 検索エンジン・AI のクローラー・リンクのプレビュー取得には変種を付けず、今の LP（対照）を返す。
// 見出しの文言だけを替え、title・description・構造化データ・llms.txt は変えない。
import {
  isLandingTestRunning,
  isRetiredLandingVariantCookie,
  LANDING_FROM_VIDEO,
  LANDING_TEST,
  LANDING_TEST_COOKIE,
  LANDING_VARIANT_HEADER,
  type LandingTest,
  landingTestCookieValue,
  pickLandingVariant,
  readLandingTestCookie,
} from "../../contracts/landing-test";
import { SESSION_COOKIE_NAME } from "../../contracts/session";

/** 変種を覚えておく日数。1 つのテストの期間より長くする。 */
const COOKIE_MAX_AGE_SECONDS = 90 * 24 * 60 * 60;

/**
 * クローラー・プレビュー取得・計測の道具の User-Agent。人のブラウザは Mozilla/... に
 * ブラウザ名が続くだけで、これらの語を含まない（LINE などのアプリ内ブラウザも含まない）。
 */
const CRAWLER =
  /bot(?:\/|;|\)|-|$)|crawl|spider|slurp|archiver|facebookexternalhit|meta-externalagent|externalhit|chatgpt|claude-|anthropic|perplexity|bytespider|ccbot|cohere|google-|googleother|applebot|duckassist|mediapartners|feedfetcher|inspectiontool|lighthouse|headless|preview|embedly|validator|curl\/|wget|python|go-http|java\/|node-fetch|axios|okhttp|scrapy|whatsapp/i;

export function isCrawler(userAgent: string | null): boolean {
  if (!userAgent) return true;
  return CRAWLER.test(userAgent);
}

const YOUTUBE_HOSTS = /^(?:(?:www|m)\.)?youtube\.com$|^youtu\.be$/;
/** Android の YouTube アプリから開いたときの参照元。 */
const YOUTUBE_ANDROID_APP =
  /^android-app:\/\/com\.google\.android\.youtube(?:\/|$)/;

/** YouTube のリンク（参照元）か、utm_source=youtube の付いたリンクから来たか。 */
function isFromYouTube(request: Request): boolean {
  if (new URL(request.url).searchParams.get("utm_source") === "youtube")
    return true;
  const referer = request.headers.get("referer");
  if (!referer) return false;
  if (YOUTUBE_ANDROID_APP.test(referer)) return true;
  return YOUTUBE_HOSTS.test(URL.parse(referer)?.hostname ?? "");
}

function hasSessionCookie(cookie: string | null): boolean {
  return (cookie ?? "")
    .split(";")
    .some((part) => part.trim().startsWith(`${SESSION_COOKIE_NAME}=`));
}

export type AssignedLandingVariant = {
  request: Request;
  /** 初めての訪問者に返す Set-Cookie。覚えている人・対象外は null。 */
  setCookie: string | null;
};

/**
 * 利用者が送ってきた同名のヘッダーは捨てる。LP の GET・HEAD で、ログインしていない人のブラウザなら
 * 覚えた変種か新しく選んだ変種を付ける。ログイン中の人はホームへ送られるので付けない。
 * YouTube から来た人はテストに入れず、動画の人向けの 1 画面目の印を付ける（Cookie は渡さない）。
 */
export function assignLandingVariant(
  request: Request,
  test: LandingTest = LANDING_TEST,
  random: () => number = Math.random,
): AssignedLandingVariant {
  const headers = new Headers(request.headers);
  const hadHeader = headers.has(LANDING_VARIANT_HEADER);
  headers.delete(LANDING_VARIANT_HEADER);
  const untouched = {
    request: hadHeader ? new Request(request, { headers }) : request,
    setCookie: null,
  };
  if (request.method !== "GET" && request.method !== "HEAD") return untouched;
  if (new URL(request.url).pathname !== "/") return untouched;
  const cookie = request.headers.get("cookie");
  if (hasSessionCookie(cookie)) return untouched;
  if (isCrawler(request.headers.get("user-agent"))) return untouched;
  if (isFromYouTube(request)) {
    headers.set(LANDING_VARIANT_HEADER, LANDING_FROM_VIDEO);
    return { request: new Request(request, { headers }), setCookie: null };
  }
  if (!isLandingTestRunning(test)) return untouched;

  const remembered = readLandingTestCookie(cookie, test);
  // 途中で外した挑戦者を覚えている人は対照に戻す。初めての人は同じ割合で選ぶ。
  const variant =
    remembered ??
    (isRetiredLandingVariantCookie(cookie, test)
      ? test.variants[0]
      : pickLandingVariant(test, random()));
  headers.set(LANDING_VARIANT_HEADER, variant);
  return {
    request: new Request(request, { headers }),
    setCookie: remembered
      ? null
      : `${LANDING_TEST_COOKIE}=${landingTestCookieValue(test, variant)}; Path=/; Max-Age=${COOKIE_MAX_AGE_SECONDS}; SameSite=Lax; Secure`,
  };
}

/** 応答に Set-Cookie を足す（キャッシュから返した応答も含め、写しを作って足す）。 */
export function withSetCookie(
  response: Response,
  setCookie: string | null,
): Response {
  if (!setCookie) return response;
  const headers = new Headers(response.headers);
  headers.append("set-cookie", setCookie);
  return new Response(response.body, {
    status: response.status,
    statusText: response.statusText,
    headers,
  });
}
