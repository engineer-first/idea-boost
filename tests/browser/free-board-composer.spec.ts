import { type Browser, chromium, type Page } from "playwright";
import { afterAll, afterEach, beforeAll, describe, expect, test } from "vitest";
import { boxOf, overlaps } from "./geometry";
import { sizes } from "./viewports";

// フリーボードの付箋を書く欄と、ペンを選んだときに同じ場所に出るペンの道具は、盤面の下の中央に浮かぶ。
// どの画面幅でも、左下の道具（拡大縮小・選択ツール）と重ならず、画面の中に収まる。
// スマホ縦は道具が選択に固定されペンを出さないので、ペンの道具は確かめない。
const origin = process.env.STORYBOOK_TEST_URL ?? "http://127.0.0.1:6006";
let browser: Browser;
let page: Page;
beforeAll(async () => {
  browser = await chromium.launch();
});
afterAll(async () => {
  await browser?.close();
});
afterEach(async () => {
  await page?.context().close();
});

describe.each(
  sizes([390, 844], [640, 800], [768, 1024], [1024, 768], [1280, 800]),
)("%i×%i", (width, height) => {
  test.each([
    ["書く欄", "free-board", "free-board-composer"],
    ["ペンの道具", "free-board-pen", "pen-tool-options"],
  ])(
    "%sが左下の道具と重ならず、画面に収まる",
    async (_label, story, testId) => {
      const mobile = width < 640;
      if (mobile && testId === "pen-tool-options") return;
      const context = await browser.newContext({
        viewport: { width, height },
        hasTouch: mobile,
        isMobile: mobile,
        reducedMotion: "reduce",
      });
      page = await context.newPage();
      page.setDefaultTimeout(5000);
      await page.goto(
        `${origin}/iframe.html?id=room-roomboardview--${story}&viewMode=story`,
      );
      const box = await boxOf(page.getByTestId(testId));
      expect(box.x).toBeGreaterThanOrEqual(0);
      expect(box.x + box.width).toBeLessThanOrEqual(width);
      expect(box.y + box.height).toBeLessThanOrEqual(height);
      for (const id of ["canvas-zoom-hud", "canvas-zoom-controls"]) {
        const tools = page.getByTestId(id);
        if (!(await tools.isVisible())) continue;
        expect(overlaps(box, await boxOf(tools)), id).toBe(false);
      }
    },
  );
});
