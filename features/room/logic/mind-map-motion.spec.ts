import { describe, expect, it } from "vitest";
import { easeStandard, tweenBox } from "./mind-map-motion";

describe("マインドマップの動き", () => {
  it("動き出しは速く、着く前にゆっくりになる（cubic-bezier(0.4, 0, 0.2, 1)）", () => {
    expect(easeStandard(0)).toBe(0);
    expect(easeStandard(1)).toBe(1);
    expect(easeStandard(0.5)).toBeCloseTo(0.774, 2);
    let previous = 0;
    for (let i = 1; i <= 20; i++) {
      const value = easeStandard(i / 20);
      expect(value).toBeGreaterThanOrEqual(previous);
      previous = value;
    }
  });

  it("前の位置と大きさから、新しい位置と大きさへ寄せる", () => {
    const from = { id: "a", x: 0, y: 0, width: 100, height: 40 };
    const to = { id: "a", x: 100, y: 200, width: 200, height: 40 };
    expect(tweenBox(from, to, 0)).toEqual(from);
    expect(tweenBox(from, to, 1)).toEqual(to);
    expect(tweenBox(from, to, 0.5)).toEqual({
      id: "a",
      x: 50,
      y: 100,
      width: 150,
      height: 40,
    });
  });
});
