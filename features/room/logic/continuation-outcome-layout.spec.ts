import { describe, expect, it } from "vitest";
import type { RoomContinuation } from "@/contracts/canvas-continuation";
import {
  NEXT_STEPS_CARD_HEIGHT,
  NEXT_STEPS_CARD_WIDTH,
  OUTCOME_MAP_CARD_HEIGHT,
  OUTCOME_MAP_CARD_WIDTH,
  outcomeItemRects,
} from "./continuation-outcome-layout";

const continuation: RoomContinuation = {
  originRoomId: "11111111-1111-4111-8111-111111111111",
  cards: [
    { phase: 1, content: "課題", x: -260, y: 0 },
    { phase: 2, content: "問い", x: -260, y: 190 },
    { phase: 3, content: "アイデア", x: -260, y: 380 },
  ],
};

const overlaps = (
  a: { x: number; y: number; width: number; height: number },
  b: { x: number; y: number; width: number; height: number },
) =>
  a.x < b.x + b.width &&
  b.x < a.x + a.width &&
  a.y < b.y + b.height &&
  b.y < a.y + a.height;

describe("outcomeItemRects", () => {
  it("まだ動かしていない札は、決めた札の列の左に、まとめマップ・次に試すことの順で縦に並べる", () => {
    const rects = outcomeItemRects(continuation, [], ["map", "nextSteps"]);
    const map = rects.get("map");
    const next = rects.get("nextSteps");
    expect(map).toMatchObject({
      width: OUTCOME_MAP_CARD_WIDTH,
      height: OUTCOME_MAP_CARD_HEIGHT,
      y: 0,
    });
    expect(next).toMatchObject({
      width: NEXT_STEPS_CARD_WIDTH,
      height: NEXT_STEPS_CARD_HEIGHT,
    });
    if (!map || !next) throw new Error("札がありません");
    // 札の列より左に置き、互いに重ねない。
    expect(map.x + map.width).toBeLessThan(-260);
    expect(next.x + next.width).toBeLessThan(-260);
    expect(next.y).toBeGreaterThanOrEqual(map.y + map.height);
    expect(overlaps(map, next)).toBe(false);
  });

  it("動かした札は続きのルームが覚えた位置に置き、ほかの札の決まった位置は変えない", () => {
    const before = outcomeItemRects(continuation, [], ["map", "nextSteps"]);
    const rects = outcomeItemRects(
      continuation,
      [{ item: "map", x: 900, y: -40 }],
      ["map", "nextSteps"],
    );
    expect(rects.get("map")).toMatchObject({ x: 900, y: -40 });
    expect(rects.get("nextSteps")).toEqual(before.get("nextSteps"));
  });

  it("出さない札（次に試すことが無いなど）は置かず、残りは上から詰める", () => {
    const rects = outcomeItemRects(continuation, [], ["nextSteps"]);
    expect(rects.has("map")).toBe(false);
    expect(rects.get("nextSteps")?.y).toBe(0);
  });

  it("まだ動かしていない札は、先に置かれた物（PRD の札など）と重ならない所まで左へずらす", () => {
    const before = outcomeItemRects(continuation, [], ["map", "nextSteps"]);
    const prd = { x: -760, y: 100, width: 360, height: 420 };
    const rects = outcomeItemRects(
      continuation,
      [],
      ["map", "nextSteps"],
      [prd],
    );
    const map = rects.get("map");
    const next = rects.get("nextSteps");
    if (!map || !next) throw new Error("札がありません");
    expect(overlaps(map, prd)).toBe(false);
    expect(overlaps(next, prd)).toBe(false);
    // 並びは崩さず、列ごとずらす。
    expect(map.y).toBe(before.get("map")?.y);
    expect(map.x).toBeLessThan(before.get("map")?.x ?? 0);
    expect(next.x + next.width).toBe(map.x + map.width);
  });

  it("続きのルームでなければ（札が無ければ）何も置かない", () => {
    expect(outcomeItemRects(null, [], ["map", "nextSteps"]).size).toBe(0);
  });
});
