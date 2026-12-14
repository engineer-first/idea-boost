import { describe, expect, it } from "vitest";
import {
  BOARD_EXPORT_PADDING,
  boardExportBounds,
  PDF_MAX_PIXELS,
  PNG_MAX_PIXELS,
  PNG_MAX_SIDE,
  planPdfExport,
  planPngExport,
  removeXmlInvalidCharacters,
} from "./board-export-plan";

describe("boardExportBounds", () => {
  it("盤面に置いた物の外接矩形に、まわりの余白を足して返す", () => {
    expect(
      boardExportBounds([
        { x: 100, y: 50, width: 200, height: 100 },
        { x: -40, y: 300, width: 60, height: 20 },
      ]),
    ).toEqual({
      x: -40 - BOARD_EXPORT_PADDING,
      y: 50 - BOARD_EXPORT_PADDING,
      width: 340 + BOARD_EXPORT_PADDING * 2,
      height: 270 + BOARD_EXPORT_PADDING * 2,
    });
  });

  it("大きさのない物は数えず、何も無ければ null を返す", () => {
    expect(boardExportBounds([{ x: 5, y: 5, width: 0, height: 0 }])).toBe(null);
    expect(boardExportBounds([])).toBe(null);
  });
});

describe("planPngExport", () => {
  it("小さい盤面は 2 倍の解像度で 1 枚にする", () => {
    expect(planPngExport({ width: 1000, height: 800 }).scale).toBe(2);
  });

  it("大きい盤面は画素の上限と 1 辺の上限に収まるまで倍率を下げる", () => {
    const wide = planPngExport({ width: 20_000, height: 1_000 });
    expect(20_000 * wide.scale).toBeLessThanOrEqual(PNG_MAX_SIDE);
    const big = planPngExport({ width: 6_000, height: 5_000 });
    expect(6_000 * 5_000 * big.scale ** 2).toBeLessThanOrEqual(PNG_MAX_PIXELS);
    expect(big.scale).toBeGreaterThan(0.5);
  });
});

describe("planPdfExport", () => {
  it("盤面全体を、重ならず隙間のない区画に分けて覆う", () => {
    const plan = planPdfExport({ width: 5_000, height: 3_000 });
    expect(plan.scale).toBe(2);
    expect(plan.tiles.length).toBeGreaterThan(1);
    const area = plan.tiles.reduce(
      (sum, tile) => sum + tile.width * tile.height,
      0,
    );
    expect(area).toBe(5_000 * 3_000);
    for (const tile of plan.tiles) {
      expect(tile.x + tile.width).toBeLessThanOrEqual(5_000);
      expect(tile.y + tile.height).toBeLessThanOrEqual(3_000);
      // 継ぎ目を隠すために右と下へ 2 足して描いても、iOS のキャンバスの上限（4,096 四方）に収まる。
      expect(
        Math.round((tile.width + 2) * plan.scale) *
          Math.round((tile.height + 2) * plan.scale),
      ).toBeLessThanOrEqual(4_096 * 4_096);
    }
  });

  it("画像 1 枚に収まらない大きい盤面も、文字が読める倍率を保つ", () => {
    const plan = planPdfExport({ width: 12_000, height: 9_000 });
    expect(12_000 * 9_000 * plan.scale ** 2).toBeLessThanOrEqual(
      PDF_MAX_PIXELS,
    );
    expect(plan.scale).toBeGreaterThanOrEqual(1);
  });

  it("用紙は 1 ページで、PDF の 1 辺の上限を超えない", () => {
    const small = planPdfExport({ width: 1_000, height: 500 });
    expect(small.page).toEqual({ width: 750, height: 375 });
    const huge = planPdfExport({ width: 40_000, height: 10_000 });
    expect(huge.page.width).toBeLessThanOrEqual(14_400);
    expect(huge.page.width / huge.page.height).toBeCloseTo(4);
  });
});

describe("removeXmlInvalidCharacters", () => {
  it("付箋の本文に混ざった垂直タブなど XML で使えない文字を除き、改行とタブは残す", () => {
    expect(removeXmlInvalidCharacters("<p>上\v下\u0001\n右\t左</p>")).toBe(
      "<p>上下\n右\t左</p>",
    );
  });
});
