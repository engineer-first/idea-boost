import { expect, it } from "vitest";
import { buildRoomContinuation } from "@/contracts/canvas-continuation.fixture";
import { continuationFitAreas } from "./continuation-fit-areas";

it("札と、その上に空けた帯を範囲に入れ、続きのルームでなければ何も入れない", () => {
  const continuation = buildRoomContinuation();
  const areas = continuationFitAreas(continuation);
  expect(areas).toHaveLength(continuation.cards.length + 1);
  expect(areas[0]?.y).toBeLessThan(continuation.cards[0]?.y ?? 0);
  expect(continuationFitAreas(null)).toEqual([]);
});
