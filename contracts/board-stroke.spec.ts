import { describe, expect, it } from "vitest";
import {
  BOARD_STROKE_MAX_POINTS,
  BoardStrokeDraftSchema,
  simplifyStrokePoints,
} from "./board-stroke";

const draft = {
  id: "11111111-1111-4111-8111-111111111111",
  color: "black",
  width: 4,
  points: [0, 0, 10, 10],
};

describe("フリーボードのペンの線", () => {
  it("色・太さ・2 点以上の座標を持つ線を受ける", () => {
    expect(BoardStrokeDraftSchema.parse(draft)).toEqual(draft);
  });

  it.each([
    ["知らない色", { color: "pink" }],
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
