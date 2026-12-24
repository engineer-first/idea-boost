import { type Browser, chromium } from "playwright";
import { afterAll, beforeAll, expect, test } from "vitest";

const origin = process.env.STORYBOOK_TEST_URL ?? "http://127.0.0.1:6006";
let browser: Browser;
beforeAll(async () => {
  browser = await chromium.launch();
});
afterAll(async () => {
  await browser?.close();
});

test.each([
  { name: "PC", width: 1440, height: 800 },
  { name: "低い PC", width: 1280, height: 640 },
  { name: "スマホ縦", width: 402, height: 874 },
])(
  "$name：選んだカードだけが見え、カードも操作も重ならず画面に収まる",
  async ({ width, height }) => {
    const page = await browser.newPage({
      viewport: { width, height },
      reducedMotion: "reduce",
    });
    try {
      await page.goto(
        `${origin}/iframe.html?id=room-decidedcardshow--card&viewMode=story`,
      );
      const next = page.getByRole("button", { name: "次へ" });
      await next.waitFor();
      // Storybook の文字は遅れて届き、届くと幅が変わって「次へ」がずれるので、そろってから測る。
      await page.evaluate(() => document.fonts.ready);
      const boxes = async () => {
        const targets = [
          ...(await page.getByRole("img").all()),
          page.getByRole("group", { name: "シェアするカード" }),
          ...(await page.getByRole("button").all()),
        ];
        return Promise.all(
          targets.map(async (target) => {
            const box = await target.boundingBox();
            if (!box) throw new Error("見えていない部品があります。");
            return box;
          }),
        );
      };
      const expectSeparated = async () => {
        const all = await boxes();
        for (const [index, a] of all.entries()) {
          expect(a.x).toBeGreaterThanOrEqual(0);
          expect(a.y).toBeGreaterThanOrEqual(0);
          expect(a.x + a.width).toBeLessThanOrEqual(width);
          expect(a.y + a.height).toBeLessThanOrEqual(height);
          for (const b of all.slice(index + 1))
            expect(
              a.x + a.width <= b.x ||
                b.x + b.width <= a.x ||
                a.y + a.height <= b.y ||
                b.y + b.height <= a.y,
            ).toBe(true);
        }
      };
      expect(await page.getByRole("img").count()).toBe(1);
      await expectSeparated();
      const before = await next.boundingBox();
      await page.getByText("アイデアも一緒に").click();
      await expect.poll(() => page.getByRole("img").count()).toBe(2);
      await expectSeparated();
      // 選び直しても、押す場所は動かない。
      expect(await next.boundingBox()).toEqual(before);
    } finally {
      await page.close();
    }
  },
);
