// ホームのテーマの例。学校・仕事・地域・ふだんの相談など、互いに毛色の違う題だけを置く。
// 隣り合う題も別の場面にする。実在の会社名や人名は使わない。
const THEMES = [
  "aiFeature",
  "festival",
  "trip",
  "meeting",
  "members",
  "shoppingStreet",
  "lostItems",
  "iceBreak",
] as const;
const CHIP_COUNT = 3;

export const THEME_COUNT = THEMES.length;

/**
 * 始まりの番号から例を分ける。欄の薄い字は placeholders を順に見せ、押せる札は chips の 3 つに固定する。
 * 同じ題が欄と札に同時に出ないよう、8 題を重ならずに分ける。
 */
export function themesFrom(start: number) {
  const [first, ...rest] = [...THEMES.slice(start), ...THEMES.slice(0, start)];
  return {
    chips: rest.slice(0, CHIP_COUNT),
    placeholders: [first, ...rest.slice(CHIP_COUNT)],
  };
}

/** ホームを開くたびに違う題から始める。サーバーで選び、描画の直後に文字を入れ替えない。 */
export function randomThemeStart(): number {
  return Math.floor(Math.random() * THEME_COUNT);
}
