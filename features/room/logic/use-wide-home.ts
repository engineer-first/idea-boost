import { useSyncExternalStore } from "react";

// ホームを「画面いっぱいのホワイトボード」にする幅。これより狭い画面は、見出し・作成・盤面の見本を
// 縦か横に並べる形のまま。CSS（home-view・room-entry-section・room-recipe-picker・room-start-sample・
// recent-rooms-section の @media と、共通ヘッダーの min-[1200px]）も同じ境目。片方だけ変えない。
export const WIDE_HOME_QUERY = "(width >= 1200px)";

function subscribe(onChange: () => void): () => void {
  if (typeof window === "undefined" || !window.matchMedia) return () => {};
  const query = window.matchMedia(WIDE_HOME_QUERY);
  query.addEventListener("change", onChange);
  return () => query.removeEventListener("change", onChange);
}

function getSnapshot(): boolean {
  if (typeof window === "undefined" || !window.matchMedia) return false;
  return window.matchMedia(WIDE_HOME_QUERY).matches;
}

/** ホームの盤面を画面いっぱいに見せる幅か。判定できない環境（サーバー描画など）は狭い画面として扱う。 */
export function useWideHome(): boolean {
  return useSyncExternalStore(subscribe, getSnapshot, () => false);
}
