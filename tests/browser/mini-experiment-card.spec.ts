import { chromium } from "playwright";
import { expect, it } from "vitest";
import { widths } from "./viewports";

const origin = process.env.STORYBOOK_TEST_URL ?? "http://127.0.0.1:6006";

// 24時間ミニ実験の入れ替えのボタンは、スマホ縦（幅360）で文言が2行に折り返し、
// 文字が高さ44pxの枠から上下にはみ出していた（#1653）。折り返しても枠の内側に収める。
const stories = [
  {
    name: "日本語",
    story: "room-miniexperimentcard--interview-draft",
    label: "選んだ試し方の下書きに入れ替える",
  },
  {
    name: "英語",
    story: "room-miniexperimentcard--english-interview-draft",
    label: "Replace with the draft for this method",
  },
];

for (const story of stories) {
  it.each(widths(360, 1180, 1280))(
    `${story.name}の入れ替えのボタンが%ipxで文字を枠の内側に収める`,
    async (width) => {
      const browser = await chromium.launch();
      try {
        const page = await browser.newPage({
          viewport: { width, height: 800 },
        });
        await page.goto(
          `${origin}/iframe.html?id=${story.story}&viewMode=story`,
        );
        const button = page.getByRole("button", {
          name: story.label,
          exact: true,
        });
        await button.waitFor();
        // 文字の外形は行の高さより小さく、枠に収まって見えても行がはみ出すことがある。
        // 行の数 × 行の高さが、枠の内側（境界線と上下の余白を除く）に収まるかで確かめる。
        const { lines, needed, inner } = await button.evaluate((element) => {
          const style = getComputedStyle(element);
          const lineHeight = Number.parseFloat(style.lineHeight);
          const walker = document.createTreeWalker(
            element,
            NodeFilter.SHOW_TEXT,
          );
          const tops = new Set<number>();
          for (let node = walker.nextNode(); node; node = walker.nextNode()) {
            const range = document.createRange();
            range.selectNodeContents(node);
            for (const rect of range.getClientRects()) {
              tops.add(Math.round(rect.top));
            }
          }
          const box = element.getBoundingClientRect();
          const inner =
            box.height -
            Number.parseFloat(style.borderTopWidth) -
            Number.parseFloat(style.borderBottomWidth) -
            Number.parseFloat(style.paddingTop) -
            Number.parseFloat(style.paddingBottom);
          return { lines: tops.size, needed: tops.size * lineHeight, inner };
        });
        expect(lines).toBeGreaterThan(0);
        expect(needed).toBeLessThanOrEqual(inner + 0.5);
      } finally {
        await browser.close();
      }
    },
  );
}
