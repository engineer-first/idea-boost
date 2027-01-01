// 決定のステップに付箋が 1 枚も無いときの案内。その時に本当にできることだけを言う。
export type EmptyDecisionActions = {
  /** ルームメニューに「直前のステップに戻る」がある。 */
  canGoBack: boolean;
  /** 付箋が無いまま次のステップへ進める（並べ替えたルーム）。 */
  canAdvance: boolean;
};

export const NO_EMPTY_DECISION_ACTIONS: EmptyDecisionActions = {
  canGoBack: false,
  canAdvance: false,
};

export function emptyDecisionMessageKey({
  canGoBack,
  canAdvance,
}: EmptyDecisionActions) {
  if (canGoBack) return canAdvance ? "noNotesBackOrNext" : "noNotesBack";
  return canAdvance ? "noNotesNext" : "noNotes";
}
