"use client";

import { type PointerEvent, useEffect, useRef, useState } from "react";
import {
  BOARD_STROKE_MAX_POINTS,
  type BoardStroke,
  type BoardStrokeColor,
  type BoardStrokeKind,
  type BoardStrokeWidth,
  simplifyStrokePoints,
} from "@/contracts/board-stroke";
import { findStrokeAt } from "../logic/board-strokes";
import type { CanvasCamera } from "../logic/canvas-camera";
import { BoardStrokePath } from "./board-strokes";

// 消しゴムの当たりの幅（画面の px）。拡大率で割って盤面の座標にする。
const ERASER_REACH_PX = 10;
// 描き終えた線が板に届くのを待つ長さ。届かなければ手元の線を外す。
const COMMIT_WAIT_MS = 4000;

type CommittedLine = {
  id: string;
  points: number[];
  kind: BoardStrokeKind;
  color: BoardStrokeColor;
  width: BoardStrokeWidth;
  // 送った時刻。届かないまま COMMIT_WAIT_MS 過ぎたら外す。
  sentAt: number;
};

export type PenSurfaceProps = {
  // つながっていない間は描けない（送れずに線が消えるため）。
  disabled?: boolean;
  camera: CanvasCamera;
  erasing: boolean;
  kind: BoardStrokeKind;
  color: BoardStrokeColor;
  width: BoardStrokeWidth;
  strokes: readonly BoardStroke[];
  // 描き終えた線（盤面の座標）。送った線の id を返し、送れなかったら null。
  onCommit: (points: number[]) => string | null;
  onErase: (strokeId: string) => void;
};

// ペンを選んでいる間だけ盤面に重ね、描く・消す操作を受ける。付箋の選択や盤面の移動には渡さない。
// 描いている途中の線は画面の座標で手元に描き、描き終えたら盤面の座標にして送る。
// 送った線は板に届くまで手元に描き続け、離した瞬間に線が消えて出直す（ちらつく）のを防ぐ。
export function PenSurface({
  disabled = false,
  camera,
  erasing,
  kind,
  color,
  width,
  strokes,
  onCommit,
  onErase,
}: PenSurfaceProps) {
  const [draft, setDraft] = useState<number[] | null>(null);
  const drawing = useRef<{ pointerId: number; points: number[] } | null>(null);
  const erased = useRef(new Set<string>());
  const [committed, setCommitted] = useState<readonly CommittedLine[]>([]);
  const arrived = committed.filter((line) =>
    strokes.some((stroke) => stroke.id === line.id),
  );
  if (arrived.length > 0)
    setCommitted((current) =>
      current.filter((line) => !arrived.includes(line)),
    );

  // 届かない線（断られた・消された）は、送ってから待ちすぎずに外す。線ごとに送った時刻で数え、
  // あとから描いた線で数え直さない。
  useEffect(() => {
    if (committed.length === 0) return;
    const oldest = Math.min(...committed.map((line) => line.sentAt));
    const timer = setTimeout(
      () => {
        const now = Date.now();
        setCommitted((current) =>
          current.filter((line) => now - line.sentAt < COMMIT_WAIT_MS),
        );
      },
      Math.max(0, oldest + COMMIT_WAIT_MS - Date.now()),
    );
    return () => clearTimeout(timer);
  }, [committed]);

  function toWorld(
    event: PointerEvent<HTMLDivElement>,
    at: { clientX: number; clientY: number } = event,
  ): {
    x: number;
    y: number;
  } {
    const rect = event.currentTarget.getBoundingClientRect();
    return {
      x: (at.clientX - rect.left - camera.x) / camera.zoom,
      y: (at.clientY - rect.top - camera.y) / camera.zoom,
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
    if (!current || current.points.length < 4) return;
    const points = fitStrokePoints(current.points, 1 / camera.zoom);
    const id = onCommit(points);
    if (id !== null)
      setCommitted((lines) => [
        ...lines,
        { id, points, kind, color, width, sentAt: Date.now() },
      ]);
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
        // 速く動かすと、ブラウザは画面の書き換えまでの途中の位置を 1 回にまとめて届ける。
        // 途中の位置も線に入れ、点の間が開いて丸が角張るのを防ぐ。
        const samples = event.nativeEvent.getCoalescedEvents?.() ?? [];
        for (const sample of samples.length > 0 ? samples : [event]) {
          const point = toWorld(event, sample);
          current.points.push(point.x, point.y);
        }
        setDraft([...current.points]);
      }}
      onPointerUp={finish}
      onPointerCancel={() => {
        drawing.current = null;
        setDraft(null);
        erased.current.clear();
      }}
    >
      {committed.length > 0 || (draft && draft.length >= 4) ? (
        <svg
          aria-hidden="true"
          data-testid="pen-draft"
          className="pointer-events-none absolute inset-0 h-full w-full overflow-visible"
        >
          <g
            transform={`translate(${camera.x} ${camera.y}) scale(${camera.zoom})`}
          >
            {committed.map((line) => (
              <BoardStrokePath key={line.id} stroke={line} />
            ))}
            {draft && draft.length >= 4 ? (
              <BoardStrokePath stroke={{ points: draft, kind, color, width }} />
            ) : null}
          </g>
        </svg>
      ) : null}
    </div>
  );
}

// 画面で 1px より近い点を捨て、それでも板が受ける点の数を超える長い線は、間を広げて収める。
function fitStrokePoints(points: readonly number[], reach: number): number[] {
  let fitted = simplifyStrokePoints(points, reach);
  for (
    let wider = reach * 1.5;
    fitted.length / 2 > BOARD_STROKE_MAX_POINTS;
    wider *= 1.5
  )
    fitted = simplifyStrokePoints(points, wider);
  return fitted;
}
