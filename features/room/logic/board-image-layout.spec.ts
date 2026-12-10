import { describe, expect, it } from "vitest";
import { buildBoardImage } from "@/contracts/board-image.fixture";
import {
  arrangeBoardImagesInRow,
  boardImageDisplaySize,
  placeBoardImages,
} from "./board-image-layout";

describe("boardImageDisplaySize", () => {
  it("長い辺を板の上の決まった大きさにそろえ、縦横の比を保つ", () => {
    expect(boardImageDisplaySize(1600, 800)).toEqual({
      width: 480,
      height: 240,
    });
    expect(boardImageDisplaySize(390, 844)).toEqual({
      width: 222,
      height: 480,
    });
  });
  it("細すぎる画像も小さくなりすぎない", () => {
    expect(boardImageDisplaySize(4000, 10).height).toBeGreaterThanOrEqual(40);
  });
});

describe("placeBoardImages", () => {
  const area = { x: 0, y: 0, width: 1200, height: 800 };
  it("見えている所の中の、付箋や画面と重ならない所へ順に置く", () => {
    const obstacles = [{ x: 0, y: 0, width: 1200, height: 300 }];
    const placed = placeBoardImages(
      [
        { width: 300, height: 200 },
        { width: 300, height: 200 },
      ],
      area,
      obstacles,
    );
    expect(placed).toHaveLength(2);
    for (const rect of placed) {
      expect(rect.y).toBeGreaterThanOrEqual(300);
      expect(rect.x + 300).toBeLessThanOrEqual(1200);
      expect(rect.y + 200).toBeLessThanOrEqual(800);
    }
    const [a, b] = placed;
    expect(a.x + 300 <= b.x || b.x + 300 <= a.x || a.y + 200 <= b.y).toBe(true);
  });
  it("空きが無ければ見えている所の中に重ねて置く", () => {
    const [rect] = placeBoardImages([{ width: 300, height: 200 }], area, [
      area,
    ]);
    expect(rect.x).toBeGreaterThanOrEqual(0);
    expect(rect.y).toBeGreaterThanOrEqual(0);
    expect(rect.x + 300).toBeLessThanOrEqual(1200);
  });
});

describe("arrangeBoardImagesInRow", () => {
  it("左から順に、いちばん左の画面と同じ高さ・同じ間で横に並べる", () => {
    const left = buildBoardImage({ x: 0, y: 50, width: 200, height: 100 });
    const right = buildBoardImage({
      id: "72222222-2222-4222-8222-222222222222",
      x: 900,
      y: 400,
      width: 300,
      height: 300,
    });
    const middle = buildBoardImage({
      id: "73333333-3333-4333-8333-333333333333",
      x: 500,
      y: -20,
      width: 100,
      height: 200,
    });
    expect(arrangeBoardImagesInRow([right, left, middle])).toEqual([
      { imageId: left.id, x: 0, y: 50, width: 200, height: 100 },
      { imageId: middle.id, x: 232, y: 50, width: 50, height: 100 },
      { imageId: right.id, x: 314, y: 50, width: 100, height: 100 },
    ]);
  });

  it("並べた列が決めた札・付箋・ほかの画面に重なるなら、重ならない所まで下へずらす", () => {
    const left = buildBoardImage({ x: 0, y: 0, width: 200, height: 100 });
    const right = buildBoardImage({
      id: "72222222-2222-4222-8222-222222222222",
      x: 600,
      y: 0,
      width: 200,
      height: 100,
    });
    // 並べた列の 2 枚目が入る所に、決めた札がある。
    const card = { x: 220, y: -40, width: 160, height: 200 };
    const row = arrangeBoardImagesInRow([left, right], [card]);
    const rowBottom = Math.max(...row.map((p) => p.y + p.height));
    const rowTop = Math.min(...row.map((p) => p.y));
    expect(rowTop).toBeGreaterThanOrEqual(card.y + card.height);
    expect(rowBottom).toBeGreaterThan(rowTop);
    expect(row.map((p) => p.x)).toEqual([0, 232]);
  });

  it("並べる画面そのものは、避ける物に数えない", () => {
    const left = buildBoardImage({ x: 0, y: 50, width: 200, height: 100 });
    const right = buildBoardImage({
      id: "72222222-2222-4222-8222-222222222222",
      x: 300,
      y: 50,
      width: 200,
      height: 100,
    });
    expect(
      arrangeBoardImagesInRow([left, right], [left, right]).map((p) => p.y),
    ).toEqual([50, 50]);
  });
});
