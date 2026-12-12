// 盤面の元に戻す・やり直すで、図形・文字の履歴（ADR 0060）とほかの履歴（付箋の移動・画面など）の
// どちらを先にやり直すかを決める。戻した順を控え、その逆にやり直す。
export type HistorySource = "shape" | "other";

export type PickRedoInput = {
  /** 戻した順（古い順）。やり直すたびに最後を除く。 */
  sources: readonly HistorySource[];
  /** 次にやり直す図形の操作を戻した時刻。やり直せなければ null。 */
  shapeRedoAt: number | null;
  /** ほかの履歴で、次に戻る操作の時刻（いちばん新しいほかの操作）。 */
  latestOtherUndoAt: number;
  otherCanRedo: boolean;
};

/** 次のやり直しをどちらの履歴で行うか。どちらもやり直せなければ null。 */
export function pickRedo({
  sources,
  shapeRedoAt,
  latestOtherUndoAt,
  otherCanRedo,
}: PickRedoInput): HistorySource | null {
  // 図形を戻した後にほかの操作を新しくしたら、その図形の操作はもうやり直さない。
  const shapeCanRedo = shapeRedoAt !== null && shapeRedoAt > latestOtherUndoAt;
  for (let index = sources.length - 1; index >= 0; index--) {
    const source = sources[index];
    if (source === "shape" && shapeCanRedo) return "shape";
    if (source === "other" && otherCanRedo) return "other";
  }
  if (shapeCanRedo) return "shape";
  return otherCanRedo ? "other" : null;
}
