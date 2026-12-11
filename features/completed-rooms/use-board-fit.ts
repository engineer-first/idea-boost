"use client";
import { type RefObject, useLayoutEffect, useState } from "react";

type Bounds = { left: number; top: number; width: number; height: number };

export type BoardFit = {
  scale: number;
  offsetX: number;
  offsetY: number;
  /** 盤面の大きさ。読める大きさで収まらないときは、1 画面より縦に伸ばす。 */
  width: number;
  height: number;
  /** 1 画面より縦に伸ばしたか。 */
  grown: boolean;
  /** 渡した置き方のうち、描くもの。 */
  choice: number;
};
const UNMEASURED: BoardFit = {
  scale: 1,
  offsetX: 0,
  offsetY: 0,
  width: 0,
  height: 0,
  grown: false,
  choice: 0,
};

/**
 * 盤面の座標の範囲を、置き場の大きさに収める倍率と位置。
 * 付箋の文字を読める大きさより大きくはしない（最大 1 倍）。
 * readable を渡すと、1 画面（screen の高さ）に収めるとそれより小さくなるとき、
 * 盤面の幅いっぱいまで大きくして、そのぶん盤面を縦に伸ばす。盤面の中では動かさない。
 * 置き方を複数渡すと、1 画面に読める大きさで収まる最初のもの、
 * どれも収まらなければ伸ばしたときに一番大きく描けるものを選ぶ。
 */
export function useBoardFit(
  ref: RefObject<HTMLElement | null>,
  /** 1 画面の高さを持つ要素。盤面を伸ばしても高さが変わらない物を渡す。 */
  screenRef: RefObject<HTMLElement | null>,
  candidates: readonly Bounds[],
  {
    padding = 16,
    insetTop = 0,
    readable = 0,
  }: {
    padding?: number;
    /** 上端に重ねて置く物（場面の名前の札など）の高さ。その下から盤面を描く。 */
    insetTop?: number;
    /** 押さずに付箋の文字が読める倍率。0 なら盤面を伸ばさず、1 画面に収める。 */
    readable?: number;
  } = {},
): BoardFit {
  const [fit, setFit] = useState<BoardFit>(UNMEASURED);
  // 置き方の範囲が変わったときだけ測り直す。
  const key = candidates
    .map((b) => `${b.left},${b.top},${b.width},${b.height}`)
    .join(";");
  // biome-ignore lint/correctness/useExhaustiveDependencies: 範囲の中身（key）で測り直す
  useLayoutEffect(() => {
    const element = ref.current;
    const screen = screenRef.current;
    if (!element || !screen || !candidates.length) return;
    const measure = () => {
      const width = element.clientWidth;
      const screenHeight = screen.clientHeight;
      if (!width || !screenHeight) return;
      const next = fitBoard(candidates, width, screenHeight, {
        padding,
        insetTop,
        readable,
      });
      setFit((previous) => (sameFit(previous, next) ? previous : next));
    };
    measure();
    if (typeof ResizeObserver === "undefined") return;
    const observer = new ResizeObserver(measure);
    observer.observe(element);
    observer.observe(screen);
    return () => observer.disconnect();
  }, [ref, screenRef, key, padding, insetTop, readable]);
  return fit;
}

function fitBoard(
  candidates: readonly Bounds[],
  width: number,
  screenHeight: number,
  {
    padding,
    insetTop,
    readable,
  }: { padding: number; insetTop: number; readable: number },
): BoardFit {
  const fitWidth = (b: Bounds) => Math.min((width - padding * 2) / b.width, 1);
  const fitAll = (b: Bounds) =>
    Math.min(fitWidth(b), (screenHeight - padding * 2 - insetTop) / b.height);
  let choice = candidates.findIndex((b) => fitAll(b) >= readable);
  let scale: number;
  let height = screenHeight;
  if (choice >= 0) scale = fitAll(candidates[choice]);
  else {
    // 読める大きさまで（盤面の幅が足りなければ幅いっぱいまで）大きくし、縦に伸ばす。
    const grownScale = (b: Bounds) =>
      Math.min(fitWidth(b), Math.max(fitAll(b), readable));
    choice = 0;
    candidates.forEach((b, index) => {
      if (grownScale(b) > grownScale(candidates[choice]) + 0.005)
        choice = index;
    });
    const bounds = candidates[choice];
    scale = grownScale(bounds);
    height = Math.max(
      screenHeight,
      Math.ceil(bounds.height * scale + padding * 2 + insetTop),
    );
  }
  const bounds = candidates[choice];
  return {
    scale,
    offsetX: (width - bounds.width * scale) / 2 - bounds.left * scale,
    offsetY:
      insetTop +
      (height - insetTop - bounds.height * scale) / 2 -
      bounds.top * scale,
    width,
    height,
    grown: height > screenHeight,
    choice,
  };
}

function sameFit(a: BoardFit, b: BoardFit): boolean {
  return (
    a.scale === b.scale &&
    a.offsetX === b.offsetX &&
    a.offsetY === b.offsetY &&
    a.width === b.width &&
    a.height === b.height &&
    a.choice === b.choice
  );
}
