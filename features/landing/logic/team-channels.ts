/**
 * sameAs は、その項目が表すものそのものを指す URL を置く。リポジトリのように運営元のプロフィールでない所は別に持つ。
 * of が "product" の項目は運営チームでなく Idea Boost 自体の公式アカウントで、WebSite の sameAs に置く。
 */
export type TeamChannel = {
  name: string;
  url: string;
  sameAs?: string;
  of?: "team" | "product";
};

/**
 * 運営チーム（ギリ学生）が Idea Boost について記事・動画・投稿を出している公式の発信先（2026-12-03 オーナー依頼）。
 * 公開ページのフッター・構造化データの sameAs・llms.txt に同じ並びで載せ、
 * 人も検索エンジンも AI も、ideaboost.dev と同じ運営元だと結び付けられるようにする。
 */
export const TEAM_CHANNELS: readonly TeamChannel[] = [
  { name: "note", url: "https://note.com/giri_gakusei" },
  { name: "Qiita", url: "https://qiita.com/girigakusei" },
  { name: "Zenn", url: "https://zenn.dev/girigakusei" },
  { name: "YouTube", url: "https://www.youtube.com/@girigakusei" },
  // Idea Boost 公式の X（2026-12-03 オーナー依頼）。
  { name: "X", url: "https://x.com/ideaboost_dev", of: "product" },
  {
    name: "GitHub",
    url: "https://github.com/engineer-first/idea-boost",
    sameAs: "https://github.com/engineer-first",
  },
];

/** 構造化データの Organization の sameAs に並べる URL。 */
export const TEAM_SAME_AS: readonly string[] = TEAM_CHANNELS.filter(
  (channel) => channel.of !== "product",
).map((channel) => channel.sameAs ?? channel.url);

/** 構造化データの WebSite（Idea Boost 自体）の sameAs に並べる URL。 */
export const PRODUCT_SAME_AS: readonly string[] = TEAM_CHANNELS.filter(
  (channel) => channel.of === "product",
).map((channel) => channel.sameAs ?? channel.url);

/** 運営チームの名前。構造化データの Organization に使う。 */
export const TEAM_NAME = "ギリ学生";
