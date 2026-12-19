import { type Browser, chromium, type Page } from "playwright";
import { afterAll, beforeAll, expect, test } from "vitest";
import { byViewport } from "./viewports";

const origin = process.env.STORYBOOK_TEST_URL ?? "http://127.0.0.1:6006";
let browser: Browser;

beforeAll(async () => {
  browser = await chromium.launch();
});
afterAll(async () => {
  await browser?.close();
});

async function open(page: Page, story: string): Promise<void> {
  await page.goto(
    `${origin}/iframe.html?id=room-sharingreactiondisplay--${story}&viewMode=story`,
  );
  await page.getByTestId("reaction-label").first().waitFor();
}

test.each(
  byViewport(
    { width: 1280, height: 800 },
    { width: 1024, height: 768 },
    { width: 390, height: 844 },
  ),
)(
  "$width × $height : 全種類が最大まで育っても、左 1/3 に収まり、隣と重ならず、操作を遮らない",
  async (viewport) => {
    const page = await browser.newPage({ viewport, reducedMotion: "reduce" });
    try {
      await open(page, "all-grown");
      const boxes = await page
        .locator("[data-slot-index]")
        .evaluateAll((items) =>
          items.map((item) => {
            const rects = [
              item.querySelector("[data-sprite]"),
              item.querySelector("[data-testid='reaction-label']"),
            ].map((part) => (part as Element).getBoundingClientRect());
            return {
              left: Math.min(...rects.map((rect) => rect.left)),
              right: Math.max(...rects.map((rect) => rect.right)),
              top: Math.min(...rects.map((rect) => rect.top)),
              bottom: Math.max(...rects.map((rect) => rect.bottom)),
            };
          }),
        );
      expect(boxes).toHaveLength(6);
      for (const [index, box] of boxes.entries()) {
        expect(box.left, `${index} の左端`).toBeGreaterThanOrEqual(0);
        expect(box.right, `${index} の右端`).toBeLessThanOrEqual(
          viewport.width / 3 + 1,
        );
        expect(box.top, `${index} の上端`).toBeGreaterThanOrEqual(0);
        for (const [other, next] of boxes.entries()) {
          if (other <= index) continue;
          const apart =
            box.right <= next.left + 1 ||
            next.right <= box.left + 1 ||
            box.bottom <= next.top + 1 ||
            next.bottom <= box.top + 1;
          expect(apart, `${index} と ${other}`).toBe(true);
        }
        const hit = await page.evaluate(
          ([x, y]) =>
            document.elementFromPoint(x, y)?.closest("[data-slot-index]") ===
            null,
          [(box.left + box.right) / 2, (box.top + box.bottom) / 2] as const,
        );
        expect(hit, `${index} の下を押せる`).toBe(true);
      }
    } finally {
      await page.close();
    }
  },
);

test.each([
  { reducedMotion: "no-preference", canvases: 1 },
  { reducedMotion: "reduce", canvases: 0 },
] as const)(
  "動きの設定が $reducedMotion のとき、重ねた瞬間のしぶきの canvas は $canvases 枚で、終わったら残らない",
  async ({ reducedMotion, canvases }) => {
    const page = await browser.newPage({
      viewport: { width: 1280, height: 800 },
      reducedMotion,
    });
    try {
      await open(page, "growing");
      await page.getByRole("button", { name: "重ねる" }).click();
      expect(await page.locator("[data-particle-burst]").count()).toBe(
        canvases,
      );
      await expect
        .poll(() => page.locator("[data-particle-burst]").count(), {
          timeout: 5_000,
        })
        .toBe(0);
      expect(await page.getByTestId("reaction-label").textContent()).toContain(
        "×2",
      );
    } finally {
      await page.close();
    }
  },
);
