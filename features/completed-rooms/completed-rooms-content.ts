/** 日本時間の日付と時刻。表示言語が en なら en-US の書き方、それ以外は日本語にする。 */
export function formatCompletedDate(value: number, locale: string): string {
  const intlLocale = locale === "en" ? "en-US" : "ja-JP";
  const date = new Intl.DateTimeFormat(intlLocale, {
    dateStyle: "long",
    timeZone: "Asia/Tokyo",
  }).format(value);
  const time = new Intl.DateTimeFormat(intlLocale, {
    hour: "2-digit",
    minute: "2-digit",
    timeZone: "Asia/Tokyo",
  }).format(value);
  return `${date} ${time}`;
}

/** 管理者が消した日（日本時間の日付だけ）。ja：2026年12月1日、en：December 1, 2026。 */
export function formatDeletedDate(value: number, locale: string): string {
  return new Intl.DateTimeFormat(locale === "en" ? "en-US" : "ja-JP", {
    dateStyle: "long",
    timeZone: "Asia/Tokyo",
  }).format(value);
}

export const COMPLETED_ROOMS_IDENTITY_ERROR =
  "本人情報を確認できないため、成果を表示できません。成果を残したときと同じブラウザで開いてください。";
export const COMPLETED_ROOMS_UNAVAILABLE_ERROR =
  "保存期限が過ぎたか、この成果を閲覧できる本人ではありません。";

export const COMPLETED_ROOMS_UNAVAILABLE_TITLE = "成果を表示できません";
export const COMPLETED_ROOMS_IDENTITY_CHOICE_MESSAGE =
  "Googleで使っていた場合はGoogleを選ぶと、この成果に戻れます。ゲストで新しく始めても、以前の成果は表示されません。";
export const COMPLETED_ROOMS_CHOICE_LABEL = "始め方を選ぶ";
