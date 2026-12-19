// ホームのテーマの例。学校・ハッカソン・チームの課題や、ふだんの相談など、Idea Boost を使う場面の題。
// 実在の会社名や人名は使わない。1 組の 3 つは、広い画面で 1 行に収まる長さにする
// （入力欄の下の余白から主ボタンを押し下げない）。
const THEME_SETS = [
  { placeholder: "aiFeature", examples: ["festival", "hackathon", "team"] },
  { placeholder: "members", examples: ["lunch", "welcome", "newFeature"] },
  { placeholder: "shoppingStreet", examples: ["graduation", "trip", "event"] },
  { placeholder: "lostItems", examples: ["recruit", "menu", "meeting"] },
  { placeholder: "iceBreak", examples: ["study", "chores", "morning"] },
] as const;

export const THEME_SET_COUNT = THEME_SETS.length;

/** 組の番号から例を引く。範囲の外の番号は最初の組にする。 */
export function themeSetOf(index: number) {
  return THEME_SETS[index] ?? THEME_SETS[0];
}

/** ホームを開くたびに違う組を見せる。サーバーで選び、表示した後に文字を入れ替えない。 */
export function randomThemeSet(): number {
  return Math.floor(Math.random() * THEME_SET_COUNT);
}
