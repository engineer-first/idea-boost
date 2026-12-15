import { type Browser, chromium } from "playwright";
import { afterAll, beforeAll, expect, it } from "vitest";
import { sizes } from "./viewports";

const origin = process.env.STORYBOOK_TEST_URL ?? "http://127.0.0.1:6006";
const story = `${origin}/iframe.html?id=room-roomboardview--ready-to-decide&viewMode=story`;

// 決定するモードの手がかりは、案 E（はんこのカーソル）。マウスではカーソルが小さなはんこになって
// ポインターに付いて動き、タブレットの指では 1 回目のタップではんこを置き、2 回目で決める。
let browser: Browser;
beforeAll(async () => {
  browser = await chromium.launch();
});
afterAll(async () => {
  await browser.close();
});

it.each(sizes([1280, 720]))(
  "%ix%ipxのマウスでは、候補に重ねるとカーソルがはんこになってポインターに付いて動く",
  async (width, height) => {
    const page = await browser.newPage({ viewport: { width, height } });
    try {
      await page.goto(story);
      await page.getByText("決定するモード", { exact: true }).waitFor();
      await page.evaluate(() => document.fonts.ready);
      const target = page.locator("[data-adopt-target]").first();
      const box = await target.boundingBox();
      if (!box) throw new Error("候補が見つかりません");
      const stamp = page.getByTestId("decide-stamp-cursor");
      const markCenter = async () => {
        const mark = await stamp
          .locator(".decide-stamp-cursor-mark")
          .boundingBox();
        if (!mark) throw new Error("はんこが見つかりません");
        return { x: mark.x + mark.width / 2, y: mark.y + mark.height / 2 };
      };

      await page.mouse.move(box.x + 50, box.y + 40);
      // 外枠は位置だけを持つ大きさ 0 の箱なので、はんこの本体が見えるのを待つ。
      await stamp.locator(".decide-stamp-cursor-mark").waitFor();
      // はんこの横に押し方のヒント（「クリックで決定」など）は出さない。
      expect(await stamp.textContent()).toBe("決定");
      expect(await page.getByText("押してください").count()).toBe(0);
      expect(
        await target.evaluate((element) => getComputedStyle(element).cursor),
      ).toBe("none");
      const first = await markCenter();
      expect(Math.abs(first.x - (box.x + 50))).toBeLessThan(3);
      expect(Math.abs(first.y - (box.y + 40))).toBeLessThan(3);

      await page.mouse.move(box.x + 140, box.y + 90, { steps: 4 });
      const moved = await markCenter();
      expect(Math.abs(moved.x - (box.x + 140))).toBeLessThan(3);
      expect(Math.abs(moved.y - (box.y + 90))).toBeLessThan(3);

      await page.mouse.click(box.x + 140, box.y + 90);
      await page
        .getByText("決定するモード", { exact: true })
        .waitFor({ state: "detached" });
    } finally {
      await page.close();
    }
  },
);

it.each(sizes([820, 1180]))(
  "%ix%ipxのタブレットでは、1 回目のタップではんこを置き、同じ候補の 2 回目のタップで決める",
  async (width, height) => {
    const context = await browser.newContext({
      viewport: { width, height },
      hasTouch: true,
      isMobile: true,
    });
    const page = await context.newPage();
    try {
      await page.goto(story);
      await page.getByText("決定するモード", { exact: true }).waitFor();
      await page.evaluate(() => document.fonts.ready);
      const target = page.locator("[data-adopt-target]").first();
      const box = await target.boundingBox();
      if (!box) throw new Error("候補が見つかりません");

      await page.touchscreen.tap(box.x + 60, box.y + 50);
      const stamp = page.getByTestId("decide-stamp-cursor");
      await stamp.locator(".decide-stamp-cursor-mark").waitFor();
      expect(await stamp.textContent()).toBe("決定");
      expect(
        await page.getByText("決定するモード", { exact: true }).count(),
      ).toBe(1);

      await page.touchscreen.tap(box.x + 60, box.y + 50);
      await page
        .getByText("決定するモード", { exact: true })
        .waitFor({ state: "detached" });
    } finally {
      await context.close();
    }
  },
);
