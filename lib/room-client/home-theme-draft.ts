// ホームで書きかけたテーマを、同じタブの「自分でカスタム」の画面へ引き継ぐ控え。
// LP の 1 画面目の付箋に書いた困りごとも、ログインを挟んで同じタブのホームのテーマ欄へここから引き継ぐ。
// テーマはルームの中身なので URL（履歴・アクセスログ）には載せない。使えないストレージでは引き継がない。
const KEY = "idea-boost:home-theme-draft";
// どこで書いたテーマか。LP から始めた人がルームを作ったかを数えるためだけに、作るときに 1 回読んで消す。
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
    if (origin) sessionStorage.setItem(ORIGIN_KEY, origin);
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

/** 控えを書いた場所を読んで消す。ルームを作るときに 1 回だけ数えるため。 */
export function takeHomeThemeDraftOrigin(): HomeThemeDraftOrigin | null {
  try {
    const origin = sessionStorage.getItem(ORIGIN_KEY);
    sessionStorage.removeItem(ORIGIN_KEY);
    return origin === "landing" ? origin : null;
  } catch {
    return null;
  }
}
