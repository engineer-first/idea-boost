"use client";

import {
  type PointerEvent,
  useEffect,
  useEffectEvent,
  useRef,
  useState,
} from "react";
import {
  type BoardShapeFill,
  type BoardShapeUpdate,
  isLineShape,
} from "@/contracts/board-shape";
import type { BoardStrokeColor } from "@/contracts/board-stroke";
import {
  boxFromDrag,
  lineFromDrag,
  type Point,
  SHAPE_DRAG_THRESHOLD_PX,
} from "../logic/board-shape-geometry";
import type { CanvasCamera } from "../logic/canvas-camera";
import type { DrawShapeKind } from "../logic/use-shape-tool";
import { BoardShapeView } from "./board-shape-view";

/** 置く図形の形（板の座標）。id・順は置く側で付ける。 */
export type ShapePlacement =
  | {
      kind: "rect" | "ellipse" | "triangle";
      x: number;
      y: number;
      width: number;
      height: number;
    }
  | { kind: "line" | "arrow"; x1: number; y1: number; x2: number; y2: number };

export type ShapeSurfaceProps = {
  disabled?: boolean;
  camera: CanvasCamera;
  mode: "shape" | "text";
  shapeKind: DrawShapeKind;
  color: BoardStrokeColor;
  fill: BoardShapeFill;
  /** 図形を引き終えた（押しただけなら既定の大きさ）。 */
  onPlaceShape: (placement: ShapePlacement) => void;
  /** 文字を打つ所を押した（板の座標）。 */
  onPlaceText: (point: Point) => void;
};

type Gesture = { pointerId: number; start: Point; screen: Point };

const PREVIEW_ID = "00000000-0000-4000-8000-000000000000";

function placementOf(
  kind: DrawShapeKind,
  start: Point,
  end: Point,
  dragged: boolean,
): ShapePlacement {
  if (kind === "line" || kind === "arrow")
    return { kind, ...lineFromDrag(start, end, dragged) };
  return { kind, ...boxFromDrag(kind, start, end, dragged) };
}

/**
 * 図形・文字の道具を選んでいる間だけ盤面に重ね、置く操作を受ける。付箋の選択や盤面の移動には渡さない。
 * 図形は引いた範囲で、押しただけなら既定の大きさで置く。文字は押した所で打ち始める。
 * 2 本目の指が触れたら、引きかけの図形を捨てて盤面の拡大・移動に任せる。Esc でもやめる。
 */
export function ShapeSurface({
  disabled = false,
  camera,
  mode,
  shapeKind,
  color,
  fill,
  onPlaceShape,
  onPlaceText,
}: ShapeSurfaceProps) {
  const gesture = useRef<Gesture | null>(null);
  const [draft, setDraft] = useState<{
    start: Point;
    end: Point;
    dragged: boolean;
  } | null>(null);
  const pointersDown = useRef(new Set<number>());

  function cancel(): void {
    gesture.current = null;
    setDraft(null);
  }

  const onWindowDown = useEffectEvent((event: globalThis.PointerEvent) => {
    if (event.pointerType === "touch") {
      if (event.isPrimary) pointersDown.current.clear();
      pointersDown.current.add(event.pointerId);
    }
    const active = gesture.current;
    if (active && active.pointerId !== event.pointerId) cancel();
  });
  const onWindowKey = useEffectEvent((event: globalThis.KeyboardEvent) => {
    if (event.key !== "Escape" || !gesture.current) return;
    event.preventDefault();
    event.stopPropagation();
    cancel();
  });
  useEffect(() => {
    const down = (event: globalThis.PointerEvent) => onWindowDown(event);
    const up = (event: globalThis.PointerEvent) =>
      pointersDown.current.delete(event.pointerId);
    const key = (event: globalThis.KeyboardEvent) => onWindowKey(event);
    window.addEventListener("pointerdown", down, true);
    window.addEventListener("pointerup", up, true);
    window.addEventListener("pointercancel", up, true);
    window.addEventListener("keydown", key, true);
    return () => {
      window.removeEventListener("pointerdown", down, true);
      window.removeEventListener("pointerup", up, true);
      window.removeEventListener("pointercancel", up, true);
      window.removeEventListener("keydown", key, true);
    };
  }, []);

  function toWorld(event: PointerEvent<HTMLDivElement>): Point {
    const rect = event.currentTarget.getBoundingClientRect();
    return {
      x: (event.clientX - rect.left - camera.x) / camera.zoom,
      y: (event.clientY - rect.top - camera.y) / camera.zoom,
    };
  }

  const preview: BoardShapeUpdate | null =
    draft && mode === "shape"
      ? (() => {
          const placement = placementOf(
            shapeKind,
            draft.start,
            draft.end,
            draft.dragged,
          );
          const common = { id: PREVIEW_ID, color, opacity: 100 as const, z: 0 };
          return isLineShape(placement)
            ? { ...common, ...placement }
            : { ...common, ...placement, fill };
        })()
      : null;

  return (
    <div
      data-testid="shape-surface"
      data-shape-surface=""
      data-mode={mode}
      className={`absolute inset-0 z-10 touch-none ${disabled ? "cursor-not-allowed" : mode === "text" ? "cursor-text" : "cursor-crosshair"}`}
      onPointerDown={(event) => {
        if (event.button !== 0 || disabled) return;
        event.stopPropagation();
        if (
          event.pointerType === "touch" &&
          [...pointersDown.current].some((id) => id !== event.pointerId)
        ) {
          cancel();
          return;
        }
        try {
          event.currentTarget.setPointerCapture(event.pointerId);
        } catch {
          // 実際のポインターがない環境（テスト）では捕まえなくてよい。
        }
        const start = toWorld(event);
        gesture.current = {
          pointerId: event.pointerId,
          start,
          screen: { x: event.clientX, y: event.clientY },
        };
        if (mode === "shape") setDraft({ start, end: start, dragged: false });
      }}
      onPointerMove={(event) => {
        const active = gesture.current;
        if (!active || active.pointerId !== event.pointerId) return;
        if (mode !== "shape") return;
        const dragged =
          Math.hypot(
            event.clientX - active.screen.x,
            event.clientY - active.screen.y,
          ) >= SHAPE_DRAG_THRESHOLD_PX;
        // 更新関数の中で読むと currentTarget が消えているので、先に板の座標へ直す。
        const end = toWorld(event);
        setDraft((current) => ({
          start: active.start,
          end,
          dragged: (current?.dragged ?? false) || dragged,
        }));
      }}
      onPointerUp={(event) => {
        const active = gesture.current;
        if (!active || active.pointerId !== event.pointerId) return;
        gesture.current = null;
        if (mode === "text") {
          onPlaceText(active.start);
          return;
        }
        const end = toWorld(event);
        const dragged =
          (draft?.dragged ?? false) ||
          Math.hypot(
            event.clientX - active.screen.x,
            event.clientY - active.screen.y,
          ) >= SHAPE_DRAG_THRESHOLD_PX;
        setDraft(null);
        onPlaceShape(placementOf(shapeKind, active.start, end, dragged));
      }}
      onPointerCancel={cancel}
    >
      {preview ? (
        <svg
          aria-hidden="true"
          data-testid="shape-draft"
          className="pointer-events-none absolute inset-0 h-full w-full overflow-visible"
        >
          <g
            transform={`translate(${camera.x} ${camera.y}) scale(${camera.zoom})`}
          >
            <BoardShapeView shape={preview} interactive={false} />
          </g>
        </svg>
      ) : null}
    </div>
  );
}
