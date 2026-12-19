import { type AppLocale, AppLocaleSchema } from "./app-locale";

/**
 * アプリの Worker が Next.js へ渡す、URL から決まる文書の言語（<html lang>）。
 * 公開ページは閲覧者のブラウザの言語によらず、ページの言語を lang に出す。
 * 検索エンジン（Bing など）は lang で言語を判定するため。
 */
export const DOCUMENT_LANG_HEADER = "x-ideaboost-document-lang";

/** 英語の公開ページ（LP・解説・説明）は /en の下に置く。 */
const ENGLISH_PREFIX = "/en";

/** 日本語だけで公開しているページ。下の階層も含むものは末尾に / を付けない。 */
const JAPANESE_PAGES = [
  "/",
  "/about",
  "/terms",
  "/privacy",
  "/security",
  "/yt",
];
const JAPANESE_SECTIONS = ["/guides"];

function isUnder(pathname: string, prefix: string): boolean {
  return pathname === prefix || pathname.startsWith(`${prefix}/`);
}

/**
 * パスから文書の言語を決める。ログイン後の画面など、ブラウザの言語で表示する画面は null。
 */
export function documentLangForPath(pathname: string): AppLocale | null {
  if (isUnder(pathname, ENGLISH_PREFIX)) return "en";
  if (JAPANESE_PAGES.includes(pathname)) return "ja";
  if (JAPANESE_SECTIONS.some((section) => isUnder(pathname, section)))
    return "ja";
  return null;
}

/** ヘッダーの値を、対応する言語のときだけ受け取る。 */
export function readDocumentLang(value: string | null): AppLocale | null {
  const parsed = AppLocaleSchema.safeParse(value);
  return parsed.success ? parsed.data : null;
}
