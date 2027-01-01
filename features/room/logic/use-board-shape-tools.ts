"use client";

import { useState } from "react";
import {
  type BoardShape,
  type BoardShapeUpdate,
  type BoardTextSize,
  toBoardShapeUpdate,
} from "@/contracts/board-shape";
import type { BoardStrokeColor } from "@/contracts/board-stroke";
import type { BoardShapesController } from "./use-board-shapes";
import type { CanvasTool } from "./use-canvas-selection";
import { useShapeTool } from "./use-shape-tool";

// フリーボードの図形・線・矢印・文字（ADR 0060）。置く・選ぶ・直す・消す・取り消しは controller が持つ。
export type ShapeBoard = {
  shapes: readonly BoardShape[];
  controller: BoardShapesController;
};

/** 打っている途中の文字。id が null なら新しい文字。 */
export type BoardTextEditing = {
  id: string | null;
  x: number;
  y: number;
  size: BoardTextSize;
  color: BoardStrokeColor;
  text: string;
};

const NO_SHAPES: readonly BoardShape[] = [];

export type BoardShapeTools = ReturnType<typeof useBoardShapeTools>;

// 図形・文字の道具。持っている色と形、打っている途中の文字、選んだ物の直し方をまとめて持つ。
export function useBoardShapeTools({
  board,
  available,
  interactionTool,
  locked,
}: {
  board: ShapeBoard | undefined;
  // このボードで図形・文字を使えるか。
  available: boolean;
  interactionTool: CanvasTool;
  // 投票中など、置いた物を選べないとき。
  locked: boolean;
}) {
  const tool = useShapeTool();
  const shapes = board?.shapes ?? NO_SHAPES;
  const controller = board?.controller;
  const [editing, setEditing] = useState<BoardTextEditing | null>(null);
  const editingGone =
    editing?.id != null && !shapes.some((shape) => shape.id === editing.id);
  // 直している文字がほかの人に消された・図形が使えなくなったら、欄を閉じる。
  if ((editingGone || (!available && editing)) && editing) setEditing(null);
  const [dragging, setDragging] = useState(false);
  const selected = shapes.filter((shape) =>
    controller?.selectedIds.has(shape.id),
  );

  return {
    available,
    // 置く道具（文字・図形）を持っているか。
    placing:
      available && (interactionTool === "text" || interactionTool === "shape"),
    // 置いた物を選べるか。
    interactive: available && interactionTool === "select" && !locked,
    tool,
    shapes,
    selected,
    editing,
    dragging,
    setDragging,
    startNewText(at: { x: number; y: number }): void {
      controller?.clearSelection();
      setEditing({
        id: null,
        x: at.x,
        y: at.y,
        size: tool.textSize,
        color: tool.textColor,
        text: "",
      });
    },
    editText(shapeId: string): void {
      const shape = shapes.find((item) => item.id === shapeId);
      if (shape?.kind !== "text") return;
      const { id, x, y, size, color, text } = shape;
      setEditing({ id, x, y, size, color, text });
    },
    // 打ち終えた欄を閉じる（その間に別の欄を開いていたら、そちらは残す）。つながっていなければ欄を残す。
    commitText(text: string, edited: BoardTextEditing): boolean {
      if (!controller) return true;
      if (!controller.ready) return false;
      setEditing((current) => (current === edited ? null : current));
      if (edited.id === null) {
        controller.commitNewText(edited, text);
        return true;
      }
      // 変えずに閉じた欄の文で、その間にほかの人が直した文を上書きしない。
      if (text !== edited.text) controller.commitText(edited.id, text);
      controller.select(edited.id, false);
      return true;
    },
    updateSelected(change: (shape: BoardShapeUpdate) => BoardShapeUpdate) {
      controller?.update(
        selected.map((shape) => change(toBoardShapeUpdate(shape))),
      );
    },
  };
}
