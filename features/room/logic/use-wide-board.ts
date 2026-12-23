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

// スマホ縦の UI（付箋をタップで選び、下のシートで操作する型）に切り替える境目。
// スマホ縦だけの振る舞いはこの幅で決め、ほかの場所で別の幅を書かない。
// CSS の max-[639px] / min-[640px] も同じ境目。片方だけ変えない。
const PHONE_BOARD_MIN_WIDE_WIDTH = 640;
export const PHONE_BOARD_QUERY = `(width < ${PHONE_BOARD_MIN_WIDE_WIDTH}px)`;

function subscribePhone(onChange: () => void): () => void {
  if (typeof window === "undefined" || !window.matchMedia) return () => {};
  const query = window.matchMedia(PHONE_BOARD_QUERY);
  query.addEventListener("change", onChange);
  return () => query.removeEventListener("change", onChange);
}

/** 今スマホ縦の幅か。届いた時に 1 度だけ見る所で使い、描画では usePhoneBoard を使う。 */
export function isPhoneBoardNow(): boolean {
  if (typeof window === "undefined" || !window.matchMedia) return false;
  return window.matchMedia(PHONE_BOARD_QUERY).matches;
}

/** スマホ縦の幅か。判定できない環境（サーバー描画など）は広い画面として扱う。 */
export function usePhoneBoard(): boolean {
  return useSyncExternalStore(subscribePhone, isPhoneBoardNow, () => false);
}

// 共有の発表者の案内（「あなたの順番です」）がボードの上に見える幅。
// これより狭いスマホ縦では案内が左上の欄に隠れるため、順番の操作は右上の操作欄に置く。
// 境目はスマホ縦の UI と同じ。
export const SHARING_ANNOUNCEMENT_QUERY = `(width >= ${PHONE_BOARD_MIN_WIDE_WIDTH}px)`;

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

// 盤面の横に欄を並べて開ける幅（PRD の横の欄）。これより狭いと、下のふきだしの入力欄や
// 左の欄と重なるので全画面で開く。CSS の min-[1100px] も同じ境目。
export const SIDE_PANEL_BOARD_QUERY = "(width >= 1100px)";

function subscribeSidePanel(onChange: () => void): () => void {
  if (typeof window === "undefined" || !window.matchMedia) return () => {};
  const query = window.matchMedia(SIDE_PANEL_BOARD_QUERY);
  query.addEventListener("change", onChange);
  return () => query.removeEventListener("change", onChange);
}

function getSidePanelSnapshot(): boolean {
  if (typeof window === "undefined" || !window.matchMedia) return true;
  return window.matchMedia(SIDE_PANEL_BOARD_QUERY).matches;
}

/** 盤面の横に欄を並べて開ける幅か。判定できない環境は並べられるとして扱う。 */
export function useSidePanelBoard(): boolean {
  return useSyncExternalStore(
    subscribeSidePanel,
    getSidePanelSnapshot,
    () => true,
  );
}
