import { type Browser, chromium, type Locator, type Page } from "playwright";
import { afterAll, beforeAll, expect, test } from "vitest";
import { sizes } from "./viewports";

const origin = process.env.STORYBOOK_TEST_URL ?? "http://127.0.0.1:6006";
let browser: Browser;

beforeAll(async () => {
  browser = await chromium.launch();
});
afterAll(async () => {
  await browser?.close();
});

/** 要素の中心で一番上にある要素が、その要素自身か子孫かを返す。 */
async function isTopmostAtCenter(page: Page, target: Locator) {
  const box = await target.boundingBox();
  if (!box) throw new Error("要素が表示されていません");
  const x = box.x + box.width / 2;
  const y = box.y + box.height / 2;
  const handle = await target.elementHandle();
  return page.evaluate(
    ([element, px, py]) => {
      const hit = document.elementFromPoint(px as number, py as number);
      return hit !== null && (element as Element).contains(hit);
    },
    [handle, x, y] as const,
  );
}

test.each(sizes([1180, 820], [1024, 768], [768, 1024], [1280, 800]))(
  "%i × %i : 発表者をフォロー中でも、帯がツールバーに重ならず、リアクションとフォローを外すを押せる",
  async (width, height) => {
    const page = await browser.newPage({ viewport: { width, height } });
    try {
      await page.goto(
        `${origin}/iframe.html?id=room-roomboardview--sharing-following-presenter&viewMode=story`,
      );
      const reaction = page.getByRole("button", {
        name: "リアクション",
        exact: true,
      });
      const unfollow = page.getByRole("button", {
        name: "フォローを外す",
        exact: true,
      });
      await reaction.waitFor();
      await unfollow.waitFor();
      await page.evaluate(() => document.fonts.ready);
      // 帯がツールバーの端に少しでもかかると、端のボタンの一部が押せなくなる。
      // 道具は左の縦の列、ズームは左下の横の列に分かれているので、列ごとに確かめる（#1681）。
      const banner = await unfollow.locator("..").boundingBox();
      if (!banner) throw new Error("帯が表示されていません");
      for (const id of ["canvas-tool-bar", "canvas-zoom-bar"]) {
        const toolbar = await page.getByTestId(id).boundingBox();
        if (!toolbar) throw new Error(`${id} が表示されていません`);
        const separated =
          banner.x >= toolbar.x + toolbar.width ||
          banner.x + banner.width <= toolbar.x ||
          banner.y >= toolbar.y + toolbar.height ||
          banner.y + banner.height <= toolbar.y;
        expect(separated, id).toBe(true);
      }
      expect(await isTopmostAtCenter(page, reaction)).toBe(true);
      expect(await isTopmostAtCenter(page, unfollow)).toBe(true);
      await reaction.click();
      const bar = page.getByRole("dialog", { name: "リアクションを選ぶ" });
      await bar.waitFor({ state: "visible" });
      await bar.evaluate(async (element) => {
        await Promise.all(
          element.getAnimations().map((animation) => animation.finished),
        );
      });
      // 開いたリアクションの選択肢も、上へ逃がした帯に覆われない。
      for (const choice of await bar.getByRole("button").all())
        expect(await isTopmostAtCenter(page, choice)).toBe(true);
    } finally {
      await page.close();
    }
  },
);

