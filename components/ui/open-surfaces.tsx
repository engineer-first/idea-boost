"use client";

import * as React from "react";

// ダイアログ・ポップオーバーが 1 つでも開いているかを、離れた場所の部品が知るための数。
// 自動で出る吹き出しが窓より後に出ると、窓の上に重なり、1 回目の Escape を窓の代わりに受ける。
let openCount = 0;
const listeners = new Set<() => void>();

function changeOpenCount(delta: 1 | -1) {
  openCount += delta;
  for (const listener of listeners) listener();
}

function subscribe(listener: () => void) {
  listeners.add(listener);
  return () => {
    listeners.delete(listener);
  };
}

/** 窓の中身に置く印。Radix は開いている間（消える動きを含む）だけ中身を描くので、その間だけ数える。 */
export function OpenSurfaceMark() {
  React.useLayoutEffect(() => {
    changeOpenCount(1);
    return () => changeOpenCount(-1);
  }, []);
  return null;
}

/** ダイアログかポップオーバーが開いているか。 */
export function useAnySurfaceOpen(): boolean {
  return React.useSyncExternalStore(
    subscribe,
    () => openCount > 0,
    () => false,
  );
}
