"use client";

import { type RefObject, useEffect, useRef, useState } from "react";

// 画面の下端から、キーボード（とブラウザの下のバー）が占める高さ。
// visualViewport が無い環境では 0 として、画面の下端に置く。
// iOS Safari は viewport の interactive-widget に対応しておらず、キーボードは見えている範囲
// （visualViewport）だけを縮める。下に固定した部品をキーボードの上へ出すときは、この高さを使う。
export function useKeyboardInset(enabled = true): number {
  const [inset, setInset] = useState(0);
  useEffect(() => {
    const viewport = window.visualViewport;
    if (!enabled || !viewport) {
      setInset(0);
      return;
    }
    const update = () =>
      setInset(
        Math.max(
          0,
          Math.round(window.innerHeight - viewport.height - viewport.offsetTop),
        ),
      );
    update();
    viewport.addEventListener("resize", update);
    viewport.addEventListener("scroll", update);
    return () => {
      viewport.removeEventListener("resize", update);
      viewport.removeEventListener("scroll", update);
    };
  }, [enabled]);
  return inset;
}

// 画面の下に浮かぶ部品を、中で書いている間だけキーボードのすぐ上（gap px 空けて）へ持ち上げる量。
// 持ち上げる前の下端から画面の下端までの余白を測り、キーボードが余白より高い分だけ上げる。
export function useKeyboardLift(
  ref: RefObject<HTMLElement | null>,
  active: boolean,
  gap = 8,
): number {
  const inset = useKeyboardInset(active);
  const baseGapRef = useRef(0);
  const liftedRef = useRef(0);
  const [lift, setLift] = useState(0);
  useEffect(() => {
    const element = ref.current;
    if (!active || inset === 0 || !element) {
      liftedRef.current = 0;
      setLift(0);
      return;
    }
    // 持ち上げていない間に測った余白を使う（持ち上げた後に測ると、上げた分が余白に混ざる）。
    if (liftedRef.current === 0)
      baseGapRef.current =
        window.innerHeight - element.getBoundingClientRect().bottom;
    const next = Math.max(0, inset + gap - baseGapRef.current);
    liftedRef.current = next;
    setLift(next);
  }, [active, inset, gap, ref]);
  return lift;
}
