import type { NoteStyle } from "@/contracts/note-style";
import {
  chooseVoteBadgeCorner,
  VOTE_BADGE_HEIGHT,
  type VoteBadgeCorner,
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

// 付箋の memo を崩さないよう、同じ角と前出しには同じオブジェクトを渡す。
const PLACEMENTS = new Map<string, VoteBadgePlacement>();
function placementOf(
  corner: VoteBadgeCorner,
  raised: boolean,
): VoteBadgePlacement {
  const key = `${corner}:${raised}`;
  const cached = PLACEMENTS.get(key);
  if (cached) return cached;
  const placement = { corner, raised };
  PLACEMENTS.set(key, placement);
  return placement;
}

export type BoardVoteBadgePlacement = { placement: VoteBadgePlacement };

/**
 * 盤面の付箋ごとに、票の札を貼る角を選ぶ。札はほかの付箋にもほかの札にも掛からない角へ貼り
 * （右下→左下→右上→左上、決定のはんこの角は使わない）、どの角も付箋に掛かるときだけ縁取って前に出す。
 * 札は付箋の重なり順と別の、どの付箋より前の層に描くので、付箋の重なり順は変えない。
 * 前（重なり順が上）の付箋の札から先に角を選ぶ。票の無い付箋は含めない。
 */
export function voteBadgePlacementsOnBoard<T extends BoardNote>(
  notes: readonly T[],
  {
    noteStyle,
    countsOf,
    zIndexOf,
    stampCornerOf,
  }: {
    noteStyle: NoteStyle;
    countsOf: (note: T) => { subjective: number; objective: number } | null;
    zIndexOf: (note: T) => number;
    stampCornerOf: (note: T) => VoteBadgeStampCorner | undefined;
  },
): Map<string, BoardVoteBadgePlacement> {
  const boxes = notes.map((note) => ({
    note,
    rect: { x: note.x, y: note.y, ...boardNoteSize(note, noteStyle) },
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
  const placed: VoteBadgeRect[] = obstacles.flatMap(({ stamp }) =>
    stamp === undefined ? [] : [stamp],
  );
  const placements = new Map<string, BoardVoteBadgePlacement>();
  for (const box of frontFirst) {
    const counts = countsOf(box.note);
    if (counts === null) continue;
    const width = voteBadgeWidth(counts);
    if (width === 0) continue;
    const badge = { width, height: VOTE_BADGE_HEIGHT };
    const { corner, raised } = chooseVoteBadgeCorner({
      note: box.rect,
      badge,
      stampCorner: stampCornerOf(box.note),
      others: obstacles
        .filter((other) => other.box !== box)
        .map(({ rect }) => rect),
      badges: placed,
    });
    placed.push(
      voteBadgeRect(
        stampCornerOf(box.note) === undefined
          ? box.rect
          : decidedRect(box.rect),
        badge,
        corner,
      ),
    );
    placements.set(box.note.id, { placement: placementOf(corner, raised) });
  }
  return placements;
}

// 決定した付箋を広げる倍率と、はんこの大きさ・はみ出し（sticky-note.css の .sticky-note-stamp）。
const DECIDED_SCALE = 1.1;
const STAMP_SIZE = 64;
const STAMP_OUTSET_X = 36;
const STAMP_OUTSET_Y = 32;

/** 決定した付箋を広げた後の紙面。広げる起点に寄らず収まるよう、四方へ広げた分を見込む。 */
function decidedRect(rect: VoteBadgeRect): VoteBadgeRect {
  const dx = rect.width * (DECIDED_SCALE - 1);
  const dy = rect.height * (DECIDED_SCALE - 1);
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
