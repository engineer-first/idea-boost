import type { NoteStyle } from "@/contracts/note-style";
import {
  chooseVoteBadgeCorner,
  VOTE_BADGE_HEIGHT,
  type VoteBadgeCorner,
  type VoteBadgeStampCorner,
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

export type BoardVoteBadgePlacement = {
  placement: VoteBadgePlacement;
  /** どの角も前の付箋に掛かるとき、札を前に描くために付箋を引き上げる重なり順。 */
  liftZIndex?: number;
};

/**
 * 盤面の付箋ごとに、票の札を貼る角を選ぶ。札はほかの付箋に掛からない角へ貼り
 * （右下→左下→右上→左上、決定のはんこの角は使わない）、どの角も掛かるときだけ前に出す。
 * 前の付箋にしか掛からないときは、札が隠れないよう付箋ごと引き上げる重なり順も返す。
 * 引き上げるのは `canLift` の付箋だけで、`maxLiftZIndex` を超えない（決定した付箋より前に出さない）。
 * 引き上げた付箋はほかの付箋の札にとって前になるので、引き上げ後の重なり順でもう一度選び直す。
 * 票の無い付箋は含めない。
 */
export function voteBadgePlacementsOnBoard<T extends BoardNote>(
  notes: readonly T[],
  {
    noteStyle,
    countsOf,
    zIndexOf,
    stampCornerOf,
    canLift = () => true,
    maxLiftZIndex = Number.POSITIVE_INFINITY,
  }: {
    noteStyle: NoteStyle;
    countsOf: (note: T) => { subjective: number; objective: number } | null;
    zIndexOf: (note: T) => number;
    stampCornerOf: (note: T) => VoteBadgeStampCorner | undefined;
    canLift?: (note: T) => boolean;
    maxLiftZIndex?: number;
  },
): Map<string, BoardVoteBadgePlacement> {
  const boxes = notes.map((note) => ({
    note,
    rect: { x: note.x, y: note.y, ...boardNoteSize(note, noteStyle) },
    stackOrder: zIndexOf(note),
    counts: countsOf(note),
  }));
  const choose = (): Map<string, BoardVoteBadgePlacement> => {
    const placements = new Map<string, BoardVoteBadgePlacement>();
    for (const box of boxes) {
      if (box.counts === null) continue;
      const width = voteBadgeWidth(box.counts);
      if (width === 0) continue;
      const { corner, raised, liftAbove } = chooseVoteBadgeCorner({
        note: box.rect,
        badge: { width, height: VOTE_BADGE_HEIGHT },
        stackOrder: box.stackOrder,
        stampCorner: stampCornerOf(box.note),
        others: boxes.filter((other) => other !== box),
      });
      const liftZIndex =
        liftAbove === undefined || !canLift(box.note)
          ? undefined
          : Math.min(liftAbove + 1, maxLiftZIndex);
      placements.set(box.note.id, {
        placement: placementOf(corner, raised),
        ...(liftZIndex === undefined || liftZIndex <= box.stackOrder
          ? {}
          : { liftZIndex }),
      });
    }
    return placements;
  };
  const first = choose();
  let lifted = false;
  for (const box of boxes) {
    const liftZIndex = first.get(box.note.id)?.liftZIndex;
    if (liftZIndex === undefined) continue;
    box.stackOrder = liftZIndex;
    lifted = true;
  }
  if (!lifted) return first;
  // 2 周目は引き上げ後の重なり順で選ぶ。1 周目で引き上げた付箋は、その高さを保つ。
  const second = choose();
  for (const [id, placement] of first) {
    const again = second.get(id);
    if (placement.liftZIndex !== undefined && again?.liftZIndex === undefined)
      second.set(id, {
        placement: again?.placement ?? placement.placement,
        liftZIndex: placement.liftZIndex,
      });
  }
  return second;
}
