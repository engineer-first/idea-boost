export type InviteStatusKind =
  "invalid" | "not_found" | "ended" | "expired" | "locked" | "unavailable";

export const inviteCopy = {
  retryLabel: "もう一度読み込む",
  homeLabel: "ホームへ戻る",
  codeLabel: "招待コード",
  codeError: "英数字6桁で入力してください。",
  loadingHeading: "招待を確認しています",
} as const;
