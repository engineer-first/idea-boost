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
  await page.locator("[data-reaction]").first().waitFor();
}

test.each(
  byViewport(
    { width: 1280, height: 800, story: "crowded", limit: 18 },
    { width: 1024, height: 768, story: "crowded", limit: 18 },
    { width: 390, height: 844, story: "crowded-phone", limit: 10 },
  ),
)(
  "$width × $height : 上限まで埋まって大きくなっても、左 1/3 に収まり、重ならず、操作を遮らない",
  async ({ story, limit, ...viewport }) => {
    const page = await browser.newPage({ viewport, reducedMotion: "reduce" });
    try {
      await open(page, story);
      const boxes = await page
        .locator("[data-reaction] [data-sprite]")
        .evaluateAll((items) =>
          items.map((item) => {
            const { left, right, top, bottom } = item.getBoundingClientRect();
            return { left, right, top, bottom };
          }),
        );
      expect(boxes).toHaveLength(limit);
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
            document.elementFromPoint(x, y)?.closest("[data-reaction]") ===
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
  { reducedMotion: "no-preference", bursts: true },
  { reducedMotion: "reduce", bursts: false },
] as const)(
  "動きの設定が $reducedMotion のとき、上がりきって弾けるしぶきを出すか：$bursts。終わったら残らない",
  async ({ reducedMotion, bursts }) => {
    const page = await browser.newPage({
      viewport: { width: 1280, height: 800 },
      reducedMotion,
    });
    try {
      await page.addInitScript(() => {
        new MutationObserver((records) => {
          for (const { addedNodes } of records)
            for (const node of addedNodes)
              if (
                node instanceof HTMLCanvasElement &&
                node.dataset.particleBurst !== undefined
              )
                document.documentElement.dataset.burst = "true";
        }).observe(document, { childList: true, subtree: true });
      });
      await open(page, "combo");
      const image = page.locator("[data-reaction]").last();
      await image.evaluate(async (element) => {
        await Promise.all(
          element.getAnimations().map((animation) => animation.finished),
        );
      });
      await expect
        .poll(() => page.locator("[data-particle-burst]").count(), {
          timeout: 5_000,
        })
        .toBe(0);
      expect(
        await page.evaluate(() => document.documentElement.dataset.burst),
      ).toBe(bursts ? "true" : undefined);
    } finally {
      await page.close();
    }
  },
);
