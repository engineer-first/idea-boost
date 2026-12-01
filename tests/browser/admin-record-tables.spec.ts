import { chromium } from "playwright";
import { expect, it } from "vitest";
import { widths } from "./viewports";

const origin = process.env.STORYBOOK_TEST_URL ?? "http://127.0.0.1:6006";

// 管理画面の記録の表は、幅が足りないとメールアドレスの列が1文字幅に潰れ、1字ずつ縦に並んでいた（#1630）。
// 列は読める幅を保ち、はみ出す分は表の中の横スクロールで見せる。ページ全体は横に動かさない。
const tables = [
  {
    name: "運営の閲覧記録",
    story: "operatoraudit-operatorauditview--default",
    email: "reader@example.test",
    lastHeader: "対象",
  },
  {
    name: "削除の記録",
    story: "admin-admindeletionsview--records",
    email: "admin@example.co.jp",
    lastHeader: "削除した人",
  },
];

for (const table of tables) {
  it.each(widths(360, 768, 1280))(
    `${table.name}の表が%ipxでメールアドレスの列が1文字幅に潰れず、最後の列まで横スクロールで届く`,
    async (width) => {
      const browser = await chromium.launch();
      try {
        const page = await browser.newPage({
          viewport: { width, height: 800 },
        });
        await page.goto(
          `${origin}/iframe.html?id=${table.story}&viewMode=story`,
        );
        const email = page
          .getByRole("cell", { name: table.email, exact: true })
          .first();
        await email.waitFor();
        const lineCount = await email.evaluate((cell) => {
          const range = document.createRange();
          range.selectNodeContents(cell);
          const lines = new Set(
            [...range.getClientRects()].map((rect) => Math.round(rect.top)),
          );
          return lines.size;
        });
        // 潰れると1字ずつ縦に並ぶ。列幅の端で折り返す2行までは読めるものとして許す。
        expect(lineCount).toBeLessThanOrEqual(2);

        // main は縦スクロールの領域なので、横のはみ出しも main の中に出る。本文ごと横に動かないことを main で確かめる。
        expect(
          await page
            .getByRole("main")
            .evaluate((main) => main.scrollWidth <= main.clientWidth),
        ).toBe(true);

        const lastHeader = page.getByRole("columnheader", {
          name: table.lastHeader,
          exact: true,
        });
        await lastHeader.scrollIntoViewIfNeeded();
        const bounds = await lastHeader.boundingBox();
        if (!bounds) throw new Error("最後の列の見出しが表示されていません。");
        expect(bounds.x).toBeGreaterThanOrEqual(0);
        expect(bounds.x + bounds.width).toBeLessThanOrEqual(width);
      } finally {
        await browser.close();
      }
    },
  );
}
