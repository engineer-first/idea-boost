"use client";

import { useCallback, useSyncExternalStore } from "react";

// 広い画面の上中央のステップの部品をたたんだか。本人の端末だけの見やすさなので localStorage に置く。
export const STEP_BAR_FOLDED_STORAGE_KEY = "idea-boost.step-bar.folded.v1";

// 覚えられない環境（ストレージを使えないブラウザ）でも、開いている間はたためるようにする控え。
let memoryFolded = false;
const listeners = new Set<() => void>();

function subscribe(onChange: () => void): () => void {
  listeners.add(onChange);
  window.addEventListener("storage", onChange);
  return () => {
    listeners.delete(onChange);
    window.removeEventListener("storage", onChange);
  };
}

function getSnapshot(): boolean {
  try {
    return window.localStorage.getItem(STEP_BAR_FOLDED_STORAGE_KEY) === "true";
  } catch {
    return memoryFolded;
  }
}

/** たたんだか・たたむ/開く。 */
export function useStepBarFolded(): [boolean, (folded: boolean) => void] {
  const folded = useSyncExternalStore(subscribe, getSnapshot, () => false);
  const setFolded = useCallback((next: boolean) => {
    memoryFolded = next;
    try {
      if (next)
        window.localStorage.setItem(STEP_BAR_FOLDED_STORAGE_KEY, "true");
      else window.localStorage.removeItem(STEP_BAR_FOLDED_STORAGE_KEY);
    } catch {
      // 覚えられないときは控えだけで切り替える。
    }
    for (const listener of listeners) listener();
  }, []);
  return [folded, setFolded];
}
