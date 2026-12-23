import { chromium } from "playwright";
import { beforeAll, expect, test, vi } from "vitest";
import { byViewport } from "./viewports";

const origin = process.env.STORYBOOK_TEST_URL ?? "http://127.0.0.1:6006";
test.each(
  byViewport(
    { width: 390, connectionDelayMs: 0 },
    { width: 1280, connectionDelayMs: 0 },
    { width: 390, connectionDelayMs: 1500 },
    { width: 1280, connectionDelayMs: 1500 },
  ),
)(
  "$width px / 接続遅延 $connectionDelayMs ms: 13人目の本人の編集を取消・保存した後に名前へ戻る",
  async ({ width, connectionDelayMs }) => {
    const browser = await chromium.launch();
    try {
      const page = await browser.newPage({ viewport: { width, height: 900 } });
      await page.goto(
        `${origin}/iframe.html?id=room-roomconnectionflow--overflow-self&viewMode=story&args=connectionDelayMs:${connectionDelayMs}`,
      );
      for (const save of [false, true]) {
        const trigger = page.getByRole("button", {
          name: "Yuki Tanaka：表示名を変更",
        });
        // press は disabled の解除を待たないため、接続・同期後に操作する。
        await trigger.waitFor();
        await vi.waitFor(async () =>
          expect(await trigger.isEnabled()).toBe(true),
        );
        await trigger.press("Enter");
        const dialog = page.getByRole("dialog", { name: "表示名を変更" });
        await dialog.waitFor();
        const input = page.getByRole("textbox", { name: "表示名" });
        await vi.waitFor(async () =>
          expect(
            await input.evaluate((e) => e === document.activeElement),
          ).toBe(true),
        );
        if (save) {
          await input.fill("一覧の本人");
          await input.press("Enter");
        } else await page.keyboard.press("Escape");
        await dialog.waitFor({ state: "hidden" });
        await vi.waitFor(async () =>
          expect(
            await page
              .getByRole("button", {
                name: `${save ? "一覧の本人" : "Yuki Tanaka"}：表示名を変更`,
              })
              .evaluate((e) => e === document.activeElement),
          ).toBe(true),
        );
      }
    } finally {
      await browser.close();
    }
  },
);
beforeAll(async () => {
  await vi.waitFor(
    async () => {
      const response = await fetch(`${origin}/index.json`);
      expect(response.ok).toBe(true);
      await response.arrayBuffer();
    },
    { timeout: 90000, interval: 1000 },
  );
});
test.each(
  byViewport({ width: 390, height: 844 }, { width: 1280, height: 900 }),
)(
  "$width px: 本人表示からキーボードで編集・取消・保存し同名の対象を色で区別する",
  async (viewport) => {
    const browser = await chromium.launch();
    try {
      const page = await browser.newPage({ viewport });
      await page.goto(
        `${origin}/iframe.html?id=room-roomconnectionflow--success&viewMode=story`,
      );
      const trigger = page.getByRole("button", {
        name: "Yuki Tanaka：表示名を変更",
      });
      await trigger.waitFor();
      await vi.waitFor(async () =>
        expect(await trigger.isEnabled()).toBe(true),
      );
      await trigger.press("Enter");
      const dialog = page.getByRole("dialog", { name: "表示名を変更" });
      await dialog.waitFor();
      const box = await dialog.boundingBox();
      expect(box?.x).toBeGreaterThanOrEqual(0);
      expect((box?.x ?? 0) + (box?.width ?? 0)).toBeLessThanOrEqual(
        viewport.width,
      );
      expect((box?.y ?? 0) + (box?.height ?? 0)).toBeLessThanOrEqual(
        viewport.height,
      );
      await page.keyboard.press("Escape");
      await dialog.waitFor({ state: "hidden" });
      await vi.waitFor(async () =>
        expect(
          await trigger.evaluate((e) => e === document.activeElement),
        ).toBe(true),
      );
      await trigger.press("Enter");
      const input = page.getByRole("textbox", { name: "表示名" });
      await input.fill("　 ");
      await input.press("Enter");
      await page.getByRole("alert").waitFor();
      await input.fill("あ".repeat(16));
      await input.press("Enter");
      expect(await page.getByRole("alert").textContent()).toContain("15");
      await input.fill("Hana Sato");
      await input.press("Enter");
      await dialog.waitFor({ state: "hidden" });
      await page
        .getByRole("button", { name: "Hana Sato：表示名を変更" })
        .waitFor();
      await page
        .getByRole("button", {
          name: "Hana Sato、青：ルームから外す",
          exact: true,
        })
        .click();
      const confirm = page.getByRole("alertdialog");
      await confirm.waitFor();
      expect(await confirm.textContent()).toMatch(/識別色: 青(?!緑)/);
      await page
        .getByRole("button", { name: "キャンセル", exact: true })
        .click();
    } finally {
      await browser.close();
    }
  },
);
