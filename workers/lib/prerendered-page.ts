// 公開ページのうち、公開の前に描いておいた HTML で返せる要求を決める（ADR 0073）。
// 描く側（scripts/prerender-site.mts）と返す側（workers/site-worker.ts）が、同じ名前の付け方を使う。
//
// 載せてよいのは、ログインしていない人には誰にでも同じで、公開した後に変わらないページだけ。
// 規約・プライバシー・セキュリティは、実行時の環境変数（運営者の名前・保存期間など）を読むので載せない。
import { type AppLocale, resolveAppLocale } from "../../contracts/app-locale";
import {
  LANDING_FROM_VIDEO,
  LANDING_TEST,
  LANDING_VARIANT_HEADER,
} from "../../contracts/landing-test";
import { isAnonymousPageRequest } from "./anonymous-page-request";

/** 描いておいた HTML の置き場。このパスを直接開いても、描いた HTML は返さない。 */
export const PRERENDERED_DIR = "/_prerendered";

const PAGES = ["/", "/en", "/yt"];
const SECTIONS = ["/guides", "/en/guides"];

export function isPrerenderedPath(pathname: string): boolean {
  return (
    PAGES.includes(pathname) ||
    SECTIONS.some(
      (section) => pathname === section || pathname.startsWith(`${section}/`),
    )
  );
}

/** トップだけ、A/B テストの変種と YouTube から来た人の入口ごとに描き分ける。null は変種なし（クローラー）。 */
export function prerenderedVariants(pathname: string): (string | null)[] {
  return pathname === "/"
    ? [null, LANDING_FROM_VIDEO, ...LANDING_TEST.variants]
    : [null];
}

export function prerenderedFile(
  pathname: string,
  locale: AppLocale,
  variant: string | null,
): string {
  const page =
    pathname === "/" ? "index" : pathname.slice(1).replaceAll("/", "__");
  return `${PRERENDERED_DIR}/${locale}/${page}${variant ? `.${variant}` : ""}.txt`;
}

/**
 * どこから来たかだけを表し、ページの中身を変えないクエリ。
 * utm_content は og-<id> のときだけ、リンクカードの画像を替える（lib/share-image.ts）。
 */
const REFERRAL_PARAMS =
  /^(?:utm_[a-z]+|fbclid|gclid|gbraid|wbraid|msclkid|ttclid|twclid|yclid|igsh|igshid|si)$/;

function hasOnlyReferralParams(params: URLSearchParams): boolean {
  return [...params].every(
    ([name, value]) =>
      REFERRAL_PARAMS.test(name) &&
      !(name === "utm_content" && value.startsWith("og-")),
  );
}

/** 描いておいた HTML で返せる要求なら、そのファイルの場所を返す。変種のヘッダーは入口の Worker が付けた後で渡す。 */
export function prerenderedFileFor(request: Request): string | null {
  if (request.method !== "GET" && request.method !== "HEAD") return null;
  const url = new URL(request.url);
  if (!isPrerenderedPath(url.pathname)) return null;
  if (!hasOnlyReferralParams(url.searchParams)) return null;
  if (!isAnonymousPageRequest(request)) return null;
  return prerenderedFile(
    url.pathname,
    resolveAppLocale(request.headers.get("accept-language")),
    url.pathname === "/" ? request.headers.get(LANDING_VARIANT_HEADER) : null,
  );
}
