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

export type PenHistoryKeys = {
  canUndo: boolean;
  canRedo: boolean;
  undo: () => void;
  redo: () => void;
};

// フリーボードのペンのキー。P でペン、Shift+P で蛍光ペン（どの道具からでも持ち替える）、
// E はペンを選んでいる間だけ消しゴムにする（ほかの道具の E を奪わない）。
// history を渡している間（ペンを持っている間）は、Ctrl/⌘+Z でペンの操作を戻し、Shift+Z でやり直す。
// ペンに戻せる操作が無ければ、板の取り消し（付箋の移動など）に任せる。
export function usePenShortcuts({
  enabled,
  active,
  onPick,
  history = null,
}: {
  enabled: boolean;
  active: boolean;
  onPick: (pick: PenPick) => void;
  history?: PenHistoryKeys | null;
}): void {
  const onHistoryKey = useEffectEvent((event: KeyboardEvent): void => {
    if (!history || event.key.toLowerCase() !== "z") return;
    if (!(event.ctrlKey || event.metaKey) || event.altKey) return;
    if (event.repeat || event.isComposing || isTyping(event.target)) return;
    if (
      document.querySelector(
        '[role="dialog"], [role="alertdialog"], dialog[open]',
      )
    )
      return;
    const redo = event.shiftKey;
    if (redo ? !history.canRedo : !history.canUndo) return;
    // 板の取り消しより先に受け、二重に戻さない。
    event.preventDefault();
    event.stopPropagation();
    if (redo) history.redo();
    else history.undo();
  });
  const hasHistory = history !== null;
  useEffect(() => {
    if (!hasHistory) return;
    const handleKey = (event: KeyboardEvent) => onHistoryKey(event);
    window.addEventListener("keydown", handleKey, true);
    return () => window.removeEventListener("keydown", handleKey, true);
  }, [hasHistory]);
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
