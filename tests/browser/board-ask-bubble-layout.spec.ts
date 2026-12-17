import { type Browser, chromium, type Page } from "playwright";
import { afterAll, afterEach, beforeAll, describe, expect, test } from "vitest";
import { boxOf } from "./geometry";

// 「AI に頼む」吹き出しで一度送ると「自分の Claude で実行」が増える。文言の長さが違っても、
// 下段の操作は吹き出しの枠の中に収まる（はみ出すと右下の地図の下に隠れて押せなくなる）。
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

describe.each([
  ["日本語", "placed"],
  ["英語", "placed-english"],
])("送った直後の「AI に頼む」吹き出し（%s）", (_, story) => {
  test("メモ・実行・送信のどれも吹き出しの枠の中に収まる", async () => {
    const context = await browser.newContext({
      viewport: { width: 1280, height: 800 },
      reducedMotion: "reduce",
    });
    page = await context.newPage();
    page.setDefaultTimeout(5000);
    await page.goto(
      `${origin}/iframe.html?id=room-boardaskbubble--${story}&viewMode=story`,
    );
    await page.evaluate(() => document.fonts.ready);
    const bubble = page.getByTestId("board-ask-bubble");
    const frame = await boxOf(bubble);
    const controls = bubble.locator("form").locator("button, a");
    expect(await controls.count()).toBe(3);
    for (const control of await controls.all()) {
      const box = await boxOf(control);
      expect(box.x).toBeGreaterThanOrEqual(frame.x);
      expect(box.x + box.width).toBeLessThanOrEqual(frame.x + frame.width);
      expect(box.y + box.height).toBeLessThanOrEqual(frame.y + frame.height);
    }
  });
});

test("選んだまま続けて置いたカードに、「AI に頼む」吹き出しが重ならない", async () => {
  const context = await browser.newContext({
    viewport: { width: 1280, height: 800 },
    reducedMotion: "reduce",
  });
  page = await context.newPage();
  page.setDefaultTimeout(5000);
  await page.goto(
    `${origin}/iframe.html?id=room-roomboardview--free-board-continuation-ask-placed&viewMode=story`,
  );
  await page.evaluate(() => document.fonts.ready);
  const cards = page.getByTestId("ask-placed-card");
  await cards.first().waitFor();
  expect(await cards.count()).toBe(2);
  const bubble = page.getByTestId("board-ask-bubble");
  for (const card of await cards.all())
    await expect
      .poll(async () => {
        const frame = await boxOf(bubble);
        const box = await boxOf(card);
        return (
          frame.x < box.x + box.width &&
          box.x < frame.x + frame.width &&
          frame.y < box.y + box.height &&
          box.y < frame.y + frame.height
        );
      })
      .toBe(false);
});
