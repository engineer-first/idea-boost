import type { NoteStyle } from "@/contracts/note-style";
import {
  placeVoteBadge,
  VOTE_BADGE_HEIGHT,
  type VoteBadgeRect,
  type VoteBadgeStampCorner,
  voteBadgeRect,
  voteBadgeWidth,
} from "@/features/dot-vote";
import type { VoteBadgePlacement } from "@/features/notes";
import { boardNoteSize } from "./mind-map-layout";

type BoardNote = {
  id: string;
  x: number;
  y: number;
  content: string;
  fontSize: number;
};

// 付箋の memo を崩さないよう、同じずれと前出しには同じオブジェクトを渡す。
const PLACEMENTS = new Map<string, VoteBadgePlacement>();
function placementOf(shift: number, raised: boolean): VoteBadgePlacement {
  const key = `${shift}:${raised}`;
  const cached = PLACEMENTS.get(key);
  if (cached) return cached;
  const placement = { shift, raised };
  PLACEMENTS.set(key, placement);
  return placement;
}

export type BoardVoteBadgePlacement = { placement: VoteBadgePlacement };

/**
 * 盤面の付箋ごとに、票の札の置き方を決める。札はどの付箋でも右下に貼る（上の角や左下へは移さない）。
 * ほかの付箋の札やはんこに掛かるときだけ下の辺に沿って左へずらし、ほかの付箋の紙面に掛かる札は
 * 縁取って前に出す。札は付箋の重なり順と別の、どの付箋より前の層に描くので、付箋の重なり順は変えない。
 * 前（重なり順が上）の付箋の札から先に置く。票の無い付箋は含めない。
 */
export function voteBadgePlacementsOnBoard<T extends BoardNote>(
  notes: readonly T[],
  {
    noteStyle,
    countsOf,
    zIndexOf,
    stampCornerOf,
    sizeOf = (note) => boardNoteSize(note, noteStyle),
  }: {
    noteStyle: NoteStyle;
    countsOf: (note: T) => { subjective: number; objective: number } | null;
    zIndexOf: (note: T) => number;
    stampCornerOf: (note: T) => VoteBadgeStampCorner | undefined;
    /** 付箋を描く大きさ。渡さなければ盤面の付箋の大きさ（2 軸マップは高さを打ち切って描くので渡す）。 */
    sizeOf?: (note: T) => { width: number; height: number };
  },
): Map<string, BoardVoteBadgePlacement> {
  const boxes = notes.map((note) => ({
    note,
    rect: { x: note.x, y: note.y, ...sizeOf(note) },
    stackOrder: zIndexOf(note),
  }));
  // 決定した付箋は 1.1 倍に広げて描き、角にはんこが付く。ほかの札はその広がりとはんこを避ける
  // （札は付箋より前の層に描くので、避けなければはんこの上に乗る）。
  const obstacles = boxes.map((box) => {
    const stampCorner = stampCornerOf(box.note);
    return stampCorner === undefined
      ? { box, rect: box.rect }
      : {
          box,
          rect: decidedRect(box.rect),
          stamp: stampRect(box.rect, stampCorner),
        };
  });
  const frontFirst = [...boxes].sort((a, b) => b.stackOrder - a.stackOrder);
  const placed: { box: (typeof boxes)[number]; rect: VoteBadgeRect }[] =
    obstacles.flatMap(({ box, stamp }) =>
      stamp === undefined ? [] : [{ box, rect: stamp }],
    );
  const placements = new Map<string, BoardVoteBadgePlacement>();
  for (const box of frontFirst) {
    const counts = countsOf(box.note);
    if (counts === null) continue;
    const width = voteBadgeWidth(counts);
    if (width === 0) continue;
    const badge = { width, height: VOTE_BADGE_HEIGHT };
    const stampCorner = stampCornerOf(box.note);
    const paper = stampCorner === undefined ? box.rect : decidedRect(box.rect);
    const { shift, raised } = placeVoteBadge({
      note: paper,
      badge,
      stampCorner,
      others: obstacles
        .filter((other) => other.box !== box)
        .map(({ rect }) => rect),
      // 自分のはんこは stampCorner で避ける。
      badges: placed
        .filter((other) => other.box !== box)
        .map(({ rect }) => rect),
    });
    placed.push({ box, rect: voteBadgeRect(paper, badge, shift) });
    placements.set(box.note.id, { placement: placementOf(shift, raised) });
  }
  return placements;
}

// 決定した付箋を四方へ広げる割合（1.1 倍に描く分）と、はんこの大きさ・はみ出し
// （sticky-note.css の .sticky-note-stamp）。
const DECIDED_GROW = 0.1;
const STAMP_SIZE = 64;
const STAMP_OUTSET_X = 36;
const STAMP_OUTSET_Y = 32;

/** 決定した付箋を広げた後の紙面。広げる起点に寄らず収まるよう、四方へ広げた分を見込む。 */
function decidedRect(rect: VoteBadgeRect): VoteBadgeRect {
  const dx = rect.width * DECIDED_GROW;
  const dy = rect.height * DECIDED_GROW;
  return {
    x: rect.x - dx,
    y: rect.y - dy,
    width: rect.width + dx * 2,
    height: rect.height + dy * 2,
  };
}

/** 決定のはんこが付く範囲。広げた紙面の角から外へはみ出す。 */
function stampRect(
  rect: VoteBadgeRect,
  corner: VoteBadgeStampCorner,
): VoteBadgeRect {
  const paper = decidedRect(rect);
  const right = corner.endsWith("right");
  const bottom = corner.startsWith("bottom");
  return {
    x: right
      ? paper.x + paper.width + STAMP_OUTSET_X - STAMP_SIZE
      : paper.x - STAMP_OUTSET_X,
    y: bottom
      ? paper.y + paper.height + STAMP_OUTSET_Y - STAMP_SIZE
      : paper.y - STAMP_OUTSET_Y,
    width: STAMP_SIZE,
    height: STAMP_SIZE,
  };
}
