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

type GroupActions = {
  onGroup: (() => void) | null;
  onUngroup: (() => void) | null;
};

// 選んだ付箋のグループのキー。Ctrl / Cmd + G でグループにし、Shift も押すと解く。
// 盤面の中（付箋・盤面の背景）にフォーカスがあるときだけ受ける。
// できる操作は押したときに調べる（まとまりの計算が要るので、描くたびには調べない）。
export function useGroupShortcuts({
  scopeRef,
  getActions,
}: {
  scopeRef: RefObject<HTMLElement | null>;
  getActions: (() => GroupActions) | null;
}): void {
  const enabled = getActions !== null;
  const handle = useEffectEvent((event: KeyboardEvent): void => {
    const actions = getActions?.();
    const action = event.shiftKey ? actions?.onUngroup : actions?.onGroup;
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
