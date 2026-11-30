export const PHASE_LABELS = ["課題", "問い", "アイデア"] as const;
// 保存の状態は利用者が動く必要がある失敗だけを出す。保存済み・反映待ちは出さない。
export const SAVE_FAILED_LABEL = "保存失敗";
export function formatOutcomeTime(value: number): string {
  return new Intl.DateTimeFormat("ja-JP", {
    dateStyle: "medium",
    timeStyle: "short",
    timeZone: "Asia/Tokyo",
  }).format(value);
}

const DAY_MS = 24 * 60 * 60 * 1000;
// 消えるまでの残りを日単位で切り上げて伝える。1日を切ったら「今日」とする。
export function formatRemaining(expiresAt: number, now: number): string {
  const days = Math.ceil((expiresAt - now) / DAY_MS);
  return days <= 1 ? "今日で消えます" : `あと${days}日`;
}
