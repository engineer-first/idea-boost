"use client";

import type { BoardShape } from "@/contracts/board-shape";
import type { BoardStroke } from "@/contracts/board-stroke";
import type { CanvasCamera } from "../logic/canvas-camera";
import type { LiveCamera } from "../logic/live-camera";
import type { BoardPen } from "../logic/use-board-pen";
import { LiveCameraView } from "../molecules/live-camera-view";
import { PenSurface } from "../molecules/pen-surface";
import { PenToolOptions } from "../molecules/pen-tool-options";

// ペンを持っている間、盤面の上に重ねて線を描く・消す面。
export function BoardPenSurface({
  pen,
  live,
  camera,
  disabled,
  strokes,
  shapes,
}: {
  pen: BoardPen;
  live: LiveCamera | undefined;
  camera: CanvasCamera;
  disabled: boolean;
  strokes: readonly BoardStroke[];
  shapes: readonly BoardShape[];
}) {
  return (
    <LiveCameraView live={live} fallback={camera}>
      {(liveCamera) => (
        <PenSurface
          disabled={disabled}
          camera={liveCamera}
          erasing={pen.tool.erasing}
          kind={pen.tool.kind}
          color={pen.tool.color}
          width={pen.tool.width}
          strokes={strokes}
          shapes={shapes}
          onCommit={pen.draw}
          onErase={pen.erase}
        />
      )}
    </LiveCameraView>
  );
}

// ペンを持っている間、盤面の下の中央に出す色・太さ・消しゴム・取り消し。
export function BoardPenOptions({
  pen,
  disabled,
}: {
  pen: BoardPen;
  disabled: boolean;
}) {
  const { tool } = pen;
  return (
    <PenToolOptions
      kind={tool.kind}
      color={tool.color}
      width={tool.width}
      erasing={tool.erasing}
      canUndo={pen.canUndo}
      disabled={disabled}
      onKindChange={(kind) => tool.pickKind(kind, "click")}
      onColorChange={tool.pickColor}
      onWidthChange={tool.pickWidth}
      onErasingChange={(erasing) => tool.setErasing(erasing, "click")}
      onUndo={pen.undo}
    />
  );
}
