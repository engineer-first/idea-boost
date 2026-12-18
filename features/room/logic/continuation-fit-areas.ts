import {
  CONTINUATION_HEADROOM_HEIGHT,
  type RoomContinuation,
} from "@/contracts/canvas-continuation";
import type { CanvasBounds } from "./canvas-camera";
import {
  continuationStack,
  continuationStackBounds,
} from "./continuation-stack";

const NO_AREAS: readonly CanvasBounds[] = [];

/**
 * 成果から続けたルームで、最初の表示と全体表示に入れる範囲（重ねた札と、その上に空けた帯）。
 * 盤面の物を置くときに避ける範囲・成果の台紙の範囲にも使う。
 */
export function continuationFitAreas(
  continuation: RoomContinuation | null | undefined,
): readonly CanvasBounds[] {
  const bounds = continuationStackBounds(continuation);
  if (!bounds) return NO_AREAS;
  return [
    {
      x: bounds.x,
      y: bounds.y - CONTINUATION_HEADROOM_HEIGHT,
      width: bounds.width,
      height: CONTINUATION_HEADROOM_HEIGHT,
    },
    ...continuationStack(continuation).map(({ x, y, width, height }) => ({
      x,
      y,
      width,
      height,
    })),
  ];
}
