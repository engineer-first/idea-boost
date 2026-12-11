"use client";
import { type RefObject, useLayoutEffect, useState } from "react";

export type BoardFit = {
  scale: number;
  offsetX: number;
  offsetY: number;
  width: number;
  height: number;
};
const UNMEASURED: BoardFit = {
  scale: 1,
  offsetX: 0,
  offsetY: 0,
  width: 0,
  height: 0,
};

/**
 * 盤面の座標の範囲を、置き場の大きさに収める倍率と位置。
 * 付箋の文字を読める大きさより大きくはしない（最大 1 倍）。
 */
export function useBoardFit(
  ref: RefObject<HTMLElement | null>,
  bounds: { left: number; top: number; width: number; height: number },
  padding = 16,
  /** 上端に重ねて置く物（場面の名前の札など）の高さ。その下から盤面を描く。 */
  insetTop = 0,
): BoardFit {
  const [fit, setFit] = useState<BoardFit>(UNMEASURED);
  const { left, top, width, height } = bounds;
  useLayoutEffect(() => {
    const element = ref.current;
    if (!element) return;
    const measure = () => {
      const boxWidth = element.clientWidth;
      const boxHeight = element.clientHeight;
      if (!boxWidth || !boxHeight) return;
      const scale = Math.min(
        (boxWidth - padding * 2) / width,
        (boxHeight - padding * 2 - insetTop) / height,
        1,
      );
      setFit({
        scale,
        offsetX: (boxWidth - width * scale) / 2 - left * scale,
        offsetY:
          insetTop + (boxHeight - insetTop - height * scale) / 2 - top * scale,
        width: boxWidth,
        height: boxHeight,
      });
    };
    measure();
    if (typeof ResizeObserver === "undefined") return;
    const observer = new ResizeObserver(measure);
    observer.observe(element);
    return () => observer.disconnect();
  }, [ref, left, top, width, height, padding, insetTop]);
  return fit;
}
