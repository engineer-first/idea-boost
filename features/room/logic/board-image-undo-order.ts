/**
 * 元に戻すで、画面のカードの操作を付箋の操作より先に戻すか。
 * どちらも、次の元に戻すで戻る操作の時刻（戻せるものが無ければ null）で比べ、新しいほうを先に戻す。
 * 期限切れ・取り消したドラッグ・やり直しは、それぞれの履歴が時刻に映すので、ここでは気にしない。
 */
export function boardImageUndoFirst(input: {
  imageAt: number | null;
  noteAt: number | null;
}): boolean {
  if (input.imageAt === null) return false;
  return input.noteAt === null || input.imageAt > input.noteAt;
}
