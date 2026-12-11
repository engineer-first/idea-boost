import { describe, expect, it } from "vitest";
import {
  BOARD_AREA_PADDING,
  boardAreas,
  cameraViewRect,
  minimapFrame,
  minimapToWorld,
  worldToMinimap,
} from "./board-minimap";

describe("boardAreas", () => {
  it("区画は、中の物の広がりを少し広げた範囲にし、決まった順で返す", () => {
    const areas = boardAreas({
      prd: [{ x: 1000, y: 0, width: 360, height: 420 }],
      outcome: [
        { x: 0, y: 0, width: 100, height: 100 },
        { x: 200, y: 300, width: 100, height: 50 },
      ],
      mockup: [],
      ai: [{ x: 400, y: 600, width: 280, height: 120 }],
    });
    expect(areas.map((area) => area.key)).toEqual(["outcome", "ai", "prd"]);
    expect(areas[0]?.bounds).toEqual({
      x: -BOARD_AREA_PADDING,
      y: -BOARD_AREA_PADDING,
      width: 300 + BOARD_AREA_PADDING * 2,
      height: 350 + BOARD_AREA_PADDING * 2,
    });
  });

  it("中の物が無い区画は出さない", () => {
    expect(boardAreas({ outcome: [], mockup: [], ai: [], prd: [] })).toEqual(
      [],
    );
  });
});

describe("minimapFrame", () => {
  it("板の物すべてを、縦横の比を保って地図の中に収める", () => {
    const frame = minimapFrame(
      [
        { x: 0, y: 0, width: 1000, height: 200 },
        { x: 0, y: 400, width: 100, height: 100 },
      ],
      { width: 200, height: 100 },
    );
    if (!frame) throw new Error("地図がありません");
    const topLeft = worldToMinimap({ x: 0, y: 0 }, frame);
    const bottomRight = worldToMinimap({ x: 1000, y: 500 }, frame);
    expect(topLeft.x).toBeGreaterThanOrEqual(0);
    expect(topLeft.y).toBeGreaterThanOrEqual(0);
    expect(bottomRight.x).toBeLessThanOrEqual(200);
    expect(bottomRight.y).toBeLessThanOrEqual(100);
    // 縦長の範囲なので高さいっぱい（内側の余白を除く）、横は真ん中に寄せる。
    expect(bottomRight.y - topLeft.y).toBeGreaterThan(85);
    expect((topLeft.x + bottomRight.x) / 2).toBeCloseTo(100, 0);
  });

  it("地図の点を板の点に戻せる", () => {
    const frame = minimapFrame([{ x: -300, y: 50, width: 600, height: 600 }], {
      width: 160,
      height: 120,
    });
    if (!frame) throw new Error("地図がありません");
    const world = { x: 120, y: 410 };
    const back = minimapToWorld(worldToMinimap(world, frame), frame);
    expect(back.x).toBeCloseTo(world.x);
    expect(back.y).toBeCloseTo(world.y);
  });

  it("物が無ければ地図を描かない", () => {
    expect(minimapFrame([], { width: 200, height: 100 })).toBeNull();
  });
});

describe("cameraViewRect", () => {
  it("今見えている範囲を板の座標で返す", () => {
    expect(
      cameraViewRect({ x: -200, y: 100, zoom: 2 }, { width: 800, height: 600 }),
    ).toEqual({ x: 100, y: -50, width: 400, height: 300 });
  });
});
