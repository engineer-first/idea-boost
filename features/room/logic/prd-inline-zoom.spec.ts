import { describe, expect, it } from "vitest";
import { PRD_CARD_MIN_WIDTH } from "@/contracts/canvas-continuation";
import { DEFAULT_CANVAS_ZOOM } from "./canvas-camera";
import { PRD_INLINE_MIN_ZOOM, prdInlineReadable } from "./prd-inline-zoom";

describe("prdInlineReadable", () => {
  // 幅を変えていない札は 1.4 倍で出す（prd-card-size）。そのぶん盤面を小さく見ていても書ける。
  it("幅を変えていない札は、札の文字の倍率が下限以上のときだけその場で書ける", () => {
    expect(prdInlineReadable(PRD_INLINE_MIN_ZOOM / 1.4, undefined)).toBe(true);
    expect(prdInlineReadable(PRD_INLINE_MIN_ZOOM / 1.4 - 0.01, undefined)).toBe(
      false,
    );
  });

  it("大きくした札は、そのぶん盤面を小さく見ていてもその場で書ける", () => {
    expect(prdInlineReadable(0.4, 720)).toBe(true);
    expect(prdInlineReadable(0.3, 720)).toBe(false);
  });

  it("いちばん小さくした札も、盤面を表示の 100%（開いたときの倍率）で見ていればその場で書ける", () => {
    expect(prdInlineReadable(DEFAULT_CANVAS_ZOOM, PRD_CARD_MIN_WIDTH)).toBe(
      true,
    );
  });
});
