export type UndoSide = "note" | "image";

/**
 * 元に戻すで、画面のカードの操作を付箋の操作より先に戻すか。
 * 自分の操作を、どちらの側かだけ新しい順に積んだ並び（order）で決める。
 * 戻せなくなった側（30 分を過ぎた・ほかの人が変えた）は飛ばし、付箋の側に戻すものが無ければ画面を戻す。
 */
export function boardImageUndoFirst(input: {
  order: readonly UndoSide[];
  imageCanUndo: boolean;
  noteCanUndo: boolean;
}): boolean {
  if (!input.imageCanUndo) return false;
  for (let i = input.order.length - 1; i >= 0; i--) {
    if (input.order[i] === "image") return true;
    if (input.noteCanUndo) return false;
  }
  return !input.noteCanUndo;
}

/** 戻した側のいちばん新しい操作を、並びから外す。 */
export function forgetLastUndoSide(
  order: readonly UndoSide[],
  side: UndoSide,
): UndoSide[] {
  const index = order.lastIndexOf(side);
  return index < 0 ? [...order] : order.filter((_, i) => i !== index);
}
