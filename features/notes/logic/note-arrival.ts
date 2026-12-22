// ほかの人が出した付箋を、薄い所から 0.2 秒で現す。届いた知らせの時だけ印を付けるので、
// 画面を開いた時や工程が変わった時に元からある付箋は動かない。
const ARRIVAL_VALID_MS = 1000;
const arrivedNoteIds = new Set<string>();

/** ほかの人の付箋が届いた。続いて描かれるカードが 1 度だけ使う。 */
export function markNoteArrived(noteId: string): void {
  arrivedNoteIds.add(noteId);
  setTimeout(() => arrivedNoteIds.delete(noteId), ARRIVAL_VALID_MS);
}

/** 届いたばかりの付箋なら、現れる動きを 1 度だけ付ける。 */
export function playNoteArrival(noteId: string, element: HTMLElement): void {
  if (!arrivedNoteIds.delete(noteId)) return;
  if (window.matchMedia?.("(prefers-reduced-motion: reduce)").matches) return;
  element.animate?.([{ opacity: 0, scale: 0.92 }, {}], {
    duration: 200,
    easing: "cubic-bezier(0.2, 0.8, 0.2, 1)",
  });
}
