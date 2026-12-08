import { describe, expect, it } from "vitest";
import {
  BoardFeaturesSchema,
  DEFAULT_BOARD_FEATURES,
  isBoardFeatureOn,
} from "./board-features";

describe("フリーボードで使う機能", () => {
  it("既定ではペンを使える", () => {
    expect(DEFAULT_BOARD_FEATURES).toEqual({ pen: true });
    expect(isBoardFeatureOn(undefined, "pen")).toBe(true);
  });

  // 書いた付箋をいったん手元に置き、触れば人が置き、触らなければアプリが置く。既定で使う。
  // ペンしか知らない古い画面に合わせ、無いときは使う。
  it("書いた付箋を手元に置く動きは、既定で使い、切ったときだけ切れる", () => {
    expect(isBoardFeatureOn(undefined, "hold")).toBe(true);
    expect(isBoardFeatureOn({ pen: true }, "hold")).toBe(true);
    expect(isBoardFeatureOn({ pen: true, hold: false }, "hold")).toBe(false);
    expect(BoardFeaturesSchema.safeParse({ pen: true }).success).toBe(true);
  });

  it("切った機能は使えない。知らない機能名は受けない", () => {
    expect(isBoardFeatureOn({ pen: false }, "pen")).toBe(false);
    expect(
      BoardFeaturesSchema.safeParse({ pen: true, chat: true }).success,
    ).toBe(false);
  });

  it("枝の道具は、既定で使い、切ったときだけ切れる", () => {
    expect(isBoardFeatureOn(undefined, "branch")).toBe(true);
    expect(isBoardFeatureOn({ pen: true }, "branch")).toBe(true);
    expect(isBoardFeatureOn({ pen: true, branch: false }, "branch")).toBe(
      false,
    );
  });
});
