import { chromium } from "playwright";
import { expect, it } from "vitest";
import { widths } from "./viewports";

const origin = process.env.STORYBOOK_TEST_URL ?? "http://127.0.0.1:6006";

// 上限いっぱいの表示名だと、スマホ縦でユーザーメニューのボタンが画面の右へはみ出し、メニューの印が見えなかった（#2377）。
it.each(widths(360, 390, 768))(
  "表示名が上限の15文字でも、%ipxでユーザーメニューのボタンと印がヘッダーの中に収まり、押すと開く",
  async (width) => {
    const browser = await chromium.launch();
    try {
      const page = await browser.newPage({ viewport: { width, height: 800 } });
      await page.goto(
        `${origin}/iframe.html?id=app-appheader--max-length-name&viewMode=story`,
      );
      const trigger = page.getByRole("button", { name: /ユーザーメニュー$/ });
      await trigger.waitFor();
      await page.getByTestId("ai-connect-entry").waitFor();
      const edges = await trigger.evaluate((button) => {
        const header = button.closest("header");
        const mark = button.querySelector("svg");
        const entry = header?.querySelector('[data-testid="ai-connect-entry"]');
        if (!header || !mark || !entry) throw new Error("header parts missing");
        return {
          header: header.getBoundingClientRect().right,
          button: button.getBoundingClientRect(),
          mark: mark.getBoundingClientRect().right,
          entry: entry.getBoundingClientRect().right,
        };
      });
      expect(edges.button.right).toBeLessThanOrEqual(edges.header);
      expect(edges.mark).toBeLessThanOrEqual(edges.button.right);
      expect(edges.button.left).toBeGreaterThanOrEqual(edges.entry);
      await trigger.click();
      await page.getByRole("button", { name: "表示名を変更" }).waitFor();
    } finally {
      await browser.close();
    }
  },
);
