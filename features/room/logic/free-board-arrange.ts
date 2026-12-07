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

// 上の帯や四隅の道具に隠れない余白。これより上に入りきらなければ、選んだ付箋の下に出す。
const ACTIONS_TOP_CLEARANCE = 120;
const ACTIONS_EDGE = 8;

// 選んだ付箋の操作を出す画面上の位置。ふだんは付箋のいちばん上・左端のすぐ上。
export function selectionActionsAnchor(
  notes: readonly { x: number; y: number }[],
  camera: { x: number; y: number; zoom: number },
): { left: number; top: number; placement: "above" | "below" } {
  const left = Math.max(
    ACTIONS_EDGE,
    camera.x + Math.min(...notes.map((note) => note.x)) * camera.zoom,
  );
  const top = camera.y + Math.min(...notes.map((note) => note.y)) * camera.zoom;
  if (top >= ACTIONS_TOP_CLEARANCE) return { left, top, placement: "above" };
  const bottom =
    camera.y +
    Math.max(...notes.map((note) => note.y + NOTE_HEIGHT)) * camera.zoom;
  return { left, top: bottom, placement: "below" };
}
