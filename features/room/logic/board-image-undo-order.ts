/**
 * 元に戻すで、画面のカードの操作を付箋の操作より先に戻すか。
 * ふだんは自分が最後に送った時刻で比べる。付箋の側に戻すものが無くなったら、古い画面の操作も戻せるようにする。
 */
export function boardImageUndoFirst(input: {
  imageCanUndo: boolean;
  /** 画面の側でいちばん新しい戻せる操作の時刻。 */
  imageAt: number;
  /** 自分が最後に送った付箋の操作の時刻。 */
  noteAt: number;
  /** 付箋の側に戻せるもの（動かした・消した付箋）があるか。 */
  noteCanUndo: boolean;
}): boolean {
  if (!input.imageCanUndo) return false;
  return !input.noteCanUndo || input.imageAt > input.noteAt;
}
