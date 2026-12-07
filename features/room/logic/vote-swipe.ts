import type { DotVoteKind } from "@/contracts/room-protocol";

// スマホ縦の投票（案 B）で、手元のカードをはらった向きを読み、何をするかに対応付ける。
// 右は「需要ありそう（課題・問いでは「いいね」）」、上は「イチオシ！」、下は「あとで」。

export type SwipeDirection = "right" | "left" | "up" | "down";

/** はらったとみなす距離（px）。 */
export const SWIPE_MIN_DISTANCE = 72;
// 大きく動いた軸が、もう一方の軸のこの倍以上のときだけ向きを決める（斜めは決めない）。
const DOMINANCE = 1.2;

export function swipeDirectionOf(delta: {
  dx: number;
  dy: number;
}): SwipeDirection | null {
  const ax = Math.abs(delta.dx);
  const ay = Math.abs(delta.dy);
  if (Math.max(ax, ay) < SWIPE_MIN_DISTANCE) return null;
  if (ax >= ay * DOMINANCE) return delta.dx > 0 ? "right" : "left";
  if (ay >= ax * DOMINANCE) return delta.dy > 0 ? "down" : "up";
  return null;
}

export type SwipeAction = DotVoteKind | "later";

export function swipeActionOf(
  direction: SwipeDirection | null,
): SwipeAction | null {
  switch (direction) {
    case "right":
      return "objective";
    case "up":
      return "subjective";
    case "down":
      return "later";
    default:
      return null;
  }
}
