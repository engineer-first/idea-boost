import type { NoteStyle } from "@/contracts/note-style";
import {
  placeVoteBadge,
  VOTE_BADGE_HEIGHT,
  type VoteBadgeRect,
  voteBadgeRect,
  voteBadgeWidth,
} from "@/features/dot-vote";
import {
  DECIDED_NOTE_SCALE,
  type DecidedNotePlacement,
  decidedNoteFootprint,
  type VoteBadgePlacement,
} from "@/features/notes";
import { boardNoteSize } from "./mind-map-layout";

type BoardNote = {
  id: string;
  x: number;
  y: number;
  content: string;
  fontSize: number;
};

// 付箋の memo を崩さないよう、同じ置き方には同じオブジェクトを渡す。
const PLACEMENTS = new Map<string, VoteBadgePlacement>();
function placementOf(
  shift: number,
  drop: number,
  raised: boolean,
): VoteBadgePlacement {
  const key = `${shift}:${drop}:${raised}`;
  const cached = PLACEMENTS.get(key);
  if (cached) return cached;
  const placement = { shift, drop, raised };
  PLACEMENTS.set(key, placement);
  return placement;
}

export type BoardVoteBadgePlacement = { placement: VoteBadgePlacement };

/**
 * 盤面の付箋ごとに、票の札の置き方を決める。札はどの付箋でも右下に貼る（上の角や左下へは移さない）。
 * ほかの付箋の札やはんこに掛かるときだけ下の辺に沿って左へずらし、左に空きが無ければ下へ送る。
 * ほかの付箋の紙面に掛かる札は縁取って前に出す。札は付箋の重なり順と別の、どの付箋より前の層に
 * 描くので、付箋の重なり順は変えない。
 * 札は左へ逃がすので、右の付箋から先に置く（左の付箋から置くと、右の付箋の札が逃げ場を失う）。
 * 同じ位置なら前（重なり順が上）の付箋から置く。票の無い付箋は含めない。
 */
export function voteBadgePlacementsOnBoard<T extends BoardNote>(
  notes: readonly T[],
  {
    noteStyle,
    countsOf,
    zIndexOf,
    decisionPlacementOf,
    sizeOf = (note) => boardNoteSize(note, noteStyle),
  }: {
    noteStyle: NoteStyle;
    countsOf: (note: T) => { subjective: number; objective: number } | null;
    zIndexOf: (note: T) => number;
    /** 決定した付箋の、広げる起点とはんこの角。決定していない付箋は undefined。 */
    decisionPlacementOf: (note: T) => DecidedNotePlacement | undefined;
    /** 付箋を描く大きさ（広げる前）。渡さなければ盤面の付箋の大きさ（2 軸マップは高さを打ち切って描くので渡す）。 */
    sizeOf?: (note: T) => { width: number; height: number };
  },
): Map<string, BoardVoteBadgePlacement> {
  // 決定した付箋は 1.1 倍に広げて描き、角にはんこが付く。ほかの札はその広がりとはんこを避ける
  // （札は付箋より前の層に描くので、避けなければはんこの上に乗る）。
  const boxes = notes.map((note) => {
    const rect = { x: note.x, y: note.y, ...sizeOf(note) };
    const decision = decisionPlacementOf(note);
    const [paper, stamp] = decision
      ? decidedNoteFootprint(rect, decision)
      : [rect, undefined];
    return { note, rect, decision, paper, stamp, stackOrder: zIndexOf(note) };
  });
  const rightFirst = [...boxes].sort(
    (a, b) =>
      b.rect.x + b.rect.width - (a.rect.x + a.rect.width) ||
      b.stackOrder - a.stackOrder,
  );
  const placed: { box: (typeof boxes)[number]; rect: VoteBadgeRect }[] =
    boxes.flatMap((box) =>
      box.stamp === undefined ? [] : [{ box, rect: box.stamp }],
    );
  const placements = new Map<string, BoardVoteBadgePlacement>();
  for (const box of rightFirst) {
    const counts = countsOf(box.note);
    if (counts === null) continue;
    const width = voteBadgeWidth(counts);
    if (width === 0) continue;
    const badge = { width, height: VOTE_BADGE_HEIGHT };
    // 決定した付箋は札ごと広げて描くので、広げる前の座標に直して置き方を決める。
    const { toLocal, toBoard } = decidedScale(box.rect, box.decision);
    const { shift, drop, raised } = placeVoteBadge({
      note: box.rect,
      badge,
      stampCorner: box.decision?.stampCorner,
      others: boxes
        .filter((other) => other !== box)
        .map(({ paper }) => toLocal(paper)),
      // 自分のはんこは stampCorner で避ける。
      badges: placed
        .filter((other) => other.box !== box)
        .map(({ rect }) => toLocal(rect)),
    });
    placed.push({
      box,
      rect: toBoard(voteBadgeRect(box.rect, badge, { shift, drop })),
    });
    placements.set(box.note.id, {
      placement: placementOf(shift, drop, raised),
    });
  }
  return placements;
}

/** 決定した付箋を起点から広げて描く座標と、広げる前の座標の変換。決定していなければ何もしない。 */
function decidedScale(
  note: VoteBadgeRect,
  decision: DecidedNotePlacement | undefined,
) {
  const scaleBy = (scale: number) => (rect: VoteBadgeRect) => {
    if (decision === undefined) return rect;
    const originX = note.x + note.width * decision.originX;
    const originY = note.y + note.height * decision.originY;
    return {
      x: originX + (rect.x - originX) * scale,
      y: originY + (rect.y - originY) * scale,
      width: rect.width * scale,
      height: rect.height * scale,
    };
  };
  return {
    toLocal: scaleBy(1 / DECIDED_NOTE_SCALE),
    toBoard: scaleBy(DECIDED_NOTE_SCALE),
  };
}
