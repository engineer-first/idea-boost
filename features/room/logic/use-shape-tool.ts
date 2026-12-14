"use client";

import { useState } from "react";
import type {
  BoardBoxShapeKind,
  BoardLineShapeKind,
  BoardShapeFill,
  BoardTextSize,
} from "@/contracts/board-shape";
import type { BoardStrokeColor } from "@/contracts/board-stroke";

export type DrawShapeKind = BoardBoxShapeKind | BoardLineShapeKind;

export type ShapeTool = {
  /** 最後に使った形。道具の列の図形の絵にも映す。 */
  kind: DrawShapeKind;
  shapeColor: BoardStrokeColor;
  fill: BoardShapeFill;
  textSize: BoardTextSize;
  textColor: BoardStrokeColor;
  pickKind: (kind: DrawShapeKind) => void;
  pickShapeColor: (color: BoardStrokeColor) => void;
  pickFill: (fill: BoardShapeFill) => void;
  pickTextSize: (size: BoardTextSize) => void;
  pickTextColor: (color: BoardStrokeColor) => void;
};

// フリーボードの図形・文字の持ち物。色は図形と文字で別々に覚える（どちらも黒から始める）。
export function useShapeTool(): ShapeTool {
  const [kind, setKind] = useState<DrawShapeKind>("rect");
  const [shapeColor, setShapeColor] = useState<BoardStrokeColor>("black");
  const [fill, setFill] = useState<BoardShapeFill>("none");
  const [textSize, setTextSize] = useState<BoardTextSize>("m");
  const [textColor, setTextColor] = useState<BoardStrokeColor>("black");
  return {
    kind,
    shapeColor,
    fill,
    textSize,
    textColor,
    pickKind: setKind,
    pickShapeColor: setShapeColor,
    pickFill: setFill,
    pickTextSize: setTextSize,
    pickTextColor: setTextColor,
  };
}
