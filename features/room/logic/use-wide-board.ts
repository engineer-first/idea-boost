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

// 共有の発表者の案内（「あなたの順番です」）がボードの上に見える幅。
// これより狭いスマホ縦では案内が左上の欄に隠れるため、順番の操作は右上の操作欄に置く。
// 境目は SharingAnnouncement の配置（max-[639px]）と同じ。片方だけ変えない。
export const SHARING_ANNOUNCEMENT_QUERY = "(width >= 640px)";

function subscribeAnnouncement(onChange: () => void): () => void {
  if (typeof window === "undefined" || !window.matchMedia) return () => {};
  const query = window.matchMedia(SHARING_ANNOUNCEMENT_QUERY);
  query.addEventListener("change", onChange);
  return () => query.removeEventListener("change", onChange);
}

function getAnnouncementSnapshot(): boolean {
  if (typeof window === "undefined" || !window.matchMedia) return true;
  return window.matchMedia(SHARING_ANNOUNCEMENT_QUERY).matches;
}

/** 発表者の案内が見える幅か。判定できない環境は見える幅として扱う。 */
export function useSharingAnnouncementVisible(): boolean {
  return useSyncExternalStore(
    subscribeAnnouncement,
    getAnnouncementSnapshot,
    () => true,
  );
}
