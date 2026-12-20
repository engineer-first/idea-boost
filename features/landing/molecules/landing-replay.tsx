"use client";

import { type ComponentProps, useEffect, useRef } from "react";

const MOTION_QUERY = "(prefers-reduced-motion: no-preference)";
/** 最初へ戻る直前に、中身を薄くしておく時間。見た目は data-fading を見る CSS が決める。 */
const FADE_MS = 350;

export type LandingReplayProps = ComponentProps<"div"> & {
  /** 1 周の長さ。 */
  periodMs: number;
};

/**
 * 中の CSS の動きを、見えている間だけ繰り返す。動きの中身は CSS が持ち、ここは流し直すだけ。
 * JavaScript が動かない環境と、動きを減らす設定では流し直さない。
 */
export function LandingReplay({ periodMs, ...props }: LandingReplayProps) {
  const ref = useRef<HTMLDivElement>(null);
  useEffect(() => {
    const frame = ref.current;
    if (
      !frame ||
      typeof window.matchMedia !== "function" ||
      typeof IntersectionObserver === "undefined"
    )
      return;
    const motion = window.matchMedia(MOTION_QUERY);
    let left = false;
    let fade: ReturnType<typeof setTimeout> | undefined;
    let loop: ReturnType<typeof setInterval> | undefined;
    const replay = () => {
      delete frame.dataset.fading;
      for (const animation of frame.getAnimations({ subtree: true })) {
        // 薄くする transition は流し直さない（CSS のアニメーションだけが対象）。
        if ("transitionProperty" in animation) continue;
        animation.cancel();
        animation.play();
      }
    };
    const scheduleFade = () => {
      fade = setTimeout(() => {
        frame.dataset.fading = "";
      }, periodMs - FADE_MS);
    };
    const stop = () => {
      clearTimeout(fade);
      clearInterval(loop);
      loop = undefined;
      delete frame.dataset.fading;
    };
    const start = () => {
      if (loop !== undefined || !motion.matches) return;
      if (left) replay();
      scheduleFade();
      loop = setInterval(() => {
        replay();
        scheduleFade();
      }, periodMs);
    };
    const observer = new IntersectionObserver((entries) => {
      if (entries[entries.length - 1].isIntersecting) start();
      else {
        left = true;
        stop();
      }
    });
    const onMotionChange = () => {
      if (!motion.matches) stop();
    };
    observer.observe(frame);
    motion.addEventListener("change", onMotionChange);
    return () => {
      observer.disconnect();
      motion.removeEventListener("change", onMotionChange);
      stop();
    };
  }, [periodMs]);
  return <div ref={ref} {...props} />;
}
