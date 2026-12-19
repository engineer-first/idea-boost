import { chromium } from "playwright";
import { expect, test } from "vitest";
import { includeMobile } from "./viewports";

const origin = process.env.STORYBOOK_TEST_URL ?? "http://127.0.0.1:6006";
const url = `${origin}/iframe.html?id=landing-videowelcomeview--default&viewMode=story`;

// 動画の概要欄から来る人はスマホが多い。スクロールせずに 2 つの入口まで見えることを守る。
const viewports = [
  { width: 1440, height: 900 },
  ...(includeMobile
    ? [
        { width: 390, height: 664 },
        { width: 360, height: 600 },
      ]
    : []),
];

test.each(viewports)(
  "$width×$height で、スクロールせずに「今すぐ試す」と「1人でデモを見る」まで見える",
  async (viewport) => {
    const browser = await chromium.launch();
    try {
      const page = await browser.newPage({ viewport });
      await page.goto(url);
      for (const name of ["今すぐ試す", "1人でデモを見る"]) {
        const link = page.getByRole("link", { name });
        await link.waitFor();
        const box = await link.boundingBox();
        expect(box?.x).toBeGreaterThanOrEqual(0);
        expect((box?.x ?? Infinity) + (box?.width ?? 0)).toBeLessThanOrEqual(
          viewport.width,
        );
        expect((box?.y ?? Infinity) + (box?.height ?? 0)).toBeLessThanOrEqual(
          viewport.height,
        );
        expect(box?.height).toBeGreaterThanOrEqual(44);
      }
      const main = page.getByRole("main");
      expect(
        await main.evaluate((el) => el.scrollWidth <= el.clientWidth),
      ).toBe(true);
    } finally {
      await browser.close();
    }
  },
);
