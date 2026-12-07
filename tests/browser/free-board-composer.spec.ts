import { type Browser, chromium, type Page } from "playwright";
import { afterAll, afterEach, beforeAll, describe, expect, test } from "vitest";
import { sizes } from "./viewports";

// フリーボードの付箋を書く欄は盤面の下の中央に浮かぶ。どの画面幅でも、左下の道具（拡大縮小・
// 選択ツール）と重ならず、画面の中に収まる。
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

type Box = { x: number; y: number; width: number; height: number };

function overlaps(a: Box, b: Box): boolean {
  return (
    a.x < b.x + b.width &&
    b.x < a.x + a.width &&
    a.y < b.y + b.height &&
    b.y < a.y + a.height
  );
}

describe.each(
  sizes([390, 844], [640, 800], [768, 1024], [1024, 768], [1280, 800]),
)("%i×%i", (width, height) => {
  test("書く欄が左下の道具と重ならず、画面に収まる", async () => {
    const mobile = width < 640;
    const context = await browser.newContext({
      viewport: { width, height },
      hasTouch: mobile,
      isMobile: mobile,
      reducedMotion: "reduce",
    });
    page = await context.newPage();
    page.setDefaultTimeout(5000);
    await page.goto(
      `${origin}/iframe.html?id=room-roomboardview--free-board&viewMode=story`,
    );
    const composer = page.getByTestId("free-board-composer");
    await composer.waitFor();
    const box = await composer.boundingBox();
    if (!box) throw new Error("書く欄が見えない");
    expect(box.x).toBeGreaterThanOrEqual(0);
    expect(box.x + box.width).toBeLessThanOrEqual(width);
    expect(box.y + box.height).toBeLessThanOrEqual(height);
    for (const id of ["canvas-zoom-hud", "canvas-zoom-controls"]) {
      const tools = page.getByTestId(id);
      if (!(await tools.isVisible())) continue;
      const other = await tools.boundingBox();
      if (other) expect(overlaps(box, other), id).toBe(false);
    }
  });
});
