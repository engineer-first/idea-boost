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

async function open(
  story: string,
  reducedMotion: "reduce" | "no-preference",
  width = 1280,
) {
  const page = await browser.newPage({
    viewport: { width, height: 800 },
    reducedMotion,
  });
  await page.goto(`${origin}/iframe.html?id=${story}&viewMode=story`);
  await page
    .getByRole("status")
    .or(page.getByRole("heading"))
    .first()
    .waitFor();
  return page;
}

// くり返し動き続けている要素の数。
const loops = (page: Awaited<ReturnType<typeof open>>) =>
  page.evaluate(
    () =>
      document
        .getAnimations()
        .filter(
          (animation) =>
            animation.effect?.getTiming().iterations ===
            Number.POSITIVE_INFINITY,
        ).length,
  );

test("招待の確認中は 3 枚の付箋が動き、動きを減らす設定では止まって文だけで待ちを伝える", async () => {
  const story = "roomlifecycle-inviteloadingview--default";
  const moving = await open(story, "no-preference");
  expect(await loops(moving)).toBe(3);
  await moving.close();
  const still = await open(story, "reduce");
  expect(await loops(still)).toBe(0);
  expect(
    await still
      .getByRole("heading", { name: "招待を確認しています" })
      .isVisible(),
  ).toBe(true);
  await still.close();
});

test("盤面を開く間は文が見えないので、動きを減らす設定でも濃さだけがゆっくり変わる", async () => {
  const page = await open("roomlifecycle-openingboardview--default", "reduce");
  const properties = await page.evaluate(() =>
    document
      .getAnimations()
      .filter(
        (animation) =>
          animation.effect?.getTiming().iterations === Number.POSITIVE_INFINITY,
      )
      .map((animation) => {
        const effect = animation.effect as KeyframeEffect;
        return {
          slow: Number(effect.getTiming().duration) >= 2000,
          moves: effect
            .getKeyframes()
            .some((frame) => "transform" in frame || "translate" in frame),
        };
      }),
  );
  expect(properties).toEqual([{ slow: true, moves: false }]);
  await page.close();
});

test.each(widths(1280, 390))(
  "幅 %i で、見つからない・失敗の画面が横にはみ出さず、押す所が画面の中にある",
  async (width) => {
    for (const [story, name] of [
      ["app-routestatusview--not-found", "トップへ戻る"],
      ["roomlifecycle-invitestatusview--unavailable", "もう一度読み込む"],
      ["roomlifecycle-invitestatusview--not-found", "ホームへ戻る"],
    ]) {
      const page = await open(story, "reduce", width);
      const box = await page.getByRole("link", { name }).boundingBox();
      if (!box) throw new Error(`${name} が見えない`);
      expect(box.height).toBeGreaterThanOrEqual(44);
      expect(box.x).toBeGreaterThanOrEqual(0);
      expect(box.x + box.width).toBeLessThanOrEqual(width);
      expect(box.y + box.height).toBeLessThanOrEqual(800);
      expect(
        await page
          .getByRole("main")
          .evaluate((el) => el.scrollWidth - el.clientWidth),
      ).toBe(0);
      await page.close();
    }
  },
);
