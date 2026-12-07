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
