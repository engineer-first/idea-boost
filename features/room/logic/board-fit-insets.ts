import type { CanvasFitInsets } from "./canvas-camera";
import { getSettledRect } from "./settled-rect";

// 透過wrapper全体ではなく実際にpointerを受ける表示領域だけを計測する。
// viewport/mapの物理寸法は変えず、本人fit時の利用可能領域にだけ使う。
const MIN_FIT_AREA_HEIGHT = 200;

export function getBoardFitInsets(viewport: HTMLDivElement): CanvasFitInsets {
  const root = viewport.closest('[data-testid="room-board-view-root"]');
  // フェーズの変わり目の動きの間も、動き終えたときの盤面の箱で HUD と比べる。
  const area = getSettledRect(viewport);
  let top = 0;
  let rightInset = 0;
  let bottom = 0;
  let leftInset = 0;
  for (const group of root?.querySelectorAll<HTMLElement>(
    "[data-board-fit-edge]",
  ) ?? []) {
    for (const element of [
      group,
      ...group.querySelectorAll<HTMLElement>("*"),
    ]) {
      // 押せない表示でも、付箋を隠す案内（今の発表者など）は data-board-fit-occupy で占有に数える。
      // pointer-events は none のままにし、下へのドロップを妨げない。
      if (!(element instanceof HTMLElement)) continue;
      const { pointerEvents, visibility } = getComputedStyle(element);
      if (
        visibility === "hidden" ||
        (pointerEvents === "none" && element.dataset.boardFitOccupy !== "true")
      )
        continue;
      // 最外の対話領域が占有を代表する。スクロール内容の自然rectを足さない。
      let parent = element.parentElement;
      let nested = false;
      while (parent && group.contains(parent)) {
        if (getComputedStyle(parent).pointerEvents !== "none") {
          nested = true;
          break;
        }
        parent = parent.parentElement;
      }
      if (nested) continue;
      const box = element.getBoundingClientRect();
      let left = Math.max(area.left, box.left);
      let right = Math.min(area.right, box.right);
      let visibleTop = Math.max(area.top, box.top);
      let visibleBottom = Math.min(area.bottom, box.bottom);
      for (
        let clip = element.parentElement;
        clip && clip !== root;
        clip = clip.parentElement
      ) {
        const style = getComputedStyle(clip);
        const rect = clip.getBoundingClientRect();
        if (/hidden|clip|auto|scroll/.test(style.overflowX || style.overflow)) {
          left = Math.max(left, rect.left);
          right = Math.min(right, rect.right);
        }
        if (/hidden|clip|auto|scroll/.test(style.overflowY || style.overflow)) {
          visibleTop = Math.max(visibleTop, rect.top);
          visibleBottom = Math.min(visibleBottom, rect.bottom);
        }
      }
      if (right <= left || visibleBottom <= visibleTop) continue;
      // 左下の縦の道具の列は、高さで下の占有に数えるより幅で左の占有に数えるほうが
      // 狭いときだけ左に数える（#1681）。
      if (
        element.dataset.boardFitSide === "left" &&
        (right - area.left) / area.width <
          (area.bottom - visibleTop) / area.height
      ) {
        leftInset = Math.max(leftInset, right - area.left);
        continue;
      }
      if (group.dataset.boardFitEdge === "top")
        top = Math.max(top, visibleBottom - area.top);
      else if (group.dataset.boardFitEdge === "right") {
        // 動かせる浮動要素（タイマー）は、右の端に置いているときだけ右の欄として数える。
        // 常設の右の欄（マイ付箋）は、狭い画面で左半分まで広がっても数える。
        if (
          element.dataset.boardFitMovable === "true" &&
          left < area.left + area.width / 2
        )
          continue;
        rightInset = Math.max(rightInset, area.right - left);
      } else bottom = Math.max(bottom, area.bottom - visibleTop);
    }
  }
  for (const toast of document.querySelectorAll<HTMLElement>(
    '[data-sonner-toast][data-visible="true"][data-removed="false"][data-y-position="bottom"]',
  )) {
    const box = toast.getBoundingClientRect();
    if (
      box.width > 0 &&
      box.height > 0 &&
      box.right > area.left &&
      box.left < area.right &&
      box.top < area.bottom &&
      box.bottom > area.top
    )
      bottom = Math.max(bottom, area.bottom - box.top);
  }
  // HUDが縦に伸びても、付箋を置ける高さを最低限残す（残さないと全体表示が失敗する）。
  const maxOccupied = Math.max(0, area.height - MIN_FIT_AREA_HEIGHT);
  const occupied = top + bottom;
  if (occupied > maxOccupied && occupied > 0) {
    const scale = maxOccupied / occupied;
    top = Math.floor(top * scale);
    bottom = Math.floor(bottom * scale);
  }
  // 狭い画面で右の欄が幅の大半を占めても、マップを収める幅を半分は残す。
  return {
    top,
    right: Math.min(rightInset, Math.floor(area.width / 2)),
    bottom,
    left: Math.min(leftInset, Math.floor(area.width / 2)),
  };
}
