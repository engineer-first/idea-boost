"use client";

import { useState } from "react";
import type {
  BoardStrokeColor,
  BoardStrokeKind,
  BoardStrokeWidth,
} from "@/contracts/board-stroke";
import { captureAnalyticsEvent } from "@/lib/analytics/capture-event";
import type { PenPick } from "./use-pen-shortcuts";

type Via = "click" | "key";

export type PenTool = {
  kind: BoardStrokeKind;
  color: BoardStrokeColor;
  width: BoardStrokeWidth;
  erasing: boolean;
  pickKind: (kind: BoardStrokeKind, via: Via) => void;
  pickColor: (color: BoardStrokeColor) => void;
  pickWidth: (width: BoardStrokeWidth) => void;
  setErasing: (erasing: boolean, via: Via) => void;
  // P・Shift+P・E のキー。ペンを持っていなければ持ち替えを頼み、断られたら何も変えない。
  pickFromKey: (pick: PenPick) => void;
  noteUndo: () => void;
};

// 変えた操作の種類だけを数える。どの色・どんな線かは送らない。
function count(properties: Record<string, string>): void {
  void captureAnalyticsEvent("free_board_pen", properties);
}

// フリーボードのペンの持ち物。色はペンと蛍光ペンで別々に覚える（蛍光ペンは黄から始める）。
export function usePenTool({
  penActive,
  requestPen,
}: {
  penActive: boolean;
  // ペンに持ち替える。操作の途中などで持ち替えられなければ false。
  requestPen: () => boolean;
}): PenTool {
  const [kind, setKind] = useState<BoardStrokeKind>("pen");
  const [colors, setColors] = useState<
    Record<BoardStrokeKind, BoardStrokeColor>
  >({ pen: "black", highlighter: "yellow" });
  const [width, setWidth] = useState<BoardStrokeWidth>(4);
  const [erasing, setErasingState] = useState(false);
  const color = colors[kind];

  function pickKind(next: BoardStrokeKind, via: Via): void {
    if (next !== kind || erasing || !penActive)
      count({ action: "kind", kind: next, via });
    setKind(next);
    setErasingState(false);
  }

  function setErasing(next: boolean, via: Via): void {
    if (next && !erasing) count({ action: "eraser", via });
    setErasingState(next);
  }

  return {
    kind,
    color,
    width,
    erasing,
    pickKind,
    pickColor: (next) => {
      if (next !== color) count({ action: "color", via: "click" });
      setColors((current) => ({ ...current, [kind]: next }));
      setErasingState(false);
    },
    pickWidth: (next) => {
      if (next !== width) count({ action: "width", via: "click" });
      setWidth(next);
      setErasingState(false);
    },
    setErasing,
    pickFromKey: (pick) => {
      if (pick === "eraser") {
        if (penActive) setErasing(true, "key");
        return;
      }
      if (!penActive && !requestPen()) return;
      pickKind(pick, "key");
    },
    noteUndo: () => count({ action: "undo", via: "click" }),
  };
}
