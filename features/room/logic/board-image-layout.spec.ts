import { describe, expect, it } from "vitest";
import { buildBoardImage } from "@/contracts/board-image.fixture";
import {
  arrangeBoardImagesInRow,
  boardImageDisplaySize,
  htmlScreenDisplaySize,
  htmlScreenViewport,
  placeBoardImageRow,
  placeBoardImages,
  viewportOfHtmlCard,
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

describe("htmlScreenViewport", () => {
  it("焼き固めて head に入った CSS では決めず、焼き固める前と同じ大きさにする", () => {
    const body =
      '<body><main class="mx-auto max-w-[960px] grid lg:grid-cols-3"><div class="max-w-md">本文</div></main></body>';
    const baked = `<!DOCTYPE html><html><head><style>.max-w-\\[960px\\]{max-width:960px}.max-w-md{max-width:28rem}</style></head>${body}</html>`;
    expect(htmlScreenViewport(baked)).toEqual(
      htmlScreenViewport(`<html><head></head>${body}</html>`),
    );
    expect(htmlScreenViewport(baked).width).toBe(1280);
  });
  it("Stitch のスマホの画面は、幅 390 と Stitch が書いた高さで描く", () => {
    const html =
      '<body><div class="min-h-[884px] max-w-md mx-auto" data-stitch-vh="min-h-[884px]===min-h-screen"></div></body>';
    expect(htmlScreenViewport(html)).toEqual({ width: 390, height: 884 });
  });
  it("広い画面向けの書き方（lg: などの幅の切り替え）があり、狭い枠に収めていなければ PC の幅で描く", () => {
    const html =
      '<body><div class="min-h-[1024px]" data-stitch-vh="min-h-[1024px]===min-h-screen"><main class="grid lg:grid-cols-3"></main></div></body>';
    expect(htmlScreenViewport(html)).toEqual({ width: 1280, height: 1024 });
  });
  it("閉じない < の繰り返しでも、すぐに返す", () => {
    const started = performance.now();
    htmlScreenViewport("<".repeat(400_000));
    expect(performance.now() - started).toBeLessThan(500);
  });
  it("手がかりが無ければスマホの大きさにする", () => {
    expect(htmlScreenViewport("<body><h1>x</h1></body>")).toEqual({
      width: 390,
      height: 884,
    });
  });
});

describe("htmlScreenDisplaySize と viewportOfHtmlCard", () => {
  it("板の上では縦横の比を保って置き、置いた大きさから描く幅を戻せる", () => {
    const phone = htmlScreenDisplaySize({ width: 390, height: 884 });
    expect(phone.height).toBe(640);
    expect(viewportOfHtmlCard(phone).width).toBe(390);
    const desk = htmlScreenDisplaySize({ width: 1280, height: 1024 });
    expect(desk.width).toBe(640);
    expect(viewportOfHtmlCard(desk).width).toBe(1280);
  });
});

describe("placeBoardImageRow", () => {
  const area = { x: 0, y: 0, width: 2000, height: 1200 };
  it("貼った画面は、見えている所の真ん中に横 1 列で並べる", () => {
    const rects = placeBoardImageRow(
      [
        { width: 200, height: 400 },
        { width: 200, height: 400 },
      ],
      area,
      [],
    );
    expect(rects).toHaveLength(2);
    const [a, b] = rects;
    expect(a?.y).toBe(b?.y);
    expect((b?.x ?? 0) - (a?.x ?? 0)).toBe(232);
    // 列の真ん中が、見えている所の真ん中に来る。
    expect((a?.x ?? 0) + 432 / 2).toBe(1000);
    expect((a?.y ?? 0) + 200).toBe(600);
  });
  it("真ん中がふさがっていれば、重ならない所に列ごと置く", () => {
    const rects = placeBoardImageRow([{ width: 200, height: 400 }], area, [
      { x: 700, y: 300, width: 600, height: 600 },
    ]);
    const [a] = rects;
    expect(a).toBeDefined();
    const hit =
      (a?.x ?? 0) < 1300 &&
      (a?.x ?? 0) + 200 > 700 &&
      (a?.y ?? 0) < 900 &&
      (a?.y ?? 0) + 400 > 300;
    expect(hit).toBe(false);
  });
  it("見えている所に空きが無ければ、重ならない所まで列ごと下へずらす", () => {
    const wide = Array.from({ length: 6 }, () => ({ width: 300, height: 600 }));
    const taken = { x: 0, y: 0, width: 2000, height: 1200 };
    const rects = placeBoardImageRow(wide, area, [taken]);
    for (const rect of rects) expect(rect.y).toBeGreaterThanOrEqual(1200);
  });
});
