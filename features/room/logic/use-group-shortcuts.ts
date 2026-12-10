"use client";

import { type RefObject, useEffect, useEffectEvent } from "react";

// 字を書く欄・選ぶ欄にいる間のキーは、その欄の入力に任せる。
function isTyping(target: EventTarget | null): boolean {
  if (!(target instanceof HTMLElement)) return false;
  return (
    target.isContentEditable ||
    target.closest("input, textarea, select, [contenteditable='true']") !== null
  );
}

// 選んだ付箋のグループのキー。Ctrl / Cmd + G でグループにし、Shift も押すと解く。
// 盤面の中（付箋・盤面の背景）にフォーカスがあるときだけ受ける。
export function useGroupShortcuts({
  scopeRef,
  onGroup,
  onUngroup,
}: {
  scopeRef: RefObject<HTMLElement | null>;
  onGroup: (() => void) | null;
  onUngroup: (() => void) | null;
}): void {
  const enabled = onGroup !== null || onUngroup !== null;
  const handle = useEffectEvent((event: KeyboardEvent): void => {
    const action = event.shiftKey ? onUngroup : onGroup;
    if (!action) return;
    event.preventDefault();
    action();
  });
  useEffect(() => {
    if (!enabled) return;
    function handleKey(event: KeyboardEvent): void {
      if (event.key.toLowerCase() !== "g") return;
      if (!(event.ctrlKey || event.metaKey) || event.altKey || event.repeat)
        return;
      if (event.isComposing || isTyping(event.target)) return;
      const scope = scopeRef.current;
      if (!scope || !(event.target instanceof Node)) return;
      if (!scope.contains(event.target)) return;
      handle(event);
    }
    window.addEventListener("keydown", handleKey);
    return () => window.removeEventListener("keydown", handleKey);
  }, [enabled, scopeRef]);
}
