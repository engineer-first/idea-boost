"use client";

import { isBoxShape } from "@/contracts/board-shape";
import { shapeBounds } from "../logic/board-shape-geometry";
import type { CanvasCamera } from "../logic/canvas-camera";
import type { LiveCamera } from "../logic/live-camera";
import type {
  BoardShapeTools,
  ShapeBoard,
} from "../logic/use-board-shape-tools";
import { BoardShapeActions } from "../molecules/board-shape-actions";
import { BoardShapeLayer } from "../molecules/board-shape-layer";
import { LiveCameraView } from "../molecules/live-camera-view";
import { SelectedActionsRow } from "../molecules/selected-actions-row";
import { ShapeSurface } from "../molecules/shape-surface";
import { ShapeToolOptions } from "../molecules/shape-tool-options";

// スマホ縦の図形・文字の操作は2段になるので、上の帯に隠れないよう、上に出すのに要る余白を
// 1段の付箋の操作（120px）より操作1段ぶん広げる。
const ACTIONS_PHONE_TOP_CLEARANCE = 176;

type ShapesProps = {
  tools: BoardShapeTools;
  controller: ShapeBoard["controller"];
  live: LiveCamera | undefined;
  camera: CanvasCamera;
  disabled: boolean;
};

// 置いた図形・文字。盤面（ワールド座標）の層に置く。
export function BoardShapes({
  tools,
  controller,
  live,
  camera,
  disabled,
}: ShapesProps) {
  return (
    <LiveCameraView live={live} fallback={camera}>
      {(liveCamera) => (
        <BoardShapeLayer
          shapes={tools.shapes}
          selectedIds={controller.selectedIds}
          interactive={tools.interactive}
          disabled={disabled}
          zoom={liveCamera.zoom}
          editing={tools.editing}
          onSelect={controller.select}
          onClearSelection={controller.clearSelection}
          onUpdate={controller.update}
          onDelete={() => controller.remove()}
          onEditText={tools.editText}
          onCommitText={tools.commitText}
          onDraggingChange={tools.setDragging}
        />
      )}
    </LiveCameraView>
  );
}

// 文字・図形の道具を持っている間、盤面の上に重ねて置く所を受ける面。
export function BoardShapePlacement({
  tools,
  controller,
  live,
  camera,
  disabled,
  mode,
  onPlaced,
}: ShapesProps & { mode: "text" | "shape"; onPlaced: () => void }) {
  const { tool } = tools;
  return (
    <LiveCameraView live={live} fallback={camera}>
      {(liveCamera) => (
        <ShapeSurface
          disabled={disabled}
          camera={liveCamera}
          mode={mode}
          shapeKind={tool.kind}
          color={tool.shapeColor}
          fill={tool.fill}
          onPlaceShape={(placement) => {
            const common = {
              id: crypto.randomUUID(),
              color: tool.shapeColor,
              opacity: 100 as const,
            };
            controller.add(
              "x1" in placement
                ? { ...common, ...placement }
                : { ...common, ...placement, fill: tool.fill },
            );
            onPlaced();
          }}
          onPlaceText={(point) => {
            onPlaced();
            tools.startNewText(point);
          }}
        />
      )}
    </LiveCameraView>
  );
}

// 文字・図形の道具を持っている間、盤面の下の中央に出す色・形・大きさ。
export function BoardShapeOptions({
  tools: { tool },
  mode,
  disabled,
}: {
  tools: BoardShapeTools;
  mode: "text" | "shape";
  disabled: boolean;
}) {
  return mode === "text" ? (
    <ShapeToolOptions
      mode="text"
      textSize={tool.textSize}
      color={tool.textColor}
      disabled={disabled}
      onTextSizeChange={tool.pickTextSize}
      onColorChange={tool.pickTextColor}
    />
  ) : (
    <ShapeToolOptions
      mode="shape"
      shapeKind={tool.kind}
      fill={tool.fill}
      color={tool.shapeColor}
      disabled={disabled}
      onShapeKindChange={tool.pickKind}
      onFillChange={tool.pickFill}
      onColorChange={tool.pickShapeColor}
    />
  );
}

// 選んだ図形・文字の操作。動かしている間と、文字を打っている間は出さない。
export function SelectedShapeActions({
  tools,
  controller,
  live,
  camera,
  disabled,
  isPhone,
}: ShapesProps & { isPhone: boolean }) {
  const { selected, updateSelected } = tools;
  if (
    !tools.interactive ||
    tools.dragging ||
    tools.editing !== null ||
    selected.length === 0
  )
    return null;
  const texts = selected.filter((shape) => shape.kind === "text");
  const boxes = selected.filter(isBoxShape);
  return (
    <SelectedActionsRow
      live={live}
      camera={camera}
      boxes={selected.map((shape) => shapeBounds(shape))}
      topClearance={isPhone ? ACTIONS_PHONE_TOP_CLEARANCE : undefined}
      testId="board-shape-actions-anchor"
    >
      {() => (
        <BoardShapeActions
          color={commonOf(selected.map((shape) => shape.color))}
          opacity={commonOf(selected.map((shape) => shape.opacity))}
          textSize={
            texts.length > 0
              ? commonOf(texts.map((shape) => shape.size))
              : undefined
          }
          fill={
            boxes.length > 0
              ? commonOf(boxes.map((shape) => shape.fill))
              : undefined
          }
          disabled={disabled}
          onColorChange={(color) =>
            updateSelected((shape) => ({ ...shape, color }))
          }
          onOpacityChange={(opacity) =>
            updateSelected((shape) => ({ ...shape, opacity }))
          }
          onTextSizeChange={(size) =>
            updateSelected((shape) =>
              shape.kind === "text" ? { ...shape, size } : shape,
            )
          }
          onFillChange={(fill) =>
            updateSelected((shape) =>
              isBoxShape(shape) ? { ...shape, fill } : shape,
            )
          }
          onBringToFront={() => controller.bringToFront()}
          onSendToBack={() => controller.sendToBack()}
          onDelete={() => controller.remove()}
        />
      )}
    </SelectedActionsRow>
  );
}

function commonOf<T>(values: readonly T[]): T | null {
  return values.length > 0 && values.every((value) => value === values[0])
    ? (values[0] ?? null)
    : null;
}
