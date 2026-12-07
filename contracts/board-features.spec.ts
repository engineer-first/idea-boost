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

  it("切った機能は使えない。知らない機能名は受けない", () => {
    expect(isBoardFeatureOn({ pen: false }, "pen")).toBe(false);
    expect(
      BoardFeaturesSchema.safeParse({ pen: true, chat: true }).success,
    ).toBe(false);
  });
});
