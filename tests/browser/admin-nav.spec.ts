import { chromium } from "playwright";
import { expect, it } from "vitest";
import { widths } from "./viewports";

const origin = process.env.STORYBOOK_TEST_URL ?? "http://127.0.0.1:6006";

// 管理メニューのタブ列は狭い幅で横にはみ出す。右端のタブを開いたとき、今のタブが列の外に隠れていた（#1631）。
it.each(widths(360, 768, 1280))(
  "管理メニューで右端のタブを開くと、%ipxでも今のタブがタブ列の見える範囲にある",
  async (width) => {
    const browser = await chromium.launch();
    try {
      const page = await browser.newPage({ viewport: { width, height: 800 } });
      await page.goto(
        `${origin}/iframe.html?id=admin-adminnav--deletions&viewMode=story`,
      );
      const current = page.getByRole("link", { name: "削除の記録" });
      await current.waitFor();
      await expect
        .poll(() =>
          current.evaluate((link) => {
            const list = link.closest("ul");
            if (!list) return false;
            const area = list.getBoundingClientRect();
            const tab = link.getBoundingClientRect();
            return tab.left >= area.left - 1 && tab.right <= area.right + 1;
          }),
        )
        .toBe(true);
    } finally {
      await browser.close();
    }
  },
);
