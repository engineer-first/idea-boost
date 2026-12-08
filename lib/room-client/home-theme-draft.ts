// ホームで書きかけたテーマを、同じタブの「自分でカスタム」の画面へ引き継ぐ控え。
// テーマはルームの中身なので URL（履歴・アクセスログ）には載せない。使えないストレージでは引き継がない。
const KEY = "idea-boost:home-theme-draft";

export function saveHomeThemeDraft(name: string): void {
  try {
    if (name.trim()) sessionStorage.setItem(KEY, name);
    else sessionStorage.removeItem(KEY);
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
