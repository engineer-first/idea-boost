import type {
  OutcomeItemKey,
  OutcomeItemPosition,
  RoomContinuation,
} from "@/contracts/canvas-continuation";
import { continuationStackBounds } from "./continuation-stack";

// 続きのキャンバスに出す、元の成果の次に試すことの札の置き方。
// 動かした札は続きのルームが覚えた位置に置き、まだ動かしていない札は重ねた決定の札の左に置く。
// まとめマップの札は盤面に置かない（決めた内容は重ねた札が示す）。位置を覚えている続きのルームでも出さない。

export type OutcomeItemRect = {
  x: number;
  y: number;
  width: number;
  height: number;
};

/** 札の大きさ（板の座標）。中身が入りきらなければ札の中で送る。 */
export const NEXT_STEPS_CARD_WIDTH = 360;
export const NEXT_STEPS_CARD_HEIGHT = 320;

/** 盤面に置く札。 */
type PlacedItemKey = Exclude<OutcomeItemKey, "map">;
const SIZE: Record<PlacedItemKey, { width: number; height: number }> = {
  nextSteps: { width: NEXT_STEPS_CARD_WIDTH, height: NEXT_STEPS_CARD_HEIGHT },
};
const isPlaced = (item: OutcomeItemKey): item is PlacedItemKey => item in SIZE;
// 重ねた決定の札と、左に並べる札の間（板の座標）。
const GAP_LEFT_OF_CARDS = 120;
// 縦に並べる札どうしの間。
const GAP_BETWEEN = 48;

// 先に置かれた物と重なるとき、列を左へずらす量と、ずらす回数の上限（板の座標）。
const SHIFT_STEP = 40;
const SHIFT_LIMIT = 100;

const overlaps = (a: OutcomeItemRect, b: OutcomeItemRect) =>
  a.x < b.x + b.width &&
  b.x < a.x + a.width &&
  a.y < b.y + b.height &&
  b.y < a.y + a.height;

/**
 * 出す札の、盤面での位置と大きさ。続きのルームでなければ空。
 * まだ動かしていない札は、先に置かれた物（obstacles）と重ならない所まで列ごと左へずらす。
 */
export function outcomeItemRects(
  continuation: RoomContinuation | null | undefined,
  positions: readonly OutcomeItemPosition[],
  shown: readonly OutcomeItemKey[],
  obstacles: readonly OutcomeItemRect[] = [],
): Map<OutcomeItemKey, OutcomeItemRect> {
  const rects = new Map<OutcomeItemKey, OutcomeItemRect>();
  const stack = continuationStackBounds(continuation);
  if (!stack) return rects;
  const right = stack.x - GAP_LEFT_OF_CARDS;
  const first = stack.y;
  // 決まった並び（右端をそろえて縦に）。ほかの人が片方を動かしても、もう片方の決まった位置は変えない。
  const column = (shift: number) => {
    let top = first;
    return shown.filter(isPlaced).map((item) => {
      const size = SIZE[item];
      const rect = { x: right - shift - size.width, y: top, ...size };
      top += size.height + GAP_BETWEEN;
      return [item, rect] as const;
    });
  };
  const moved = new Map(
    positions.map((position) => [position.item, position] as const),
  );
  let shift = 0;
  for (let step = 0; step < SHIFT_LIMIT; step += 1) {
    const blocked = column(shift).some(
      ([item, rect]) =>
        !moved.has(item) &&
        obstacles.some((obstacle) => overlaps(rect, obstacle)),
    );
    if (!blocked) break;
    shift += SHIFT_STEP;
  }
  for (const [item, rect] of column(shift)) {
    const position = moved.get(item);
    rects.set(
      item,
      position ? { ...rect, x: position.x, y: position.y } : rect,
    );
  }
  return rects;
}
