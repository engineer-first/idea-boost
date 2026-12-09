import { CANVAS_COORDINATE_LIMIT, NOTE_HEIGHT, NOTE_WIDTH } from "./board";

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

// 書いた人の画面で見えている所（書く欄・道具・見出しを除く）。板の座標で表す。
export type FreeBoardPlacementArea = {
  x: number;
  y: number;
  width: number;
  height: number;
};

// 見えている所の縁から空ける幅。
const AREA_MARGIN = 16;
// 付箋どうし・線との間に空けたい幅。重なりを数えるときに付箋を広げて見る。
const PLACEMENT_GAP = 12;
// 散らす置き場所を試す回数。
const PLACEMENT_TRIES = 120;
// 線との重なりは、付箋との重なりより軽く数える（線の上に置くほうがまし）。
const STROKE_WEIGHT = 0.3;

function overlapArea(
  a: { x: number; y: number; width: number; height: number },
  b: { x: number; y: number; width: number; height: number },
): number {
  const width = Math.min(a.x + a.width, b.x + b.width) - Math.max(a.x, b.x);
  const height = Math.min(a.y + a.height, b.y + b.height) - Math.max(a.y, b.y);
  return width > 0 && height > 0 ? width * height : 0;
}

// 書いた人の見えている所の中で、付箋・線と重ならない所へ散らして置く。
// 置き場所はサーバーが 1 度だけ決めて全員に配るので、全員に同じ所へ出る。
// 空いた所が無ければ、重なりがいちばん小さい所に置く（見えている所からは出さない）。
export function placeFreeBoardNoteInArea(
  existing: readonly Placed[],
  area: FreeBoardPlacementArea,
  {
    random,
    strokes = [],
    height: noteHeight = NOTE_HEIGHT,
  }: {
    random: () => number;
    strokes?: readonly FreeBoardPlacementArea[];
    // 置く付箋の高さ。長い本文は高くなる。
    height?: number;
  },
): { x: number; y: number } {
  const spanX = area.width - NOTE_WIDTH - AREA_MARGIN * 2;
  const spanY = area.height - noteHeight - AREA_MARGIN * 2;
  const minX = area.x + (spanX >= 0 ? AREA_MARGIN : 0);
  const minY = area.y + (spanY >= 0 ? AREA_MARGIN : 0);
  const notes = existing.map((note) => ({
    x: note.x - PLACEMENT_GAP,
    y: note.y - PLACEMENT_GAP,
    width: NOTE_WIDTH + PLACEMENT_GAP * 2,
    height: (note.height ?? NOTE_HEIGHT) + PLACEMENT_GAP * 2,
  }));
  let best: { x: number; y: number; score: number } | null = null;
  for (let attempt = 0; attempt < PLACEMENT_TRIES; attempt++) {
    // 前半は 2 つの乱数の平均で真ん中寄りに散らす（端や角に貼り付きにくい）。
    // 真ん中が埋まっていれば、後半は見えている所の全体から空きを探す。
    const centerBiased = attempt < PLACEMENT_TRIES / 2;
    const x = Math.round(
      minX + Math.max(0, spanX) * (centerBiased ? centered(random) : random()),
    );
    const y = Math.round(
      minY + Math.max(0, spanY) * (centerBiased ? centered(random) : random()),
    );
    const box = { x, y, width: NOTE_WIDTH, height: noteHeight };
    let score = 0;
    for (const note of notes) score += overlapArea(box, note);
    for (const stroke of strokes)
      score += overlapArea(box, stroke) * STROKE_WEIGHT;
    if (best === null || score < best.score) best = { x, y, score };
    if (score === 0) break;
  }
  const chosen = best ?? { x: minX, y: minY };
  // 板の座標の範囲からはみ出さない（付箋の右下の端まで範囲に収める）。
  return {
    x: clampToCanvas(chosen.x, NOTE_WIDTH),
    y: clampToCanvas(chosen.y, noteHeight),
  };
}

function centered(random: () => number): number {
  return (random() + random()) / 2;
}

function clampToCanvas(value: number, size: number): number {
  return Math.min(
    CANVAS_COORDINATE_LIMIT - size,
    Math.max(-CANVAS_COORDINATE_LIMIT, value),
  );
}
