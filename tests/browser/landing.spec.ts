import { chromium, type Locator } from "playwright";
import { expect, test } from "vitest";
import { includeMobile } from "./viewports";

const origin = process.env.STORYBOOK_TEST_URL ?? "http://127.0.0.1:6006";
const guestUrl = `${origin}/iframe.html?id=landing-landingview--guest&viewMode=story`;

async function expectInsideViewport(
  link: Locator,
  height: number,
): Promise<void> {
  const box = await link.boundingBox();
  expect(box).not.toBeNull();
  expect(box?.y).toBeGreaterThanOrEqual(0);
  expect((box?.y ?? height) + (box?.height ?? 0)).toBeLessThanOrEqual(height);
}

// 360×360 は場面を縦に並べる形、390×700 はスマホ縦で盤面を旅する形になる。
test.skipIf(!includeMobile).each([
  { width: 360, height: 360, stage: "off" },
  { width: 390, height: 700, stage: "on" },
])(
  "未ログインの$width×$height画面で横溢れせず末尾CTAへスクロール・Tabで到達できる",
  async ({ width, height, stage }) => {
    const browser = await chromium.launch();
    try {
      const page = await browser.newPage({
        viewport: { width, height },
      });
      await page.goto(guestUrl);
      await page.locator(`[data-stage='${stage}']`).waitFor();
      const main = page.getByRole("main");
      const cta = main.locator("footer").getByRole("link").first();
      await cta.waitFor();
      expect(
        await main.evaluate((el) => el.scrollWidth <= el.clientWidth),
      ).toBe(true);
      expect(
        await page.evaluate(() => document.documentElement.scrollWidth),
      ).toBeLessThanOrEqual(width);
      await cta.scrollIntoViewIfNeeded();
      await expectInsideViewport(cta, height);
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
          await expectInsideViewport(cta, height);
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

test("reduced-motionでは、盤面を縦に並べて 5 場面を全部見せ、装飾アニメーションが0件になる", async () => {
  const browser = await chromium.launch();
  try {
    const page = await browser.newPage({ reducedMotion: "reduce" });
    await page.goto(guestUrl);
    const story = page.locator("section[aria-labelledby='landing-steps']");
    for (const title of [
      "困りごとを出す",
      "問いにする",
      "案を広げる",
      "票を見ずに選ぶ",
      "決めて持ち帰る",
    ])
      await expect(
        story.getByRole("heading", { name: title }).boundingBox(),
      ).resolves.not.toBeNull();
    // 旅する形では動きの途中だけ見せる言葉も、縦に並べたときは見せる。
    expect(
      await story
        .getByRole("heading", { level: 2 })
        .evaluate((el) => getComputedStyle(el).opacity),
    ).toBe("1");
    expect(
      await page
        .getByRole("main")
        .evaluate((el) => el.getAnimations({ subtree: true }).length),
    ).toBe(0);
  } finally {
    await browser.close();
  }
});

test("盤面を旅する形でも 5 場面の文は読み上げに残り、Tab で締めのボタンとその先まで進める", async () => {
  const browser = await chromium.launch();
  try {
    const page = await browser.newPage({
      viewport: { width: 1440, height: 900 },
      reducedMotion: "no-preference",
    });
    await page.goto(guestUrl);
    const story = page.locator("section[aria-labelledby='landing-steps']");
    await page.locator("[data-stage='on']").waitFor();
    const snapshot = await story.ariaSnapshot();
    for (const line of [
      "まずは自分だけで、身近な困りごとを書き出す。",
      "選んだ困りごとを「どうしたら〜できる？」に変える。",
      "問いから案を広げる。詰まったらヒントで別の切り口へ。",
      "ほかの人の票を見ずに選び、話して決める。",
      "決めた案を、コピーや保存で次の制作へ持ち帰る。",
    ])
      expect(snapshot).toContain(line);

    // カメラが動く盤面の中のボタンでも、選ぶと画面の中に出て、次の Tab で下の節へ抜けられる。
    const start = page.locator("[data-analytics-cta='start']");
    await start.focus();
    await page.locator("[data-stop='all']").waitFor();
    const box = await start.boundingBox();
    expect(box?.y).toBeGreaterThanOrEqual(0);
    expect((box?.y ?? 900) + (box?.height ?? 0)).toBeLessThanOrEqual(900);
    await page.keyboard.press("Tab");
    expect(await start.evaluate((el) => el === document.activeElement)).toBe(
      false,
    );
    // 戻ると 1 画面目の付箋が見える。
    await page.getByRole("textbox").first().focus();
    await page.locator("[data-stop='hero']").waitFor();
  } finally {
    await browser.close();
  }
});
