"use client";

import { type CSSProperties, useEffect, useReducer, useRef } from "react";

// マインドマップで並びが変わったときの動き。付箋（CSS の transition）と枝の線（この hook）で
// 同じ時間と緩急を使い、線が付箋から離れないようにする。
export const MIND_MAP_MOVE_MS = 500;
export const MIND_MAP_FADE_MS = 400;

type Box = { id: string; x: number; y: number; width: number; height: number };

// cubic-bezier(0.4, 0, 0.2, 1)。動き出しは速く、着く前にゆっくりになる。
const P1 = { x: 0.4, y: 0 };
const P2 = { x: 0.2, y: 1 };
export const MIND_MAP_EASING = `cubic-bezier(${P1.x}, ${P1.y}, ${P2.x}, ${P2.y})`;

// 付箋・たたむボタン・線の CSS が読む時間と緩急。値はここで決め、CSS には書かない（線の hook とずらさない）。
export const MIND_MAP_MOTION_STYLE = {
  "--mind-map-move": `${MIND_MAP_MOVE_MS}ms`,
  "--mind-map-fade": `${MIND_MAP_FADE_MS}ms`,
  "--mind-map-ease": MIND_MAP_EASING,
} as CSSProperties;

const bezier = (t: number, a: number, b: number) =>
  3 * (1 - t) * (1 - t) * t * a + 3 * (1 - t) * t * t * b + t * t * t;
const bezierSlope = (t: number, a: number, b: number) =>
  3 * (1 - t) * (1 - t) * a + 6 * (1 - t) * t * (b - a) + 3 * t * t * (1 - b);

export function easeStandard(progress: number): number {
  if (progress <= 0) return 0;
  if (progress >= 1) return 1;
  // 時間（x）から曲線の位置 t を求め、その高さ（y）を返す。
  let t = progress;
  for (let i = 0; i < 8; i++) {
    const error = bezier(t, P1.x, P2.x) - progress;
    if (Math.abs(error) < 1e-6) break;
    const slope = bezierSlope(t, P1.x, P2.x);
    if (Math.abs(slope) < 1e-6) break;
    t = Math.min(1, Math.max(0, t - error / slope));
  }
  return bezier(t, P1.y, P2.y);
}

export function tweenBox<T extends Box>(from: Box, to: T, eased: number): T {
  const mix = (a: number, b: number) => a + (b - a) * eased;
  return {
    ...to,
    x: mix(from.x, to.x),
    y: mix(from.y, to.y),
    width: mix(from.width, to.width),
    height: mix(from.height, to.height),
  };
}

function prefersReducedMotion(): boolean {
  return (
    typeof window !== "undefined" &&
    window.matchMedia?.("(prefers-reduced-motion: reduce)").matches === true
  );
}

/**
 * 位置と大きさが変わったら、前に描いた所から新しい所へ時間をかけて寄せた値を返す。
 * 初めて出る箱はその場に出す。動きを減らす設定では寄せない。
 */
export function useTweenedBoxes<T extends Box>(
  boxes: readonly T[],
  animate: boolean,
): readonly T[] {
  const [, redraw] = useReducer((count: number) => count + 1, 0);
  const shownRef = useRef<ReadonlyMap<string, Box>>(new Map());
  const motionRef = useRef<{
    key: string;
    from: ReadonlyMap<string, Box>;
    start: number | null;
  } | null>(null);
  // 動かすのは位置だけ。大きさ（吹き出しの幅や高さ）は付箋と同じくすぐ変える。
  const key = boxes.map((box) => `${box.id}:${box.x}:${box.y}`).join("|");
  const moving = animate && !prefersReducedMotion();
  if (!moving) motionRef.current = null;
  else if (motionRef.current?.key !== key)
    motionRef.current = { key, from: shownRef.current, start: null };
  const motion = motionRef.current;
  const progress =
    motion === null
      ? 1
      : motion.start === null
        ? 0
        : Math.min(1, (performance.now() - motion.start) / MIND_MAP_MOVE_MS);
  const eased = easeStandard(progress);
  const shown =
    motion === null || progress >= 1
      ? boxes
      : boxes.map((box) => {
          const from = motion.from.get(box.id);
          return from
            ? tweenBox(
                { ...from, width: box.width, height: box.height },
                box,
                eased,
              )
            : box;
        });
  shownRef.current = new Map(shown.map((box) => [box.id, box]));

  useEffect(() => {
    if (!moving || motion === null || motion.start !== null) return;
    // 付箋の CSS の動きは、変わった位置を描く次の描画から始まる。線もその描画から数える。
    let frame = requestAnimationFrame(function step() {
      if (motion.start === null) motion.start = performance.now();
      redraw();
      if (
        motion.start !== null &&
        performance.now() - motion.start < MIND_MAP_MOVE_MS
      )
        frame = requestAnimationFrame(step);
    });
    return () => {
      cancelAnimationFrame(frame);
      // 開発時に effect が 2 回走っても、2 回目で動きを始め直せるようにする。
      motion.start = null;
    };
  }, [motion, moving]);

  return shown;
}
