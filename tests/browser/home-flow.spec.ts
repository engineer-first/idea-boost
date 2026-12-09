// 「自分でカスタム」の組み立ての画面。組み立てる欄の後ろにある作るボタンへ、画面ごと送って届くこと。
import { chromium } from "playwright";
import { expect, test } from "vitest";
import { sizes } from "./viewports";

const origin = process.env.STORYBOOK_TEST_URL ?? "http://127.0.0.1:6006";

test.each(sizes([1280, 720], [390, 844]))(
  "%i×%ipxで、組み立てる欄の後ろの作るボタンまで送れて、キーボードでも届く",
  async (width, height) => {
    const browser = await chromium.launch();
    try {
      const page = await browser.newPage({
        viewport: { width, height },
        reducedMotion: "reduce",
      });
      await page.goto(
        `${origin}/iframe.html?id=home-homeflowview--default&viewMode=story`,
      );
      const create = page.getByRole("button", {
        name: "この流れでルームを作る",
      });
      await create.waitFor({ state: "visible" });
      expect(
        await page.evaluate(
          () => document.documentElement.scrollWidth <= innerWidth,
        ),
      ).toBe(true);
      await create.scrollIntoViewIfNeeded();
      const box = await create.boundingBox();
      expect(box).not.toBeNull();
      expect((box?.y ?? -1) >= 0).toBe(true);
      expect((box?.y ?? 0) + (box?.height ?? 0) <= height).toBe(true);
      // テーマ欄から Tab で進み、作るボタンにたどり着く。どの行も外せるので、行ごとに
      // 並び・時間・外す・画面を見るの止まり先がある（スマホ幅は今 88 か所）。
      await page.getByRole("textbox", { name: "テーマ（任意）" }).focus();
      let reached = false;
      for (let i = 0; i < 120 && !reached; i++) {
        await page.keyboard.press("Tab");
        reached = await create.evaluate(
          (element) => element === document.activeElement,
        );
      }
      expect(reached).toBe(true);
    } finally {
      await browser.close();
    }
  },
  60_000,
);
