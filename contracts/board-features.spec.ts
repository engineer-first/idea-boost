import { describe, expect, it } from "vitest";
import {
  BoardFeaturesSchema,
  BoardFeaturesStateSchema,
  DEFAULT_BOARD_FEATURES,
  isAutoLayoutOn,
  isBoardFeatureOn,
} from "./board-features";

describe("フリーボードで使う機能", () => {
  // ペン・置き場所を選ぶ・枝はフリーボードでいつも使い、切り替えない（2026-12-12）。
  // pen は前からの形で、古い画面が読めるよう送り続ける（中身は見ない）。
  // 前に残した流れ・古い画面が送る hold・branch は受ける（読まない）。
  it("ペン・置き場所を選ぶ・枝は切り替えない。前の形は受け、知らない機能名は受けない", () => {
    expect(DEFAULT_BOARD_FEATURES).toEqual({ pen: true });
    expect(
      BoardFeaturesSchema.safeParse({ pen: false, hold: false, branch: true })
        .success,
    ).toBe(true);
    expect(
      BoardFeaturesSchema.safeParse({ pen: true, chat: true }).success,
    ).toBe(false);
  });

  it("グループ分けは既定で使い、切ったときだけ切れる", () => {
    expect(isBoardFeatureOn(undefined, "grouping")).toBe(true);
    expect(isBoardFeatureOn({ pen: true }, "grouping")).toBe(true);
    expect(isBoardFeatureOn({ pen: true, grouping: false }, "grouping")).toBe(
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
      BoardFeaturesStateSchema.parse({
        pen: true,
        later: true,
        grouping: false,
      }),
    ).toEqual({ pen: true, grouping: false });
    expect(BoardFeaturesStateSchema.safeParse({ grouping: true }).success).toBe(
      false,
    );
  });
});
