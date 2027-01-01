"use client";

import { useCallback, useRef, useState } from "react";

export type RootPress = {
  pointerId: number;
  x: number;
  y: number;
  didDrag: boolean;
  owner: HTMLElement;
};

// 盤面（板とマイ付箋）を押している指。1 度に 1 本だけを受け、ほかの操作はこの押下を見て譲り合う。
export function useRootPress() {
  const [pressed, setPressed] = useState(false);
  const pressRef = useRef<RootPress | null>(null);
  // 取り消した指。離すまでの移動と、離す合図を盤面に届けない。
  const cancelledPointerRef = useRef<number | null>(null);
  // 取り消した押下・動かした押下の後に続く click を受けない。
  const suppressClickRef = useRef(false);
  const cancel = useCallback((): boolean => {
    const press = pressRef.current;
    if (!press) return false;
    pressRef.current = null;
    cancelledPointerRef.current = press.pointerId;
    setPressed(false);
    suppressClickRef.current = true;
    if (press.owner.hasPointerCapture?.(press.pointerId))
      press.owner.releasePointerCapture(press.pointerId);
    return true;
  }, []);
  return {
    pressed,
    setPressed,
    pressRef,
    cancelledPointerRef,
    suppressClickRef,
    cancel,
  };
}
