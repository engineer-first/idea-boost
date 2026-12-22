import { afterEach, expect, it, vi } from "vitest";
import { restingRect } from "./resting-rect";

afterEach(() => vi.restoreAllMocks());

function card(rect: DOMRect, scale: string, transformOrigin: string) {
  const element = document.createElement("div");
  element.getBoundingClientRect = () => rect;
  Object.defineProperty(element, "offsetWidth", { value: 200 });
  Object.defineProperty(element, "offsetHeight", { value: 100 });
  vi.spyOn(window, "getComputedStyle").mockReturnValue({
    scale,
    transformOrigin,
  } as CSSStyleDeclaration);
  return element;
}

it("沈んでいる間も、押した点を軸に元の大きさの箱を返す", () => {
  // 盤面の倍率 0.5。元は (300, 400) の 100x50 で、左上から 25%・20% の点を軸に 98% へ沈んでいる。
  const pressed = new DOMRect(300.5, 400.2, 98, 49);
  const rect = restingRect(card(pressed, "0.98", "50px 20px"));
  expect(rect.left).toBeCloseTo(300);
  expect(rect.top).toBeCloseTo(400);
  expect(rect.width).toBeCloseTo(100);
  expect(rect.height).toBeCloseTo(50);
});

it("大きさを変えていなければ、画面の箱をそのまま返す", () => {
  const rect = new DOMRect(10, 20, 200, 100);
  expect(restingRect(card(rect, "none", "100px 50px"))).toBe(rect);
});
