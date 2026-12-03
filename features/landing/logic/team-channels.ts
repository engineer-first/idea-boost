export type TeamChannel = { name: string; url: string };

/**
 * 運営チーム（ギリ学生）が Idea Boost について記事・動画を出している公式の発信先（2026-12-03 オーナー依頼）。
 * 公開ページのフッター・構造化データの sameAs・llms.txt に同じ並びで載せ、
 * 人も検索エンジンも AI も、ideaboost.dev と同じ運営元だと結び付けられるようにする。
 */
export const TEAM_CHANNELS: readonly TeamChannel[] = [
  { name: "note", url: "https://note.com/giri_gakusei" },
  { name: "Qiita", url: "https://qiita.com/girigakusei" },
  { name: "Zenn", url: "https://zenn.dev/girigakusei" },
  { name: "YouTube", url: "https://www.youtube.com/@girigakusei" },
  { name: "GitHub", url: "https://github.com/engineer-first/idea-boost" },
];

/** 運営チームの名前。構造化データの Organization に使う。 */
export const TEAM_NAME = "ギリ学生";
