// ホームで書きかけたテーマを、同じタブの「自分でカスタム」の画面へ引き継ぐ控え。
// LP の 1 画面目の付箋に書いた困りごとも、ログインを挟んで同じタブのホームのテーマ欄へここから引き継ぐ。
// テーマはルームの中身なので URL（履歴・アクセスログ）には載せない。使えないストレージでは引き継がない。
const KEY = "idea-boost:home-theme-draft";
// LP の付箋に書いたテーマの写し。LP から始めた人がそのテーマのままルームを作ったかを数えるためだけに、
// 作るときに 1 回読んで消す。ホームで書き換えたテーマで作ったときは数えない。
const ORIGIN_KEY = "idea-boost:home-theme-draft-origin";

export type HomeThemeDraftOrigin = "landing";

/**
 * テーマの控えを残す。`origin` を渡すと書いた場所も残し、`null` で消す。省くと書いた場所はそのまま。
 */
export function saveHomeThemeDraft(
  name: string,
  origin?: HomeThemeDraftOrigin | null,
): void {
  try {
    if (name.trim()) sessionStorage.setItem(KEY, name);
    else sessionStorage.removeItem(KEY);
    if (origin) sessionStorage.setItem(ORIGIN_KEY, name.trim());
    else if (origin === null) sessionStorage.removeItem(ORIGIN_KEY);
  } catch {
    // 引き継げなくても、組み立ての画面で書き直せる。
  }
}

export function readHomeThemeDraft(): string {
  try {
    return sessionStorage.getItem(KEY) ?? "";
  } catch {
    return "";
  }
}

/**
 * 作るテーマが LP の付箋に書いたテーマのままなら "landing" を返す。読んだら消し、ルームを作るときに 1 回だけ数える。
 */
export function takeHomeThemeDraftOrigin(
  name: string,
): HomeThemeDraftOrigin | null {
  try {
    const written = sessionStorage.getItem(ORIGIN_KEY);
    sessionStorage.removeItem(ORIGIN_KEY);
    return written && written === name.trim() ? "landing" : null;
  } catch {
    return null;
  }
}
