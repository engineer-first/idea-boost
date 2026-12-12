"use client";

import { useCallback, useState } from "react";

// 1 回の操作。描いた線は 1 本、消しゴムは 1 なぞりで消した線と物（図形・文字）のまとまり。
type Entry = {
  kind: "draw" | "erase";
  strokeIds: string[];
  shapeIds?: string[];
};

// 覚えておく操作の数。取り消しを押し続けても、古い操作まで遡りすぎない。
const HISTORY_LIMIT = 50;

export type PenHistory = {
  canUndo: boolean;
  canRedo: boolean;
  recordDraw: (strokeId: string) => void;
  recordErase: (
    strokeIds: readonly string[],
    shapeIds?: readonly string[],
  ) => void;
  undo: () => void;
  redo: () => void;
};

// フリーボードのペンの、自分の操作の取り消し・やり直し。線の真実は RoomDO にあり、ここは
// 「どの線を消す・戻すか」を送るだけ。消した線は RoomDO に控えがあり、id で戻せる。
// 送り先がもう無い線（ほかの人が先に消した・戻した）は RoomDO が何もしないので、ここでは調べない。
export function usePenHistory({
  erase,
  restore,
  eraseShapes,
  restoreShapes,
}: {
  erase: (strokeIds: string[]) => void;
  restore: (strokeIds: string[]) => void;
  eraseShapes?: (shapeIds: string[]) => void;
  restoreShapes?: (shapeIds: string[]) => void;
}): PenHistory {
  const [undoStack, setUndoStack] = useState<readonly Entry[]>([]);
  const [redoStack, setRedoStack] = useState<readonly Entry[]>([]);

  const record = useCallback((entry: Entry) => {
    setUndoStack((current) => [...current.slice(1 - HISTORY_LIMIT), entry]);
    setRedoStack([]);
  }, []);

  return {
    canUndo: undoStack.length > 0,
    canRedo: redoStack.length > 0,
    recordDraw: useCallback(
      (strokeId: string) => record({ kind: "draw", strokeIds: [strokeId] }),
      [record],
    ),
    recordErase: useCallback(
      (strokeIds: readonly string[], shapeIds: readonly string[] = []) => {
        if (strokeIds.length > 0 || shapeIds.length > 0)
          record({
            kind: "erase",
            strokeIds: [...strokeIds],
            ...(shapeIds.length > 0 ? { shapeIds: [...shapeIds] } : {}),
          });
      },
      [record],
    ),
    undo: () => {
      const entry = undoStack.at(-1);
      if (!entry) return;
      setUndoStack(undoStack.slice(0, -1));
      setRedoStack([...redoStack, entry]);
      if (entry.kind === "draw") erase(entry.strokeIds);
      else {
        if (entry.strokeIds.length > 0) restore(entry.strokeIds);
        if (entry.shapeIds) restoreShapes?.(entry.shapeIds);
      }
    },
    redo: () => {
      const entry = redoStack.at(-1);
      if (!entry) return;
      setRedoStack(redoStack.slice(0, -1));
      setUndoStack([...undoStack, entry]);
      if (entry.kind === "draw") restore(entry.strokeIds);
      else {
        if (entry.strokeIds.length > 0) erase(entry.strokeIds);
        if (entry.shapeIds) eraseShapes?.(entry.shapeIds);
      }
    },
  };
}
