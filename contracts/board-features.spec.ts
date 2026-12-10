import { describe, expect, it } from "vitest";
import {
  BoardFeaturesSchema,
  BoardFeaturesStateSchema,
  DEFAULT_BOARD_FEATURES,
  isAutoLayoutOn,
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

  // マインドマップで作ったルームだけ、付箋を枝の形で自動に並べる。前からあるルームは自由に置くまま。
  it("枝の形で自動に並べるのは、入れたときだけ使う", () => {
    expect(isAutoLayoutOn(undefined)).toBe(false);
    expect(isAutoLayoutOn({ pen: true })).toBe(false);
    expect(isAutoLayoutOn({ pen: true, autoLayout: true })).toBe(true);
    expect(
      BoardFeaturesSchema.safeParse({ pen: true, autoLayout: true }).success,
    ).toBe(true);
  });

  // 後から機能を足しても、それを知らない画面が部屋を読めるよう、サーバーから届く機能は知らない名前を捨てて読む。
  it("サーバーから届く機能は、知らない名前を捨てて読む", () => {
    expect(
      BoardFeaturesStateSchema.parse({ pen: true, later: true, hold: false }),
    ).toEqual({ pen: true, hold: false });
    expect(BoardFeaturesStateSchema.safeParse({ hold: true }).success).toBe(
      false,
    );
  });
});
