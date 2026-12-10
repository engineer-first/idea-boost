import type { AppLocale } from "@/lib/i18n/locale";

/**
 * ログイン中でも LP を見るための URL（ヘッダーのロゴとユーザーメニューから開く）。
 * ログイン中に / と /en を開くとホームへ転送するので、この印が付いたときだけ LP を出す。
 * 検索には同じ LP として扱わせるため、canonical は印なしの URL のままにし、サイトマップにも載せない。
 * 全画面の共通ヘッダー（client）からも読むため、LP の部品ごと配信される features/landing の index を通さずここに置く。
 */
export const LOGGED_IN_LANDING_PATHS: Readonly<Record<AppLocale, string>> = {
  ja: "/?view=lp",
  en: "/en?view=lp",
};

/** LP のクエリが、ログイン中でも LP を見せる印か。 */
export function isLandingViewRequested(
  view: string | string[] | undefined,
): boolean {
  return view === "lp";
}
