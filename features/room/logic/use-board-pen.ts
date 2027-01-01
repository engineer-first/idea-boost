"use client";

import { useRef, useState } from "react";
import type { BoardStroke, BoardStrokeDraft } from "@/contracts/board-stroke";
import { findLatestStrokeBy } from "./board-strokes";
import type { BoardShapesController } from "./use-board-shapes";
import { usePenHistory } from "./use-pen-history";
import { usePenShortcuts } from "./use-pen-shortcuts";
import { usePenTool } from "./use-pen-tool";

export type BoardPen = ReturnType<typeof useBoardPen>;

// フリーボードのペン。今の持ち物・描く・消す・自分の操作の取り消しをまとめて持つ。
// 線の真実は RoomDO にあり、ここは送るだけ。
export function useBoardPen({
  available,
  active,
  disconnected,
  currentUserId,
  strokes,
  shapes,
  requestPen,
  onAddStroke,
  onEraseStrokes,
  onRestoreStrokes,
}: {
  // このボードでペンを使えるか。
  available: boolean;
  // ペンを持っているか。
  active: boolean;
  disconnected: boolean;
  currentUserId: string | undefined;
  strokes: readonly BoardStroke[];
  // 消しゴムは図形・文字も消す。
  shapes: BoardShapesController | undefined;
  requestPen: () => boolean;
  onAddStroke: ((stroke: BoardStrokeDraft) => void) | undefined;
  onEraseStrokes: ((strokeIds: string[]) => void) | undefined;
  onRestoreStrokes: ((strokeIds: string[]) => void) | undefined;
}) {
  const tool = usePenTool({ penActive: active, requestPen });
  // 自分が描いた線・消しゴムの 1 なぞりを、1 回ずつ取り消し・やり直しできるようにする。
  const history = usePenHistory({
    erase: (strokeIds) => onEraseStrokes?.(strokeIds),
    restore: (strokeIds) => onRestoreStrokes?.(strokeIds),
    eraseShapes: (shapeIds) => shapes?.erase(shapeIds),
    restoreShapes: (shapeIds) => shapes?.restore(shapeIds),
  });
  // P・Shift+P・E で持ち替える（字を書いている間は効かない）。ペンを持っている間の
  // Ctrl/⌘+Z・Shift+Z は、ペンの取り消し・やり直しにする。
  usePenShortcuts({
    enabled: available,
    active,
    onPick: tool.pickFromKey,
    history: active && !disconnected ? history : null,
  });
  // 取り消しを送ってまだ消えていない線。続けて押したときに同じ線を二度送らない。
  const undoingStrokeIds = useRef(new Set<string>());
  // 取り消しを押したら、届く前でも次の取り消しの対象を描き直す。
  const [, setUndoCount] = useState(0);
  const latestOwnStroke = currentUserId
    ? findLatestStrokeBy(
        strokes.filter((stroke) => !undoingStrokeIds.current.has(stroke.id)),
        currentUserId,
      )
    : null;

  return {
    tool,
    canUndo: history.canUndo || latestOwnStroke !== null,
    draw(points: number[]): string | null {
      if (!onAddStroke) return null;
      const id = crypto.randomUUID();
      onAddStroke({
        id,
        kind: tool.kind,
        color: tool.color,
        width: tool.width,
        points,
      });
      history.recordDraw(id);
      return id;
    },
    erase(strokeIds: string[], shapeIds: string[]): void {
      if (strokeIds.length > 0) onEraseStrokes?.(strokeIds);
      if (shapeIds.length > 0) shapes?.erase(shapeIds);
      history.recordErase(strokeIds, shapeIds);
    },
    // この画面で描いた・消した操作を新しい順に戻す。入り直した後などで履歴が
    // 無ければ、自分が最後に描いてまだ板にある線を消す。
    undo(): void {
      if (history.canUndo) {
        tool.noteUndo();
        history.undo();
        return;
      }
      if (!latestOwnStroke) return;
      tool.noteUndo();
      undoingStrokeIds.current.add(latestOwnStroke.id);
      setUndoCount((count) => count + 1);
      onEraseStrokes?.([latestOwnStroke.id]);
    },
  };
}
