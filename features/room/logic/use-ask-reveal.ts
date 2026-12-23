"use client";

import { type RefObject, useLayoutEffect, useRef } from "react";
import type { CanvasBounds, CanvasCamera } from "./canvas-camera";

/** 盤面の物の枠（板の座標）。pick があれば、描いた高さで測り直す。 */
type Box = CanvasBounds & { pick?: string };

const MARGIN = 12;

function union(boxes: readonly CanvasBounds[]): CanvasBounds {
  const x = Math.min(...boxes.map((box) => box.x));
  const y = Math.min(...boxes.map((box) => box.y));
  return {
    x,
    y,
    width: Math.max(...boxes.map((box) => box.x + box.width)) - x,
    height: Math.max(...boxes.map((box) => box.y + box.height)) - y,
  };
}

function overlaps(a: CanvasBounds, b: CanvasBounds): boolean {
  return (
    a.x < b.x + b.width &&
    b.x < a.x + a.width &&
    a.y < b.y + b.height &&
    b.y < a.y + a.height
  );
}

/**
 * 「AI に頼む」欄は下の決まった場所に出すので、欄ではなく盤面のほうを寄せる。
 * 選んだ物か次の道の札に欄が重なるときと、頼んで置いたカードが見えていないときだけ動かす。
 */
export function useAskReveal({
  ask,
  paused,
  boardRef,
  getCamera,
  onRevealBounds,
}: {
  ask: { boxes: readonly Box[]; placed: readonly Box[] } | null;
  /** 範囲選択の途中は、選びが変わっても盤面を動かさない。 */
  paused: boolean;
  boardRef: RefObject<HTMLElement | null>;
  getCamera: () => CanvasCamera;
  onRevealBounds?: (
    bounds: CanvasBounds,
    margin?: number,
    surroundings?: CanvasBounds,
  ) => void;
}): void {
  const latest = useRef({ ask, getCamera, onRevealBounds });
  latest.current = { ask, getCamera, onRevealBounds };
  const newest = ask?.placed.at(-1)?.pick ?? null;
  const revealed = useRef<string | null>(null);
  // ほかの人がカードを足した・動かしただけでは変わらない。自分が選び直した・置いたときだけ見直す。
  const key =
    ask && !paused
      ? [
          ...ask.boxes.map((box) => box.pick ?? `${box.x},${box.y}`),
          newest,
        ].join("|")
      : null;

  useLayoutEffect(() => {
    const board = boardRef.current;
    if (key === null || !board) return;
    // 欄が出て大きさが決まってから、重なりを見る。
    const frame = requestAnimationFrame(() => {
      const {
        ask: current,
        getCamera,
        onRevealBounds: reveal,
      } = latest.current;
      if (!current || !reveal) return;
      const measured = (box: Box): Box => {
        const element = box.pick
          ? board.querySelector<HTMLElement>(
              `[data-board-pick="${CSS.escape(box.pick)}"]`,
            )
          : null;
        return element && element.offsetHeight > 0
          ? { ...box, height: element.offsetHeight }
          : box;
      };
      const card = current.placed.at(-1);
      if (card && newest !== revealed.current) {
        revealed.current = newest;
        reveal(measured(card), MARGIN);
        return;
      }
      const panel = board
        .closest('[data-testid="room-board-view-root"]')
        ?.querySelector('[data-testid="board-ask-bubble"]')
        ?.getBoundingClientRect();
      const picked = current.boxes
        .filter((box) => box.height > 0)
        .map(measured);
      if (!panel || picked.length === 0) return;
      const area = board.getBoundingClientRect();
      const camera = getCamera();
      const toWorld = (rect: DOMRect): CanvasBounds => ({
        x: (rect.left - area.left - camera.x) / camera.zoom,
        y: (rect.top - area.top - camera.y) / camera.zoom,
        width: rect.width / camera.zoom,
        height: rect.height / camera.zoom,
      });
      // 次の道の札は、いま丸ごと見えている物だけを守る。
      const paths = [...board.querySelectorAll("[data-next-path]")]
        .map((element) => element.getBoundingClientRect())
        .filter(
          (rect) =>
            rect.width > 0 &&
            rect.left >= area.left &&
            rect.right <= area.right &&
            rect.top >= area.top &&
            rect.bottom <= area.bottom,
        )
        .map(toWorld);
      const cover = toWorld(panel);
      if (![...picked, ...paths].some((box) => overlaps(box, cover))) return;
      reveal(
        union(picked),
        MARGIN,
        paths.length > 0 ? union(paths) : undefined,
      );
    });
    return () => cancelAnimationFrame(frame);
  }, [key, newest, boardRef]);
}
