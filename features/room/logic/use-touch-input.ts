import { useEffect, useState } from "react";

/**
 * 最後の操作が指か。指で触るたびに出したくないものを隠し、マウス・ペン・キーボードでは今までどおり出すために使う。
 * enabled が false の間は常に false。
 */
export function useTouchInput(enabled: boolean): boolean {
  const [isTouch, setIsTouch] = useState(false);
  useEffect(() => {
    if (!enabled) return;
    const onPointer = (event: PointerEvent) =>
      setIsTouch(event.pointerType === "touch");
    const onKeyDown = (event: KeyboardEvent) => {
      // 画面のキーボードで文字を打っている間は、指の操作のまま。
      if (
        event.target instanceof HTMLElement &&
        event.target.closest("input, textarea, [contenteditable=true]")
      )
        return;
      setIsTouch(false);
    };
    window.addEventListener("pointerover", onPointer, true);
    window.addEventListener("pointerdown", onPointer, true);
    window.addEventListener("keydown", onKeyDown, true);
    return () => {
      window.removeEventListener("pointerover", onPointer, true);
      window.removeEventListener("pointerdown", onPointer, true);
      window.removeEventListener("keydown", onKeyDown, true);
    };
  }, [enabled]);
  return enabled && isTouch;
}
