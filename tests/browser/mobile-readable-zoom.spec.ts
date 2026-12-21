import { mkdir } from "node:fs/promises";
import { type Browser, chromium, type Page } from "playwright";
import { afterAll, afterEach, beforeAll, describe, expect, test } from "vitest";
import { includeMobile } from "./viewports";

// スマホ縦の盤面は、付箋が読める倍率から始まる。寄っている間は右下に「全体を表示」を出し、
// 背景（付箋の外）をダブルタップするとそこへ寄り、寄っている間にもう一度で全体を表示する（案 B）。
const origin = process.env.STORYBOOK_TEST_URL ?? "http://127.0.0.1:6006";
const output = "test-results/mobile-readable-zoom";
let browser: Browser;
let page: Page;
beforeAll(async () => {
  await mkdir(output, { recursive: true });
  browser = await chromium.launch();
});
afterAll(async () => {
  await browser?.close();
});
afterEach(async () => {
  await page?.context().close();
});

async function open(width: number, height: number) {
  const context = await browser.newContext({
    viewport: { width, height },
    hasTouch: true,
    isMobile: true,
    reducedMotion: "reduce",
  });
  page = await context.newPage();
  page.setDefaultTimeout(5000);
  await page.goto(
    `${origin}/iframe.html?id=room-roomboardview--move-to-group-on-phone&viewMode=story`,
  );
  await page.getByTestId("note-card").first().waitFor();
  await page.evaluate(() => document.fonts.ready);
  await page.keyboard.press("Escape");
}

// 盤面の付箋のうち、一番広い幅（画面の px）。
function noteWidth(): Promise<number> {
  return page
    .locator("[data-testid='note-card']")
    .evaluateAll((notes) =>
      Math.max(...notes.map((note) => note.getBoundingClientRect().width)),
    );
}

// 付箋や操作の上ではない、盤面の背景の所。
async function backgroundPoint(): Promise<{ x: number; y: number }> {
  const point = await page.evaluate(() => {
    for (let y = window.innerHeight * 0.85; y > 200; y -= 24)
      for (let x = 40; x < window.innerWidth - 40; x += 24) {
        const target = document.elementFromPoint(x, y);
        if (
          target?.closest(".personal-canvas-scroller") &&
          !target.closest("[data-note-id], button, [role='dialog']")
        )
          return { x, y };
      }
    return null;
  });
  if (!point) throw new Error("盤面の背景が見つかりません");
  return point;
}

async function doubleTap(point: { x: number; y: number }) {
  await page.touchscreen.tap(point.x, point.y);
  await page.waitForTimeout(80);
  await page.touchscreen.tap(point.x, point.y);
}

describe.skipIf(!includeMobile).each([
  [390, 844],
  [402, 874],
])("%i×%i", (width, height) => {
  test("読める倍率で始まり、「全体を表示」とダブルタップで全体と寄りを行き来できる", async () => {
    await open(width, height);
    const readable = await noteWidth();
    expect(readable).toBeGreaterThanOrEqual(150);
    await page.screenshot({ path: `${output}/${width}-start.png` });

    await page.getByRole("button", { name: "全体を表示" }).tap();
    await expect.poll(noteWidth).toBeLessThan(readable);
    await expect
      .poll(() => page.getByRole("button", { name: "全体を表示" }).count())
      .toBe(0);
    const whole = await noteWidth();
    await page.screenshot({ path: `${output}/${width}-whole.png` });

    await doubleTap(await backgroundPoint());
    await expect.poll(noteWidth).toBeGreaterThan(whole * 1.5);
    await page.screenshot({ path: `${output}/${width}-double-tap.png` });

    await page.waitForTimeout(500);
    await doubleTap(await backgroundPoint());
    await expect.poll(noteWidth).toBeLessThan(whole + 1);
  });
});
