import { describe, expect, it } from "vitest";
import {
  heroCamera,
  JOURNEY_LAYOUTS,
  journeyCamera,
  LAST_STOP,
} from "./journey-board";

const VIEWS = {
  wide: { width: 1440, height: 900 },
  tall: { width: 390, height: 700 },
} as const;

describe.each(["wide", "tall"] as const)("盤面のカメラ（%s）", (form) => {
  const view = VIEWS[form];

  it("始まりより前は 1 画面目、終わりより後は全体で止まる", () => {
    expect(journeyCamera(form, view, -1)).toEqual(heroCamera(form, view));
    expect(journeyCamera(form, view, Number.NaN)).toEqual(
      heroCamera(form, view),
    );
    expect(journeyCamera(form, view, LAST_STOP + 3)).toEqual(
      journeyCamera(form, view, LAST_STOP),
    );
  });

  it("どの止まり場所でも、見せる区画が画面の中に収まる", () => {
    Object.values(JOURNEY_LAYOUTS[form].stops).forEach((rect, index) => {
      const { zoom, x, y } = journeyCamera(form, view, index + 1);
      expect(rect.x * zoom + x).toBeGreaterThanOrEqual(0);
      expect(rect.y * zoom + y).toBeGreaterThanOrEqual(60);
      expect((rect.x + rect.w) * zoom + x).toBeLessThanOrEqual(view.width);
      expect((rect.y + rect.h) * zoom + y).toBeLessThanOrEqual(view.height);
    });
  });
});
