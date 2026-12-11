"use client";

import { type PointerEvent, type ReactNode, useRef, useState } from "react";

export type BoardItemCardProps = {
  x: number;
  y: number;
  width: number;
  /** 札の高さの上限。中身が少なければ縮め、入りきらなければ札の中で送る。 */
  height: number;
  /** 札の見出し。札の名前にも使う。 */
  title: string;
  /** 見出し（引きずって動かす所）の読み上げの名前。 */
  moveLabel: string;
  disabled?: boolean;
  /** 板の拡大率。引きずった量を板の座標に直す。 */
  getZoom: () => number;
  onMove: (x: number, y: number) => void;
  children: ReactNode;
};

// 見出しで方向キーを 1 回押したときに動かす量（板の座標）。
const KEY_STEP = 20;
const KEY_MOVES: Record<string, [number, number]> = {
  ArrowLeft: [-KEY_STEP, 0],
  ArrowRight: [KEY_STEP, 0],
  ArrowUp: [0, -KEY_STEP],
  ArrowDown: [0, KEY_STEP],
};

// これより小さく動いたときは、押しただけとみなす（画面の px）。
const DRAG_THRESHOLD = 4;

type Drag = {
  pointerId: number;
  startX: number;
  startY: number;
  dx: number;
  dy: number;
  moved: boolean;
};

/**
 * 続きのキャンバスに置く、元の成果の読むだけの札（まとめマップ・次に試すこと）。
 * 見出しの帯を引きずって動かし、中身が入りきらなければ札の中で送る。
 */
export function BoardItemCard({
  x,
  y,
  width,
  height,
  title,
  moveLabel,
  disabled = false,
  getZoom,
  onMove,
  children,
}: BoardItemCardProps) {
  const [drag, setDrag] = useState<Drag | null>(null);
  const dragRef = useRef<Drag | null>(null);

  function startDrag(event: PointerEvent<HTMLElement>) {
    if (event.button !== 0 && event.pointerType === "mouse") return;
    // 盤面のパンや付箋の選びに渡さない。
    event.stopPropagation();
    if (disabled) return;
    try {
      event.currentTarget.setPointerCapture?.(event.pointerId);
    } catch {
      // 指やペンを離した後に届いた押下は、とらえずに進める。
    }
    const next = {
      pointerId: event.pointerId,
      startX: event.clientX,
      startY: event.clientY,
      dx: 0,
      dy: 0,
      moved: false,
    };
    dragRef.current = next;
    setDrag(next);
  }

  function continueDrag(event: PointerEvent<HTMLElement>) {
    const current = dragRef.current;
    if (!current || current.pointerId !== event.pointerId) return;
    const screenDx = event.clientX - current.startX;
    const screenDy = event.clientY - current.startY;
    const zoom = getZoom() || 1;
    const next = {
      ...current,
      dx: screenDx / zoom,
      dy: screenDy / zoom,
      moved: current.moved || Math.hypot(screenDx, screenDy) >= DRAG_THRESHOLD,
    };
    dragRef.current = next;
    setDrag(next);
  }

  function endDrag(event: PointerEvent<HTMLElement>) {
    const current = dragRef.current;
    if (!current || current.pointerId !== event.pointerId) return;
    continueDrag(event);
    const done = dragRef.current;
    dragRef.current = null;
    setDrag(null);
    if (done?.moved) onMove(Math.round(x + done.dx), Math.round(y + done.dy));
  }

  const left = x + (drag?.moved ? drag.dx : 0);
  const top = y + (drag?.moved ? drag.dy : 0);
  return (
    <section
      aria-label={title}
      // 札の中でも、ピンチ・Ctrl+ホイールは盤面を拡大する（use-canvas-camera）。
      data-board-zoom-through=""
      className={`absolute flex flex-col overflow-hidden rounded-lg border border-border bg-background text-foreground shadow-tool ${drag?.moved ? "z-10" : ""}`}
      style={{ left, top, width, maxHeight: height }}
      // 札の中を押しても、盤面のパンや付箋の選びに渡さない。
      onPointerDown={(event) => event.stopPropagation()}
      // 盤面のダブルクリック（付箋を作る）に渡さない。
      onDoubleClick={(event) => event.stopPropagation()}
    >
      {/* 手のひらツールのままでも、見出しの帯は盤面のパンに取られない。 */}
      <div data-board-native-control="" className="border-b border-border">
        <button
          type="button"
          aria-label={moveLabel}
          disabled={disabled}
          className="flex min-h-11 w-full cursor-grab touch-none items-center px-4 text-left text-base font-bold focus-visible:outline-2 focus-visible:outline-ring active:cursor-grabbing disabled:cursor-default"
          // キーボードでは方向キーで少しずつ動かす。
          onKeyDown={(event) => {
            const step = KEY_MOVES[event.key];
            if (!step || disabled) return;
            event.preventDefault();
            event.stopPropagation();
            onMove(x + step[0], y + step[1]);
          }}
          onPointerDown={startDrag}
          onPointerMove={continueDrag}
          onPointerUp={endDrag}
          onPointerCancel={endDrag}
        >
          <span aria-hidden="true" className="truncate">
            {title}
          </span>
        </button>
      </div>
      {/* 盤面のホイールは、札の中が縦に動かせる間は札の中を動かす（use-canvas-camera）。 */}
      <div className="min-h-0 flex-1 overflow-y-auto overscroll-contain px-4 py-3">
        {children}
      </div>
    </section>
  );
}
