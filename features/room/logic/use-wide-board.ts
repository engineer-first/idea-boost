import { useSyncExternalStore } from "react";

// 中央のステップの部品（テーマ・ステップの帯・次へ）を出す幅。
// これより狭い画面は左上の現在地カードと右上の操作欄で示す。
export const WIDE_BOARD_QUERY = "(width >= 900px)";

function subscribe(onChange: () => void): () => void {
  if (typeof window === "undefined" || !window.matchMedia) return () => {};
  const query = window.matchMedia(WIDE_BOARD_QUERY);
  query.addEventListener("change", onChange);
  return () => query.removeEventListener("change", onChange);
}

function getSnapshot(): boolean {
  if (typeof window === "undefined" || !window.matchMedia) return true;
  return window.matchMedia(WIDE_BOARD_QUERY).matches;
}

/** 広い画面か。判定できない環境（サーバー描画など）は広い画面として扱う。 */
export function useWideBoard(): boolean {
  return useSyncExternalStore(subscribe, getSnapshot, () => true);
}
