import { type Browser, chromium } from "playwright";
import { afterAll, beforeAll, expect, test } from "vitest";
import { widths } from "./viewports";

const origin = process.env.STORYBOOK_TEST_URL ?? "http://127.0.0.1:6006";
let browser: Browser;
beforeAll(async () => {
  browser = await chromium.launch();
});
afterAll(async () => {
  await browser?.close();
});

// 盤面から成果の盤面へ移る間の待ちの画面は、上の帯ごと画面いっぱいを覆い、
// 移る前後の盤面と違う形の画面（帯つきの白いページ）を挟まない。
test.each(widths(1280, 390))(
  "幅%dで、成果の盤面を開く間の待ちの画面が上の帯ごと画面を覆う",
  async (width) => {
    const page = await browser.newPage({ viewport: { width, height: 800 } });
    try {
      await page.goto(
        `${origin}/iframe.html?id=roomlifecycle-openingboardview--over-app-header&viewMode=story`,
      );
      const status = page.getByRole("status");
      await status.waitFor();
      const covered = await page.evaluate(() => {
        const header = document.querySelector(
          '[data-testid="story-app-header"]',
        );
        const status = document.querySelector('[role="status"]');
        const cover = status?.parentElement;
        if (!header || !cover) return null;
        const rect = cover.getBoundingClientRect();
        const top = document.elementFromPoint(window.innerWidth / 2, 10);
        return {
          headerHidden: !header.contains(top),
          fills:
            rect.left <= 0 &&
            rect.top <= 0 &&
            rect.right >= window.innerWidth &&
            rect.bottom >= window.innerHeight,
        };
      });
      expect(covered).toEqual({ headerHidden: true, fills: true });
    } finally {
      await page.close();
    }
  },
);
