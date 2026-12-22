// 確認ダイアログの 2 つのボタン。文字が枠から切れず、入りきるときは横、入りきらないときだけ縦に積む。
import { type Browser, chromium } from "playwright";
import { afterAll, beforeAll, expect, test } from "vitest";
import { byViewport } from "./viewports";

const origin = process.env.STORYBOOK_TEST_URL ?? "http://127.0.0.1:6006";
let browser: Browser;
beforeAll(async () => {
  browser = await chromium.launch();
});
afterAll(async () => {
  await browser.close();
});

const cases = byViewport(
  { width: 390, story: "long-action", stacked: true },
  { width: 402, story: "long-action", stacked: true },
  { width: 1280, story: "long-action", stacked: false },
  { width: 390, story: "default", stacked: false },
  { width: 1280, story: "default", stacked: false },
).flatMap((entry) =>
  ["確認を開く", "狭い確認を開く"].map((opener) => ({ ...entry, opener })),
);

test.each(cases)(
  "幅 $width の $story（$opener）で、ボタンの文字が切れない。縦に積む：$stacked",
  async ({ width, story, stacked, opener }) => {
    const page = await browser.newPage({
      viewport: { width, height: 844 },
      reducedMotion: "reduce",
    });
    try {
      await page.goto(
        `${origin}/iframe.html?id=ui-dialog--${story}&viewMode=story`,
      );
      await page.getByRole("button", { name: opener, exact: true }).click();
      const dialog = page.getByRole("alertdialog");
      await dialog.waitFor();
      await page.evaluate(() => document.fonts.ready);
      const [cancel, action] = await dialog
        .getByRole("button")
        .evaluateAll((buttons) =>
          buttons.map((button) => {
            const box = button.getBoundingClientRect();
            const text = document.createRange();
            text.selectNodeContents(button);
            const { left, right } = text.getBoundingClientRect();
            return {
              top: box.top,
              width: Math.round(box.width),
              // 文字の両脇に残る余白。
              room: Math.min(left - box.left, box.right - right),
            };
          }),
        );
      expect(cancel.room).toBeGreaterThanOrEqual(8);
      expect(action.room).toBeGreaterThanOrEqual(8);
      // 積んでも並べても、2 つは同じ幅。積んだときは主ボタンが上。
      expect(action.width).toBe(cancel.width);
      if (stacked) expect(action.top).toBeLessThan(cancel.top);
      else expect(action.top).toBe(cancel.top);
    } finally {
      await page.close();
    }
  },
);
