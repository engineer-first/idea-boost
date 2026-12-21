import { describe, expect, it } from "vitest";
import { ideaMapEdgeLabelAnchors } from "./idea-map-edge-labels";

const area = { left: 0, top: 120, right: 402, bottom: 700 };

describe("ideaMapEdgeLabelAnchors: 寄っている 2 軸マップの軸の名前を、見えている範囲の端に置く", () => {
  it("マップ面の一部だけが見えているときは、見えている範囲の上下左右の真ん中に置く", () => {
    const plane = { x: -400, y: 128, width: 900, height: 450 };
    expect(ideaMapEdgeLabelAnchors(plane, area)).toEqual({
      top: { x: 201, y: 128 + 8 },
      bottom: { x: 201, y: 578 - 8 },
      left: { x: 0 + 8, y: 353 },
      right: { x: 402 - 8, y: 353 },
    });
  });

  it("マップ面が全部見えているときは、マップの軸がそのまま読めるので出さない", () => {
    const plane = { x: 20, y: 200, width: 360, height: 200 };
    expect(ideaMapEdgeLabelAnchors(plane, area)).toBeNull();
  });

  it("マップ面が見えていないときは出さない", () => {
    const plane = { x: 600, y: 200, width: 360, height: 200 };
    expect(ideaMapEdgeLabelAnchors(plane, area)).toBeNull();
  });
});
