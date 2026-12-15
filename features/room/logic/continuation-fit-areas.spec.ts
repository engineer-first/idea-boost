import { expect, it } from "vitest";
import { buildRoomContinuation } from "@/contracts/canvas-continuation.fixture";
import { continuationFitAreas } from "./continuation-fit-areas";
import { continuationStack } from "./continuation-stack";

it("重ねた札と、その上に空けた帯を範囲に入れ、続きのルームでなければ何も入れない", () => {
  const continuation = buildRoomContinuation();
  const stack = continuationStack(continuation);
  const areas = continuationFitAreas(continuation);
  expect(areas).toHaveLength(stack.length + 1);
  // 札は描く大きさのまま入れる（アイデアの札は付箋 1 枚より広い）。
  for (const card of stack)
    expect(areas).toContainEqual({
      x: card.x,
      y: card.y,
      width: card.width,
      height: card.height,
    });
  // 帯は、いちばん上の札より上に、重ねた札の幅いっぱいに空ける。
  const top = Math.min(...stack.map((card) => card.y));
  const left = Math.min(...stack.map((card) => card.x));
  const right = Math.max(...stack.map((card) => card.x + card.width));
  expect(areas[0]).toMatchObject({ x: left, width: right - left });
  expect(areas[0]?.y).toBeLessThan(top);
  expect((areas[0]?.y ?? 0) + (areas[0]?.height ?? 0)).toBe(top);
  expect(continuationFitAreas(null)).toEqual([]);
});
