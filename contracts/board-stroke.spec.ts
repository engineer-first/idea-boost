import { describe, expect, it } from "vitest";
import {
  BOARD_STROKE_MAX_POINTS,
  BoardStrokeDraftSchema,
  boardStrokeDrawnWidth,
  simplifyStrokePoints,
} from "./board-stroke";

const draft = {
  id: "11111111-1111-4111-8111-111111111111",
  color: "black",
  width: 4,
  points: [0, 0, 10, 10],
};

describe("フリーボードのペンの線", () => {
  it("色・太さ・2 点以上の座標を持つ線を受ける（種類の無い線はペンの線）", () => {
    expect(BoardStrokeDraftSchema.parse(draft)).toEqual(draft);
    expect(boardStrokeDrawnWidth(BoardStrokeDraftSchema.parse(draft))).toBe(4);
  });

  it("蛍光ペンの線と、8 つの色を受ける", () => {
    for (const color of [
      "black",
      "gray",
      "red",
      "orange",
      "yellow",
      "green",
      "blue",
      "purple",
    ])
      expect(
        BoardStrokeDraftSchema.parse({ ...draft, color, kind: "highlighter" }),
      ).toMatchObject({ color, kind: "highlighter" });
  });

  it("蛍光ペンは選んだ太さより太く引く（下の字を覆える幅）", () => {
    expect(boardStrokeDrawnWidth({ kind: "pen", width: 4 })).toBe(4);
    expect(
      boardStrokeDrawnWidth({ kind: "highlighter", width: 4 }),
    ).toBeGreaterThanOrEqual(12);
  });

  it.each([
    ["知らない色", { color: "pink" }],
    ["知らない種類", { kind: "tape" }],
    ["決まっていない太さ", { width: 5 }],
    ["1 点だけ", { points: [0, 0] }],
    ["x と y が揃っていない", { points: [0, 0, 1] }],
    [
      "点が多すぎる",
      { points: Array(BOARD_STROKE_MAX_POINTS * 2 + 2).fill(0) },
    ],
    ["盤面の外", { points: [0, 0, 2_000_000, 0] }],
  ])("%s の線は受けない", (_label, patch) => {
    expect(
      BoardStrokeDraftSchema.safeParse({ ...draft, ...patch }).success,
    ).toBe(false);
  });

  it("近すぎる点を間引いて送る量を減らし、始点と終点は残す", () => {
    expect(
      simplifyStrokePoints([0, 0, 0.5, 0.5, 1, 1, 5, 5, 5.2, 5.2]),
    ).toEqual([0, 0, 5, 5, 5.2, 5.2]);
  });

  it("座標は小数 1 桁に丸めて受ける（送る量を抑える）", () => {
    expect(
      BoardStrokeDraftSchema.parse({
        ...draft,
        points: [0.123456, 1.98765, 3, 4],
      }).points,
    ).toEqual([0.1, 2, 3, 4]);
  });
});
