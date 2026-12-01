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

/** 過去の成果の一覧と詳細のタブ名。表示言語が en なら英語にする。 */
export function getCompletedRoomsTitle(locale: string): string {
  return locale === "en"
    ? "Past outcomes | Idea Boost"
    : "過去の成果 | Idea Boost";
}
