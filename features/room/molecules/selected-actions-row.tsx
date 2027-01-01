"use client";

import {
  type ReactNode,
  type RefObject,
  useLayoutEffect,
  useState,
} from "react";
import type { CanvasCamera } from "../logic/canvas-camera";
import {
  SELECTION_ACTIONS_OFFSET,
  type SelectionActionsAvoid,
  selectionActionsAnchor,
} from "../logic/free-board-arrange";
import { type LiveCamera, useLiveCamera } from "../logic/live-camera";

type BoardBox = Parameters<typeof selectionActionsAnchor>[0][number];

export type SelectedActionsRowProps = {
  live: LiveCamera | undefined;
  camera: CanvasCamera;
  // 選んだ物の、盤面上の位置と大きさ。
  boxes: readonly BoardBox[];
  // 上に出すのに要る、画面の上端からの余白。
  topClearance?: number;
  // 選んでいない付箋を隠すなら下に出す。下の書く欄・道具の上までを、置ける高さにする。
  avoid?: {
    others: SelectionActionsAvoid["others"];
    bottomHudRef: RefObject<HTMLElement | null>;
  };
  testId?: string;
  children: (placement: "above" | "below") => ReactNode;
};

// 盤面で選んだ物（付箋・図形・画面）の操作の置き場所。いちばん上の左端のすぐ上に出し、
// 上に入りきらなければ下に出す。盤面を拡大しても大きさは変えない。
export function SelectedActionsRow({
  live,
  camera: fallbackCamera,
  boxes,
  topClearance,
  avoid,
  testId,
  children,
}: SelectedActionsRowProps) {
  const camera = useLiveCamera(live, fallbackCamera);
  const [wrapper, setWrapper] = useState<HTMLDivElement | null>(null);
  const size = useRowSize(wrapper, avoid?.bottomHudRef);
  const anchor = selectionActionsAnchor(
    boxes,
    camera,
    avoid && size && size.width > 0 && size.height > 0
      ? {
          others: avoid.others,
          size,
          availableWidth: size.availableWidth,
          availableHeight: size.availableHeight,
        }
      : undefined,
    topClearance,
  );
  return (
    // 左右の端から 8px 内側に置き、狭い画面では左の空きが縮んで操作の列が画面からはみ出さない。
    <div
      ref={setWrapper}
      className="pointer-events-none absolute inset-x-2 z-30 flex"
      data-placement={anchor.placement}
      data-testid={testId}
      style={{
        top: anchor.top,
        transform:
          anchor.placement === "above"
            ? `translateY(calc(-100% - ${SELECTION_ACTIONS_OFFSET}px))`
            : `translateY(${SELECTION_ACTIONS_OFFSET}px)`,
      }}
    >
      <span
        aria-hidden="true"
        style={{ flex: `0 1 ${Math.max(0, anchor.left - 8)}px` }}
      />
      {children(anchor.placement)}
    </div>
  );
}

// 操作の列の画面上の大きさと、置ける広さ。避ける物が無い（bottomHudRef が無い）ときは測らない。
function useRowSize(
  wrapper: HTMLDivElement | null,
  bottomHudRef: RefObject<HTMLElement | null> | undefined,
) {
  const [size, setSize] = useState<{
    width: number;
    height: number;
    availableWidth: number;
    availableHeight: number | undefined;
  } | null>(null);
  useLayoutEffect(() => {
    const stack = wrapper?.lastElementChild;
    if (!wrapper || !stack || !bottomHudRef) {
      setSize(null);
      return;
    }
    const board =
      wrapper.offsetParent instanceof HTMLElement ? wrapper.offsetParent : null;
    const bottomHud = bottomHudRef.current;
    const update = () => {
      const { width, height } = stack.getBoundingClientRect();
      const availableWidth = wrapper.getBoundingClientRect().width;
      let availableHeight = board?.clientHeight || undefined;
      if (board && bottomHud && availableHeight !== undefined) {
        const hudBox = bottomHud.getBoundingClientRect();
        if (hudBox.height > 0)
          availableHeight = Math.min(
            availableHeight,
            hudBox.top - board.getBoundingClientRect().top,
          );
      }
      setSize((previous) =>
        previous?.width === width &&
        previous.height === height &&
        previous.availableWidth === availableWidth &&
        previous.availableHeight === availableHeight
          ? previous
          : { width, height, availableWidth, availableHeight },
      );
    };
    update();
    if (typeof ResizeObserver === "undefined") return;
    const observer = new ResizeObserver(update);
    observer.observe(stack);
    observer.observe(wrapper);
    if (board) observer.observe(board);
    if (bottomHud) observer.observe(bottomHud);
    return () => observer.disconnect();
  }, [wrapper, bottomHudRef]);
  return size;
}
