import { type Browser, chromium, type Page } from "playwright";
import { afterAll, afterEach, beforeAll, describe, expect, test } from "vitest";
import { boxOf, overlaps } from "./geometry";

// 続きのキャンバスの PRD の札（ADR 0067）。大きくした札でも、中身は札の中を動かさずに全部見え、
// 四隅をつかめて、上の帯のボタンは角のつまみに覆われずに押せる。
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

async function open(width: number, height: number) {
  const context = await browser.newContext({
    viewport: { width, height },
    reducedMotion: "reduce",
  });
  page = await context.newPage();
  page.setDefaultTimeout(5000);
  await page.goto(
    `${origin}/iframe.html?id=room-continuationprd--on-board-inline-resized&viewMode=story`,
  );
  await page.evaluate(() => document.fonts.ready);
  const card = page.getByRole("region", { name: "PRD" });
  // その場で書く文書（最後の節）が出るまで待つ。
  await card.getByRole("heading", { name: "残る問い" }).waitFor();
  return card;
}

describe.each([
  [1280, 800],
  [1024, 768],
])("%i×%i", (width, height) => {
  test("大きくした札の中に動かせる所が無く、最後の節まで札の枠に入る", async () => {
    const card = await open(width, height);
    const scrollable = await card.evaluate((root) =>
      [root, ...root.querySelectorAll<HTMLElement>("*")]
        .filter((element) => {
          const style = getComputedStyle(element);
          return (
            (/auto|scroll/.test(style.overflowY) &&
              element.scrollHeight > element.clientHeight + 1) ||
            (/auto|scroll/.test(style.overflowX) &&
              element.scrollWidth > element.clientWidth + 1)
          );
        })
        .map((element) => element.className),
    );
    expect(scrollable).toEqual([]);
    const frame = await boxOf(card);
    const last = await boxOf(card.getByRole("heading", { name: "残る問い" }));
    expect(last.x).toBeGreaterThanOrEqual(frame.x);
    expect(last.x + last.width).toBeLessThanOrEqual(frame.x + frame.width);
    expect(last.y + last.height).toBeLessThanOrEqual(frame.y + frame.height);
  });

  test("四隅のどれも、角のつまみが一番上にあってつかめる", async () => {
    const card = await open(width, height);
    for (const corner of ["nw", "ne", "sw", "se"]) {
      const handle = card.locator(`[data-prd-card-corner="${corner}"]`);
      await handle.scrollIntoViewIfNeeded();
      const top = await card.evaluate((root, name) => {
        const rect = root.getBoundingClientRect();
        const found = document.elementFromPoint(
          name.endsWith("w") ? rect.left : rect.right,
          name.startsWith("n") ? rect.top : rect.bottom,
        );
        return (
          found
            ?.closest("[data-prd-card-corner]")
            ?.getAttribute("data-prd-card-corner") ?? null
        );
      }, corner);
      expect(top, corner).toBe(corner);
    }
  });

  test("角のつまみは、上の帯の開き方のボタンと見出しに被らない", async () => {
    const card = await open(width, height);
    const controls = [
      card.getByRole("button", { name: "横に並べて開く" }),
      card.getByRole("button", { name: "全画面で開く" }),
    ];
    for (const corner of ["nw", "ne"]) {
      const handle = await boxOf(
        card.locator(`[data-prd-card-corner="${corner}"]`),
      );
      for (const control of controls)
        expect(overlaps(handle, await boxOf(control)), corner).toBe(false);
    }
  });
});
