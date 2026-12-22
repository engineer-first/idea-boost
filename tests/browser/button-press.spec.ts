import { type Browser, chromium, type Page } from "playwright";
import { afterAll, beforeAll, expect, test } from "vitest";

const origin = process.env.STORYBOOK_TEST_URL ?? "http://127.0.0.1:6006";
let browser: Browser;
beforeAll(async () => {
  browser = await chromium.launch();
});
afterAll(async () => {
  await browser?.close();
});

async function openButtons(reducedMotion: "reduce" | "no-preference") {
  const page = await browser.newPage({
    viewport: { width: 1280, height: 800 },
    reducedMotion,
  });
  await page.goto(`${origin}/iframe.html?id=ui-button--default&viewMode=story`);
  await page.getByRole("button", { name: "保存する" }).waitFor();
  await page.evaluate(() => document.fonts.ready);
  return page;
}

const widthOf = async (page: Page, name: string) => {
  const box = await page.getByRole("button", { name }).boundingBox();
  if (!box) throw new Error(`${name} が描画されていません`);
  return box.width;
};

test("どの大きさのボタンも、上下左右の端から 1px を押して離すとクリックになる", async () => {
  const page = await openButtons("no-preference");
  try {
    const missed: string[] = [];
    const buttons = await page.locator("#storybook-root button:enabled").all();
    expect(buttons.length).toBeGreaterThan(5);
    for (const button of buttons) {
      const name = await button.evaluate((element) => {
        element.addEventListener("click", () => {
          element.dataset.clicks = String(
            Number(element.dataset.clicks ?? 0) + 1,
          );
        });
        return element.textContent || element.getAttribute("aria-label");
      });
      const box = await button.boundingBox();
      if (!box) throw new Error(`${name} が描画されていません`);
      const middle = { x: box.x + box.width / 2, y: box.y + box.height / 2 };
      const edges = {
        左: { x: box.x + 1, y: middle.y },
        右: { x: box.x + box.width - 1, y: middle.y },
        上: { x: middle.x, y: box.y + 1 },
        下: { x: middle.x, y: box.y + box.height - 1 },
      };
      let expected = 0;
      for (const [edge, point] of Object.entries(edges)) {
        await page.mouse.move(point.x, point.y);
        await page.mouse.down();
        // 縮み終えた形で指が外れないかを見る。
        await page.evaluate(
          () => new Promise((done) => requestAnimationFrame(done)),
        );
        await page.mouse.up();
        expected += 1;
        const clicks = Number(await button.getAttribute("data-clicks"));
        if (clicks !== expected) missed.push(`${name}の${edge}`);
        expected = clicks;
        // 戻る途中の形を次の端の計測に混ぜない。
        await button.evaluate((element) => {
          for (const animation of element.getAnimations()) animation.finish();
        });
      }
    }
    expect(missed).toEqual([]);
  } finally {
    await page.close();
  }
});

// 押してから「やめよう」と外へずらして離すのは、取り消しの操作。削除のボタンでも効かないといけない。
test.each(["no-preference", "reduce"] as const)(
  "押したまま外へずらして離すと、どのボタンも実行されず、押している間に画面が横へ広がらない（動き：%s）",
  async (reducedMotion) => {
    const page = await openButtons(reducedMotion);
    try {
      const fired: string[] = [];
      const pageWidth = () =>
        page.evaluate(() => document.documentElement.scrollWidth);
      const restingWidth = await pageWidth();
      for (const button of await page
        .locator("#storybook-root button:enabled")
        .all()) {
        const name = await button.evaluate((element) => {
          element.addEventListener("click", () => {
            element.dataset.clicks = "1";
          });
          return element.textContent || element.getAttribute("aria-label");
        });
        const box = await button.boundingBox();
        if (!box) throw new Error(`${name} が描画されていません`);
        const middle = { x: box.x + box.width / 2, y: box.y + box.height / 2 };
        for (const away of [24, 120, 300]) {
          await page.mouse.move(middle.x, middle.y);
          await page.mouse.down();
          expect(await pageWidth(), `${name}を押している間の幅`).toBe(
            restingWidth,
          );
          await page.mouse.move(middle.x, box.y + box.height + away, {
            steps: 3,
          });
          await page.mouse.up();
          if (await button.getAttribute("data-clicks"))
            fired.push(`${name}を${away}px`);
          await button.evaluate((element) => {
            delete element.dataset.clicks;
          });
        }
      }
      expect(fired).toEqual([]);
    } finally {
      await page.close();
    }
  },
);

test("動きを減らす設定では、押してもボタンの大きさが変わらず、面の見た目だけが変わる", async () => {
  const page = await openButtons("reduce");
  try {
    for (const name of ["保存する", "設定", "参加する"]) {
      const button = page.getByRole("button", { name });
      const before = await widthOf(page, name);
      const shadow = () =>
        button.evaluate((element) => getComputedStyle(element).boxShadow);
      const resting = await shadow();
      await button.hover();
      await page.mouse.down();
      expect(await widthOf(page, name)).toBe(before);
      expect(await shadow()).not.toBe(resting);
      await page.mouse.up();
    }
  } finally {
    await page.close();
  }
});
