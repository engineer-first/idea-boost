"use client";

import { type PointerEvent, useRef, useState } from "react";
import {
  type BoardStroke,
  type BoardStrokeColor,
  type BoardStrokeWidth,
  simplifyStrokePoints,
} from "@/contracts/board-stroke";
import { findStrokeAt } from "../logic/board-strokes";
import type { CanvasCamera } from "../logic/canvas-camera";
import { strokePath } from "./board-strokes";

// 消しゴムの当たりの幅（画面の px）。拡大率で割って盤面の座標にする。
const ERASER_REACH_PX = 10;

export type PenSurfaceProps = {
  // つながっていない間は描けない（送れずに線が消えるため）。
  disabled?: boolean;
  camera: CanvasCamera;
  erasing: boolean;
  color: BoardStrokeColor;
  width: BoardStrokeWidth;
  strokes: readonly BoardStroke[];
  // 描き終えた線（盤面の座標）。
  onCommit: (points: number[]) => void;
  onErase: (strokeId: string) => void;
};

// ペンを選んでいる間だけ盤面に重ね、描く・消す操作を受ける。付箋の選択や盤面の移動には渡さない。
// 描いている途中の線は画面の座標で手元に描き、描き終えたら盤面の座標にして送る。
export function PenSurface({
  disabled = false,
  camera,
  erasing,
  color,
  width,
  strokes,
  onCommit,
  onErase,
}: PenSurfaceProps) {
  const [draft, setDraft] = useState<number[] | null>(null);
  const drawing = useRef<{ pointerId: number; points: number[] } | null>(null);
  const erased = useRef(new Set<string>());

  function toWorld(event: PointerEvent<HTMLDivElement>): {
    x: number;
    y: number;
  } {
    const rect = event.currentTarget.getBoundingClientRect();
    return {
      x: (event.clientX - rect.left - camera.x) / camera.zoom,
      y: (event.clientY - rect.top - camera.y) / camera.zoom,
    };
  }

  function erase(event: PointerEvent<HTMLDivElement>): void {
    const hit = findStrokeAt(
      strokes,
      toWorld(event),
      ERASER_REACH_PX / camera.zoom,
    );
    if (!hit || erased.current.has(hit.id)) return;
    erased.current.add(hit.id);
    onErase(hit.id);
  }

  function finish(): void {
    const current = drawing.current;
    drawing.current = null;
    setDraft(null);
    erased.current.clear();
    if (current && current.points.length >= 4)
      onCommit(simplifyStrokePoints(current.points, 1 / camera.zoom));
  }

  return (
    <div
      data-testid="pen-surface"
      className={`absolute inset-0 z-10 touch-none ${disabled ? "cursor-not-allowed" : erasing ? "cursor-cell" : "cursor-crosshair"}`}
      onPointerDown={(event) => {
        if (event.button !== 0 || disabled) return;
        event.stopPropagation();
        // 2 本目の指が触れたら、描きかけの線を捨てて拡大・移動に任せる。
        if (drawing.current && drawing.current.pointerId !== event.pointerId) {
          drawing.current = null;
          setDraft(null);
          return;
        }
        try {
          event.currentTarget.setPointerCapture(event.pointerId);
        } catch {
          // 実際のポインターがない環境（テスト）では捕まえなくてよい。
        }
        if (erasing) {
          drawing.current = { pointerId: event.pointerId, points: [] };
          erase(event);
          return;
        }
        const point = toWorld(event);
        drawing.current = {
          pointerId: event.pointerId,
          points: [point.x, point.y],
        };
        setDraft([point.x, point.y]);
      }}
      onPointerMove={(event) => {
        const current = drawing.current;
        if (!current || current.pointerId !== event.pointerId) return;
        if (erasing) {
          erase(event);
          return;
        }
        const point = toWorld(event);
        current.points.push(point.x, point.y);
        setDraft([...current.points]);
      }}
      onPointerUp={finish}
      onPointerCancel={() => {
        drawing.current = null;
        setDraft(null);
        erased.current.clear();
      }}
    >
      {draft && draft.length >= 4 ? (
        <svg
          aria-hidden="true"
          className="pointer-events-none absolute inset-0 h-full w-full overflow-visible"
        >
          <path
            d={strokePath(draft)}
            transform={`translate(${camera.x} ${camera.y}) scale(${camera.zoom})`}
            fill="none"
            stroke={`var(--ib-color-pen-${color})`}
            strokeWidth={width}
            strokeLinecap="round"
            strokeLinejoin="round"
          />
        </svg>
      ) : null}
    </div>
  );
}
