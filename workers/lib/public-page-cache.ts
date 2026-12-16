// 公開の静的ページ（LP・解説・規約など）を、ログインしていない閲覧者にだけ
// Cloudflare のキャッシュ（Cache API）から返し、初回の応答を速くする。
//
// Next.js のルートレイアウトは Cookie（ログイン）とブラウザの言語を読むため、全画面が
// private, no-store になる。そこで Worker の側で、利用者ごとの中身が入らない条件
// （セッションの Cookie なし・GET・クエリなし・RSC でない・公開ページのパス）に限って保存する。
// キーにはデプロイの版を入れ、デプロイすると古いキャッシュ（古い JS・CSS を指す HTML）を使わない。
import { resolveAppLocale } from "../../contracts/app-locale";
import { LANDING_VARIANT_HEADER } from "../../contracts/landing-test";
import { SESSION_COOKIE_NAME } from "../../contracts/session";

/** CDN に置いておく秒数。解説の更新はデプロイで入れ替わるので、短めでよい。 */
export const PUBLIC_PAGE_TTL_SECONDS = 600;

const CACHE_STATUS_HEADER = "x-ideaboost-cache";

/**
 * ログイン状態によらず同じ中身で、利用者のデータを含まない公開ページ。
 * ここに載せるページ（と /guides の下のページ・レイアウト）は、セッションの Cookie と
 * Accept-Language のほかに、Cookie・searchParams・リクエストのヘッダーを読まないこと。
 * 読むと、キーに入らない違いが別の閲覧者に返る。
 * 例外：/ と /en はログイン中だけ ?view=lp を、/ と /guides・/en/guides の下はリンクカードの出し分けに ?utm_content を読む。
 * クエリ付きの要求はキャッシュしないので混ざらない（この条件を緩めるときは見直す）。
 * / は A/B テストの変種（Worker が付けるヘッダー）も読むので、変種をキーに入れる。
 */
const PUBLIC_PAGES = new Set(["/", "/en", "/terms", "/privacy", "/security"]);
const PUBLIC_SECTIONS = ["/guides", "/en/guides"];

/** Next.js のクライアント遷移・先読みのリクエスト。HTML でなく RSC を返すので対象にしない。 */
const RSC_HEADERS = [
  "rsc",
  "next-router-prefetch",
  "next-router-state-tree",
  "next-router-segment-prefetch",
];

function isPublicPage(pathname: string): boolean {
  if (PUBLIC_PAGES.has(pathname)) return true;
  return PUBLIC_SECTIONS.some(
    (section) => pathname === section || pathname.startsWith(`${section}/`),
  );
}

function hasSessionCookie(request: Request): boolean {
  const cookie = request.headers.get("cookie");
  if (!cookie) return false;
  return cookie
    .split(";")
    .some((part) => part.trim().startsWith(`${SESSION_COOKIE_NAME}=`));
}

/**
 * キャッシュしてよいリクエストなら、そのキー（Cache API に渡す URL）を返す。
 * ブラウザの言語（ja / en）で別の版への案内が変わるので、言語ごとに分ける。
 */
export function publicPageCacheKey(
  request: Request,
  version: string | undefined,
): string | null {
  if (!version) return null;
  if (request.method !== "GET") return null;
  const url = new URL(request.url);
  if (url.search !== "") return null;
  if (!isPublicPage(url.pathname)) return null;
  if (hasSessionCookie(request)) return null;
  if (RSC_HEADERS.some((name) => request.headers.has(name))) return null;
  const locale = resolveAppLocale(request.headers.get("accept-language"));
  const key = new URL(url.pathname, url.origin);
  key.searchParams.set("__ib_locale", locale);
  const variant = request.headers.get(LANDING_VARIANT_HEADER);
  if (variant) key.searchParams.set("__ib_lp", variant);
  key.searchParams.set("__ib_version", version);
  return key.toString();
}

/** Cache API に置く写しの見出し。この Worker の Cache API にだけ効く。 */
const STORED_CACHE_CONTROL = `public, s-maxage=${PUBLIC_PAGE_TTL_SECONDS}`;
/**
 * 閲覧者へ返す見出し。Next.js と同じにし、ブラウザや社内の共有プロキシには保存させない
 * （URL だけで保存されると、同じプロキシの後ろのログイン中の人や別の言語の人に LP が返るため）。
 */
const CLIENT_CACHE_CONTROL =
  "private, no-cache, no-store, max-age=0, must-revalidate";

function withCacheStatus(
  response: Response,
  status: string,
  cacheControl?: string,
): Response {
  const headers = new Headers(response.headers);
  headers.set(CACHE_STATUS_HEADER, status);
  if (cacheControl) headers.set("cache-control", cacheControl);
  return new Response(response.body, {
    status: response.status,
    statusText: response.statusText,
    headers,
  });
}

function isStorable(response: Response): boolean {
  return (
    response.status === 200 &&
    !response.headers.has("set-cookie") &&
    (response.headers.get("content-type") ?? "").startsWith("text/html")
  );
}

type WaitUntil = { waitUntil(promise: Promise<unknown>): void };

/**
 * 公開ページならキャッシュから返し、なければ描いて保存する。対象外はそのまま描く。
 * 応答には HIT / MISS / BYPASS を `x-ideaboost-cache` で示す。
 */
export async function servePublicPage(
  request: Request,
  version: string | undefined,
  ctx: WaitUntil,
  render: (request: Request) => Promise<Response>,
): Promise<Response> {
  const key = publicPageCacheKey(request, version);
  if (!key) return render(request);
  const cache = caches.default;
  const cached = await cache.match(key);
  if (cached) return withCacheStatus(cached, "HIT", CLIENT_CACHE_CONTROL);

  const response = await render(request);
  if (!isStorable(response)) return withCacheStatus(response, "BYPASS");
  const served = withCacheStatus(response, "MISS", CLIENT_CACHE_CONTROL);
  const stored = withCacheStatus(served.clone(), "HIT", STORED_CACHE_CONTROL);
  // Next.js の Vary（rsc など）は対象外のリクエストでしか変わらないので、保存する写しからは外す。
  stored.headers.delete("vary");
  ctx.waitUntil(cache.put(key, stored));
  return served;
}