// フリーボードの発表（ADR 0048）。帯は付箋を書く欄の上に積み、欄・道具の列・ズームの列に重ねない。
test.each(sizes([1280, 800], [768, 1024], [390, 844]))(
  "%i × %i : フリーボードの発表をフォロー中でも、帯が書く欄・道具に重ならず、フォローを外すを押せる",
  async (width, height) => {
    const page = await browser.newPage({ viewport: { width, height } });
    try {
      await page.goto(
        `${origin}/iframe.html?id=room-roomboardview--free-board-following-presenter&viewMode=story`,
      );
      const unfollow = page.getByRole("button", {
        name: "フォローを外す",
        exact: true,
      });
      await unfollow.waitFor();
      await page.evaluate(() => document.fonts.ready);
      const banner = await unfollow.locator("..").boundingBox();
      if (!banner) throw new Error("帯が表示されていません");
      const composer = page.getByRole("textbox", { name: "付箋を書く" });
      for (const target of [
        page.getByTestId("canvas-tool-bar"),
        page.getByTestId("canvas-zoom-bar"),
        composer,
      ]) {
        // スマホ縦では道具の列・ズームの列の形が変わるので、出ている物だけを確かめる。
        if ((await target.count()) === 0) continue;
        const box = await target.first().boundingBox();
        if (!box) continue;
        const separated =
          banner.x >= box.x + box.width ||
          banner.x + banner.width <= box.x ||
          banner.y >= box.y + box.height ||
          banner.y + banner.height <= box.y;
        expect(separated).toBe(true);
      }
      expect(banner.x).toBeGreaterThanOrEqual(0);
      expect(banner.x + banner.width).toBeLessThanOrEqual(width);
      expect(await isTopmostAtCenter(page, unfollow)).toBe(true);
    } finally {
      await page.close();
    }
  },
);

test.each(sizes([1280, 800], [390, 844]))(
  "%i × %i : 発表をフォローしたまま投票モードに入っても、帯は投票パレットに覆われない",
  async (width, height) => {
    const page = await browser.newPage({ viewport: { width, height } });
    try {
      await page.goto(
        `${origin}/iframe.html?id=room-roomboardview--free-board-voting-while-following&viewMode=story`,
      );
      const palette = page.getByRole("region", { name: "投票パレット" });
      await palette.waitFor();
      const unfollow = page.getByRole("button", {
        name: "フォローを外す",
        exact: true,
      });
      await unfollow.waitFor();
      await page.evaluate(() => document.fonts.ready);
      const banner = await unfollow.locator("..").boundingBox();
      const paletteBox = await palette.boundingBox();
      if (!banner || !paletteBox) throw new Error("帯かパレットが出ていません");
      expect(banner.y + banner.height).toBeLessThanOrEqual(paletteBox.y);
      expect(await isTopmostAtCenter(page, unfollow)).toBe(true);
    } finally {
      await page.close();
    }
  },
);

// 発表ごとの投資（ADR 0049）。額の欄はフォローの帯と同じ列に積み、書く欄・道具に重ねず、増やす・減らすを押せる。
test.each(sizes([1280, 800], [768, 1024], [390, 844], [360, 740]))(
  "%i × %i : 発表をフォロー中に投資の欄が出ても、書く欄・道具に重ならず、額を増やす・減らす・フォローを外すを押せる",
  async (width, height) => {
    const page = await browser.newPage({ viewport: { width, height } });
    try {
      await page.goto(
        `${origin}/iframe.html?id=room-roomboardview--free-board-investing-while-following&viewMode=story`,
      );
      const stepper = page.getByTestId("free-investment-stepper");
      await stepper.waitFor();
      await page.evaluate(() => document.fonts.ready);
      const box = await stepper.boundingBox();
      if (!box) throw new Error("投資の欄が表示されていません");
      for (const target of [
        page.getByTestId("canvas-tool-bar"),
        page.getByTestId("canvas-zoom-bar"),
        page.getByRole("textbox", { name: "付箋を書く" }),
      ]) {
        if ((await target.count()) === 0) continue;
        const other = await target.first().boundingBox();
        if (!other) continue;
        const separated =
          box.x >= other.x + other.width ||
          box.x + box.width <= other.x ||
          box.y >= other.y + other.height ||
          box.y + box.height <= other.y;
        expect(separated).toBe(true);
      }
      expect(box.x).toBeGreaterThanOrEqual(0);
      expect(box.x + box.width).toBeLessThanOrEqual(width);
      for (const name of ["$1 増やす", "$1 減らす", "フォローを外す"])
        expect(
          await isTopmostAtCenter(
            page,
            page.getByRole("button", { name, exact: true }),
          ),
        ).toBe(true);
    } finally {
      await page.close();
    }
  },
);
