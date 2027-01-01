import { NOTE_HEIGHT, NOTE_WIDTH } from "@/contracts/board";
import { FREE_BOARD_GAP } from "@/contracts/free-board-placement";

type Positioned = { id: string; x: number; y: number };
export type NoteArrangement = "row" | "column";

// フリーボードで選んだ付箋を、重ならないように並べ直す。
// 横は左にあった順に、いちばん上の高さで。縦は上にあった順に、いちばん左の位置で。
export function arrangeNotes(
  notes: readonly Positioned[],
  arrangement: NoteArrangement,
): Positioned[] {
  if (notes.length === 0) return [];
  const left = Math.min(...notes.map((note) => note.x));
  const top = Math.min(...notes.map((note) => note.y));
  const row = arrangement === "row";
  const sorted = [...notes].sort((a, b) =>
    row ? a.x - b.x || a.y - b.y : a.y - b.y || a.x - b.x,
  );
  return sorted.map((note, index) =>
    row
      ? { id: note.id, x: left + index * (NOTE_WIDTH + FREE_BOARD_GAP), y: top }
      : {
          id: note.id,
          x: left,
          y: top + index * (NOTE_HEIGHT + FREE_BOARD_GAP),
        },
  );
}

// 並べ直した位置のうち、今の位置から動くものだけを残す（すでにその位置にある付箋は送らない）。
export function placementsToMove(
  placements: readonly Positioned[],
  current: readonly Positioned[],
): Positioned[] {
  return placements.filter(
    (next) =>
      !current.some(
        (note) => note.id === next.id && note.x === next.x && note.y === next.y,
      ),
  );
}

// 上の帯や四隅の道具に隠れない余白。これより上に入りきらなければ、選んだ付箋の下に出す。
const ACTIONS_TOP_CLEARANCE = 120;
const ACTIONS_EDGE = 8;

// 操作を付箋から離す間（画面の px）。盤面はこの間だけ操作をずらして置く。
export const SELECTION_ACTIONS_OFFSET = 8;

// 盤面上の付箋の位置と大きさ。大きさが無ければふつうの付箋の大きさとして扱う。
type NoteBox = { x: number; y: number; width?: number; height?: number };

export type SelectionActionsAvoid = {
  /** 選んでいない付箋。操作がこの本文を隠さないようにする。 */
  others: readonly NoteBox[];
  /** 操作の列の画面上の大きさ。 */
  size: { width: number; height: number };
  /**
   * 操作を置ける横幅（画面の左右 8px を除いた幅）。狭い画面では操作の列を左へ寄せて収めるので、
   * 寄せた後の位置で重なりを見る。無ければ寄せない。
   */
  availableWidth?: number;
  /** 盤面の見えている高さ。下に出すと画面の下からはみ出すなら、下には出さない。 */
  availableHeight?: number;
};

// 選んだ付箋の操作を出す画面上の位置。ふだんは付箋のいちばん上・左端のすぐ上。
// すぐ上にほかの付箋があって隠してしまうときは、下が空いていて画面に収まるなら下に出す。
// topClearance は上に出すのに要る、画面の上端からの余白。背の高い欄は広げて渡す。
export function selectionActionsAnchor(
  notes: readonly NoteBox[],
  camera: { x: number; y: number; zoom: number },
  avoid?: SelectionActionsAvoid,
  topClearance: number = ACTIONS_TOP_CLEARANCE,
): { left: number; top: number; placement: "above" | "below" } {
  const left = Math.max(
    ACTIONS_EDGE,
    camera.x + Math.min(...notes.map((note) => note.x)) * camera.zoom,
  );
  const top = camera.y + Math.min(...notes.map((note) => note.y)) * camera.zoom;
  const bottom =
    camera.y +
    Math.max(...notes.map((note) => note.y + (note.height ?? NOTE_HEIGHT))) *
      camera.zoom;
  if (top < topClearance) return { left, top: bottom, placement: "below" };
  if (avoid) {
    const { width, height } = avoid.size;
    // 盤面は左の空きを縮めて操作を画面に収める（selected-actions-row の inset-x-2 と左の空き）。
    const actionsLeft =
      avoid.availableWidth === undefined
        ? left
        : ACTIONS_EDGE +
          Math.max(
            0,
            Math.min(left - ACTIONS_EDGE, avoid.availableWidth - width),
          );
    const covers = (fromY: number) =>
      avoid.others.some((note) => {
        const x = camera.x + note.x * camera.zoom;
        const y = camera.y + note.y * camera.zoom;
        return (
          x < actionsLeft + width &&
          actionsLeft < x + (note.width ?? NOTE_WIDTH) * camera.zoom &&
          y < fromY + height &&
          fromY < y + (note.height ?? NOTE_HEIGHT) * camera.zoom
        );
      });
    const belowFrom = bottom + SELECTION_ACTIONS_OFFSET;
    const fitsBelow =
      avoid.availableHeight === undefined ||
      belowFrom + height <= avoid.availableHeight;
    if (
      fitsBelow &&
      covers(top - SELECTION_ACTIONS_OFFSET - height) &&
      !covers(belowFrom)
    )
      return { left, top: bottom, placement: "below" };
  }
  return { left, top, placement: "above" };
}
