import { chromium, type Locator } from "playwright";
import { expect, test } from "vitest";
import { includeMobile } from "./viewports";

const origin = process.env.STORYBOOK_TEST_URL ?? "http://127.0.0.1:6006";
const guestUrl = `${origin}/iframe.html?id=landing-landingview--guest&viewMode=story`;

async function expectInsideViewport(link: Locator): Promise<void> {
  const box = await link.boundingBox();
  expect(box).not.toBeNull();
  expect(box?.y).toBeGreaterThanOrEqual(0);
  expect((box?.y ?? 360) + (box?.height ?? 0)).toBeLessThanOrEqual(360);
}

test.skipIf(!includeMobile)(
  "未ログインの360×360画面で横溢れせず末尾CTAへスクロール・Tabで到達できる",
  async () => {
    const browser = await chromium.launch();
    try {
      const page = await browser.newPage({
        viewport: { width: 360, height: 360 },
      });
      await page.goto(guestUrl);
      const main = page.getByRole("main");
      const cta = main.locator("footer").getByRole("link").first();
      await cta.waitFor();
      expect(
        await main.evaluate((el) => el.scrollWidth <= el.clientWidth),
      ).toBe(true);
      expect(
        await page.evaluate(() => document.documentElement.scrollWidth),
      ).toBeLessThanOrEqual(360);
      await cta.scrollIntoViewIfNeeded();
      await expectInsideViewport(cta);
      await main.evaluate((el) => {
        el.scrollTop = 0;
      });
      await main.getByRole("link").first().focus();
      const tabLimit =
        (await main
          .locator(
            'a[href], button, summary, input, select, textarea, [tabindex="0"]',
          )
          .count()) + 2;
      let reached = false;
      for (let i = 0; i < tabLimit; i++) {
        if (await cta.evaluate((el) => el === document.activeElement)) {
          reached = true;
          await expectInsideViewport(cta);
          break;
        }
        await page.keyboard.press("Tab");
      }
      expect(reached).toBe(true);
    } finally {
      await browser.close();
    }
  },
);

test("reduced-motionではヒーローと流れの場面の装飾アニメーションが0件になる", async () => {
  const browser = await chromium.launch();
  try {
    const page = await browser.newPage({ reducedMotion: "reduce" });
    await page.goto(guestUrl);
    const decoration = page.getByTestId("landing-hero-board");
    await decoration.waitFor();
    expect(await page.getByTestId("landing-flow-art").count()).toBe(5);
    expect(
      await page
        .getByRole("main")
        .evaluate((el) => el.getAnimations({ subtree: true }).length),
    ).toBe(0);
  } finally {
    await browser.close();
  }
});

test("広い画面で留まるボードになっても、5 場面の文はどれも読み上げに残る", async () => {
  const browser = await chromium.launch();
  try {
    const page = await browser.newPage({
      viewport: { width: 1440, height: 900 },
      reducedMotion: "no-preference",
    });
    await page.goto(guestUrl);
    const story = page.locator("section[aria-labelledby='landing-steps']");
    await expect.poll(() => story.getAttribute("data-stage")).toBe("on");
    // 場面の切り替え（消える側は 0.36 秒後に隠す）が落ち着いてから読む
    await page.waitForTimeout(1000);
    const snapshot = await story.ariaSnapshot();
    for (const line of [
      "まずは自分だけで、身近な困りごとを書き出す。",
      "選んだ困りごとを「どうしたら〜できる？」に変える。",
      "問いから案を広げる。詰まったらヒントで別の切り口へ。",
      "ほかの人の票を見ずに選び、話して決める。",
      "決めた案を、コピーや保存で次の制作へ持ち帰る。",
    ])
      expect(snapshot).toContain(line);
  } finally {
    await browser.close();
  }
});
