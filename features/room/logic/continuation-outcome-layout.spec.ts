import { describe, expect, it } from "vitest";
import type { RoomContinuation } from "@/contracts/canvas-continuation";
import {
  NEXT_STEPS_CARD_HEIGHT,
  NEXT_STEPS_CARD_WIDTH,
  outcomeItemRects,
} from "./continuation-outcome-layout";
import { continuationStack } from "./continuation-stack";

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
  it("まだ動かしていない次に試すことの札は、重ねた決定の札の左に、上端をそろえて置く", () => {
    const next = outcomeItemRects(continuation, [], ["nextSteps"]).get(
      "nextSteps",
    );
    expect(next).toMatchObject({
      width: NEXT_STEPS_CARD_WIDTH,
      height: NEXT_STEPS_CARD_HEIGHT,
      y: 0,
    });
    if (!next) throw new Error("札がありません");
    // 重ねた札はサーバーの列より左へ広がる。どの札にも重ねない。
    for (const card of continuationStack(continuation)) {
      expect(next.x + next.width).toBeLessThan(card.x);
      expect(overlaps(next, card)).toBe(false);
    }
  });

  it("動かした札は続きのルームが覚えた位置に置く", () => {
    const rects = outcomeItemRects(
      continuation,
      [{ item: "nextSteps", x: 900, y: -40 }],
      ["nextSteps"],
    );
    expect(rects.get("nextSteps")).toMatchObject({
      x: 900,
      y: -40,
      width: NEXT_STEPS_CARD_WIDTH,
      height: NEXT_STEPS_CARD_HEIGHT,
    });
  });

  it("まとめマップの札は盤面に置かない（動かした位置を覚えている続きのルームでも）", () => {
    const rects = outcomeItemRects(
      continuation,
      [{ item: "map", x: 900, y: -40 }],
      ["map", "nextSteps"],
    );
    expect(rects.has("map")).toBe(false);
    // 次に試すことの札は、まとめマップの下ではなく上端から置く。
    expect(rects.get("nextSteps")?.y).toBe(0);
  });

  it("まだ動かしていない札は、先に置かれた物（PRD の札など）と重ならない所まで左へずらす", () => {
    const before = outcomeItemRects(continuation, [], ["nextSteps"]).get(
      "nextSteps",
    );
    if (!before) throw new Error("札がありません");
    const prd = { x: before.x + 40, y: 100, width: 360, height: 420 };
    const next = outcomeItemRects(continuation, [], ["nextSteps"], [prd]).get(
      "nextSteps",
    );
    if (!next) throw new Error("札がありません");
    expect(overlaps(next, prd)).toBe(false);
    // 上端は変えず、左へずらす。
    expect(next.y).toBe(before.y);
    expect(next.x).toBeLessThan(before.x);
  });

  it("続きのルームでなければ（札が無ければ）何も置かない", () => {
    expect(outcomeItemRects(null, [], ["nextSteps"]).size).toBe(0);
  });
});
