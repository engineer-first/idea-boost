import { chromium } from "playwright";
import { expect, test } from "vitest";
import { includeMobile } from "./viewports";

const origin = process.env.STORYBOOK_TEST_URL ?? "http://127.0.0.1:6006";

test.skipIf(!includeMobile)(
  "区切りの無い長いテーマでも、スマホ縦 360 で参加の確認が画面の右へはみ出さない",
  async () => {
    const browser = await chromium.launch();
    try {
      const page = await browser.newPage({
        viewport: { width: 360, height: 740 },
      });
      await page.goto(
        `${origin}/iframe.html?id=roomlifecycle-invitecodedialog--with-unbroken-theme&viewMode=story`,
      );
      const dialog = page.getByRole("alertdialog");
      await dialog.waitFor();
      await page.evaluate(() => document.fonts.ready);
      const overflow = await dialog.evaluate((element) => ({
        dialog: element.scrollWidth - element.clientWidth,
        right: Math.max(
          ...[...element.querySelectorAll("*")].map(
            (child) => child.getBoundingClientRect().right,
          ),
        ),
      }));
      expect(overflow.dialog).toBeLessThanOrEqual(0);
      expect(overflow.right).toBeLessThanOrEqual(360);
      const join = await page
        .getByRole("button", { name: "参加する" })
        .boundingBox();
      expect((join?.x ?? Infinity) + (join?.width ?? 0)).toBeLessThanOrEqual(
        360,
      );
    } finally {
      await browser.close();
    }
  },
);

test.skipIf(!includeMobile)(
  "スマホ縦 360 で、参加の確認の左右に画面の端との余白を残す",
  async () => {
    const browser = await chromium.launch();
    try {
      const page = await browser.newPage({
        viewport: { width: 360, height: 740 },
      });
      await page.goto(
        `${origin}/iframe.html?id=roomlifecycle-invitecodedialog--with-unbroken-theme&viewMode=story`,
      );
      const dialog = page.getByRole("alertdialog");
      await dialog.waitFor();
      // 開く演出（zoom-in）が終わってから測る。
      await page.waitForTimeout(300);
      const box = await dialog.boundingBox();
      // 共通のダイアログは、狭い画面で左右に 1rem（16px）ずつ余白を残す。
      expect(box?.x ?? 0).toBeGreaterThanOrEqual(16);
      expect((box?.x ?? 0) + (box?.width ?? Infinity)).toBeLessThanOrEqual(
        360 - 16,
      );
    } finally {
      await browser.close();
    }
  },
);
