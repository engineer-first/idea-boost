export type InviteStatusKind =
  | "invalid"
  | "not_found"
  | "ended"
  | "expired"
  | "locked"
  | "unavailable";

export const inviteCopy = {
  retryLabel: "もう一度読み込む",
  homeLabel: "ホームへ戻る",
  codeLabel: "招待コード",
  codeError: "英数字6桁で入力してください。",
  loadingHeading: "招待を確認しています",
} as const;

export const inviteStatusCopy = {
  invalid: {
    heading: "招待コードの形式が正しくありません",
    description:
      "招待コードは英数字6桁です。届いたリンクやコードを確認してください。",
  },
  not_found: {
    heading: "招待されたルームが見つかりません",
    description:
      "コードが間違っているか、ルームの利用が終了した可能性があります。招待元に確認してください。",
  },
  ended: {
    heading: "このルームは終了しています",
    description: "新しい招待を招待元に確認してください。",
  },
  expired: {
    heading: "この招待コードは有効期限が切れています",
    description: "ルームの参加者に、新しいルームの招待を頼んでください。",
  },
  locked: {
    heading: "このルームは入室を締め切っています",
    description:
      "参加するときは、ルームの参加者に締め切りの解除を頼んでください。",
  },
  unavailable: {
    heading: "ルームの情報を取得できませんでした",
    description: "通信状況を確認して、もう一度お試しください。",
  },
} as const satisfies Record<
  InviteStatusKind,
  { heading: string; description: string }
>;
