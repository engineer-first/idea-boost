"use client";

import { useCallback, useSyncExternalStore } from "react";

// 広い画面の上中央のステップの部品をたたんだか。本人の端末だけの見やすさなので localStorage に置く。
export const STEP_BAR_FOLDED_STORAGE_KEY = "idea-boost.step-bar.folded.v1";

// 覚えられない（保存が失敗する）端末では、このページで切り替えた値でその場だけたためるようにする。
let pageFolded: boolean | null = null;
const listeners = new Set<() => void>();

function notify(): void {
  for (const listener of listeners) listener();
}

function onStorage(event: StorageEvent): void {
  if (event.key !== null && event.key !== STEP_BAR_FOLDED_STORAGE_KEY) return;
  notify();
}

function subscribe(onChange: () => void): () => void {
  listeners.add(onChange);
  if (listeners.size === 1) window.addEventListener("storage", onStorage);
  return () => {
    listeners.delete(onChange);
    if (listeners.size === 0) window.removeEventListener("storage", onStorage);
  };
}

function getSnapshot(): boolean {
  if (pageFolded !== null) return pageFolded;
  try {
    return window.localStorage.getItem(STEP_BAR_FOLDED_STORAGE_KEY) === "true";
  } catch {
    return false;
  }
}

/** たたんだか・たたむ/開く。 */
export function useStepBarFolded(): [boolean, (folded: boolean) => void] {
  const folded = useSyncExternalStore(subscribe, getSnapshot, () => false);
  const setFolded = useCallback((next: boolean) => {
    try {
      if (next)
        window.localStorage.setItem(STEP_BAR_FOLDED_STORAGE_KEY, "true");
      else window.localStorage.removeItem(STEP_BAR_FOLDED_STORAGE_KEY);
      pageFolded = null;
    } catch {
      // 覚えられないときは、このページの値だけで切り替える。
      pageFolded = next;
    }
    notify();
  }, []);
  return [folded, setFolded];
}
