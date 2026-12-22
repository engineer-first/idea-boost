"use client";

import { type RefObject, useEffect, useState } from "react";

// 見本 5 枚が 80ms ずつずれて並び終えるまで（demo-bar.module.css の demo-write）。
const WRITING_MS = 700;

/**
 * 1 人で見るデモの書くステップで、見本が 1 枚ずつ並ぶ間か。見本が入った時の 1 回だけ true になる。
 * 並び終えたら、キーボードで書ける端末では書く欄で待つ（指で触る端末ではキーボードを開かない）。
 */
export function useDemoSamplesWriting({
  writing,
  filling,
  boardRef,
}: {
  writing: boolean;
  filling: boolean;
  boardRef: RefObject<HTMLElement | null>;
}): boolean {
  const waiting = writing && filling;
  const [active, setActive] = useState(waiting);
  if (waiting && !active) setActive(true);
  useEffect(() => {
    if (waiting || !active) return;
    const timer = setTimeout(() => {
      setActive(false);
      const focused = document.activeElement;
      if (
        !writing ||
        !window.matchMedia("(hover: hover)").matches ||
        (focused && focused !== document.body)
      )
        return;
      boardRef.current
        ?.querySelector<HTMLTextAreaElement>(
          '[data-testid="private-notes-toolbar"] textarea',
        )
        ?.focus({ preventScroll: true });
    }, WRITING_MS);
    return () => clearTimeout(timer);
  }, [waiting, active, writing, boardRef]);
  return active;
}
