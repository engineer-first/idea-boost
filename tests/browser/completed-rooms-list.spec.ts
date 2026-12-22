import { type Browser, chromium } from "playwright";
import { afterAll, beforeAll, expect, it } from "vitest";
import { widths } from "./viewports";

const origin = process.env.STORYBOOK_TEST_URL ?? "http://127.0.0.1:6006";
const story = (name: string) =>
  `${origin}/iframe.html?id=completedrooms-list--${name}&viewMode=story`;

let browser: Browser;
beforeAll(async () => {
  browser = await chromium.launch();
});
afterAll(async () => {
  await browser.close();
});

it.each(widths(375, 1280))(
  "過去の成果は、付箋のどこを押しても開き、はんこを読み上げない（%ipx）",
  async (width) => {
    const page = await browser.newPage({ viewport: { width, height: 844 } });
    try {
      await page.goto(story("success"));
      const card = page.getByRole("main").getByRole("listitem");
      const link = card.getByRole("link", { name: "成果を見る" });
      await link.waitFor();
      const box = await card.boundingBox();
      if (!box) throw new Error("付箋がない");
      // 四隅のすぐ内側と真ん中を、開くリンクが受ける。
      const hits = await link.evaluate(
        (el, { x, y, width, height }) =>
          [
            [x + 4, y + 4],
            [x + width - 4, y + height - 4],
            [x + 4, y + height - 4],
            [x + width / 2, y + height / 2],
          ].map(([px, py]) => document.elementFromPoint(px, py) === el),
        box,
      );
      expect(hits).toEqual([true, true, true, true]);
      expect(await card.ariaSnapshot()).not.toMatch(/決定/);
      // 1 件だけでも、付箋を画面の幅いっぱいには広げない。
      if (width >= 1024) expect(box.width).toBeLessThan(400);
    } finally {
      await page.close();
    }
  },
);

it("過去の成果の付箋は、マウスを載せると浮き、押すと沈む", async () => {
  const page = await browser.newPage({
    viewport: { width: 1280, height: 844 },
    reducedMotion: "reduce",
  });
  try {
    await page.goto(story("success"));
    const label = page.getByRole("main").getByText("採用したアイデア");
    await label.waitFor();
    const top = async () => (await label.boundingBox())?.y ?? Number.NaN;
    const rest = await top();
    await page.getByRole("main").getByRole("listitem").hover();
    const hovered = await top();
    expect(hovered).toBeLessThan(rest);
    await page.mouse.down();
    expect(await top()).toBeGreaterThan(hovered);
  } finally {
    await page.close();
  }
});
