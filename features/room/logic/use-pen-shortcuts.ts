"use client";

import { useEffect, useEffectEvent } from "react";

export type PenPick = "pen" | "highlighter" | "eraser";

// 字を書く欄・選ぶ欄にいる間のキーは、その欄の入力に任せる。
function isTyping(target: EventTarget | null): boolean {
  if (!(target instanceof HTMLElement)) return false;
  return (
    target.isContentEditable ||
    target.closest("input, textarea, select, [contenteditable='true']") !== null
  );
}

// フリーボードのペンのキー。P でペン、Shift+P で蛍光ペン（どの道具からでも持ち替える）、
// E はペンを選んでいる間だけ消しゴムにする（ほかの道具の E を奪わない）。
export function usePenShortcuts({
  enabled,
  active,
  onPick,
}: {
  enabled: boolean;
  active: boolean;
  onPick: (pick: PenPick) => void;
}): void {
  const pickFromKey = useEffectEvent((event: KeyboardEvent): void => {
    const key = event.key.toLowerCase();
    let pick: PenPick | null = null;
    if (key === "p") pick = event.shiftKey ? "highlighter" : "pen";
    else if (key === "e" && !event.shiftKey && active) pick = "eraser";
    if (!pick) return;
    event.preventDefault();
    onPick(pick);
  });
  useEffect(() => {
    if (!enabled) return;
    function handleKey(event: KeyboardEvent): void {
      if (event.ctrlKey || event.metaKey || event.altKey || event.repeat)
        return;
      if (isTyping(event.target)) return;
      pickFromKey(event);
    }
    window.addEventListener("keydown", handleKey);
    return () => window.removeEventListener("keydown", handleKey);
  }, [enabled]);
}
