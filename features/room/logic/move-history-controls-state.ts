export type MoveHistoryAction = {
  label: string;
  reason: string | null;
  disabled: boolean;
};

/** 「元に戻す」「やり直す」の 1 組のボタンに、いま何を出して何をするか。 */
export type MoveHistoryControlsState = {
  undo: MoveHistoryAction;
  redo: MoveHistoryAction;
  pending: boolean;
  onUndo: () => void;
  onRedo: () => void;
  /** 次の元に戻すが移動でないとき（フリーボードで消した付箋を戻すとき）の名前と、英語の説明。 */
  undoName?: string;
  undoDescription?: string;
  /** 次のやり直しが移動でないとき（マインドマップの操作をやり直すとき）の名前と、英語の説明。 */
  redoName?: string;
  redoDescription?: string;
};
