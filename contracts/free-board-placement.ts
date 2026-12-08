import { NOTE_HEIGHT, NOTE_WIDTH } from "./board";

// フリーボードで書いた付箋は、アプリが置き場所を決める。左上から書いた順に
// 左から右へ並べ、列が埋まったら次の行へ進む。人が動かした付箋と重なる場所は飛ばす。
export const FREE_BOARD_ORIGIN = { x: 400, y: 300 } as const;
export const FREE_BOARD_GAP = 24;
export const FREE_BOARD_COLUMNS = 6;
// 1 枚書くたびに空いた所を探すので、板に出せる枚数に上限を置く。
export const FREE_BOARD_NOTE_LIMIT = 300;
// 探す行数の上限。埋まりきったら最後の候補の下に置く。
const MAX_ROWS = 200;

type Placed = { x: number; y: number; height?: number };

/** (x, y) に置く付箋が、置いてある付箋と重なるか。 */
export function overlapsFreeBoardNote(
  x: number,
  y: number,
  note: Placed,
): boolean {
  const height = note.height ?? NOTE_HEIGHT;
  return (
    x < note.x + NOTE_WIDTH &&
    note.x < x + NOTE_WIDTH &&
    y < note.y + height &&
    note.y < y + NOTE_HEIGHT
  );
}

export function placeFreeBoardNote(existing: readonly Placed[]): {
  x: number;
  y: number;
} {
  const pitchX = NOTE_WIDTH + FREE_BOARD_GAP;
  const pitchY = NOTE_HEIGHT + FREE_BOARD_GAP;
  for (let row = 0; row < MAX_ROWS; row++)
    for (let column = 0; column < FREE_BOARD_COLUMNS; column++) {
      const x = FREE_BOARD_ORIGIN.x + column * pitchX;
      const y = FREE_BOARD_ORIGIN.y + row * pitchY;
      if (!existing.some((note) => overlapsFreeBoardNote(x, y, note)))
        return { x, y };
    }
  return { x: FREE_BOARD_ORIGIN.x, y: FREE_BOARD_ORIGIN.y + MAX_ROWS * pitchY };
}

// 複製した付箋は元の付箋のすぐ隣に置く。右・下・左・上の順に空いた所を探し、
// どこもふさがっていれば、ふだんの置き場所の決め方に任せる。
export function placeFreeBoardNoteNear(
  source: { x: number; y: number },
  existing: readonly Placed[],
): { x: number; y: number } {
  const pitchX = NOTE_WIDTH + FREE_BOARD_GAP;
  const pitchY = NOTE_HEIGHT + FREE_BOARD_GAP;
  const candidates = [
    { x: source.x + pitchX, y: source.y },
    { x: source.x, y: source.y + pitchY },
    { x: source.x - pitchX, y: source.y },
    { x: source.x, y: source.y - pitchY },
  ];
  return (
    candidates.find(
      ({ x, y }) => !existing.some((note) => overlapsFreeBoardNote(x, y, note)),
    ) ?? placeFreeBoardNote(existing)
  );
}
