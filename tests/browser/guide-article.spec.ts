import { type Browser, chromium, type Page } from "playwright";
import { afterAll, afterEach, beforeAll, expect, test } from "vitest";

// 検索から来た人が最初に読む解説を、スマホ幅でも切れずに読めることを確かめる。

const origin = process.env.STORYBOOK_TEST_URL ?? "http://127.0.0.1:6006";
let browser: Browser;
let page: Page;
beforeAll(async () => {
  browser = await chromium.launch();
});
afterEach(async () => {
  await page?.close();
});
afterAll(async () => {
  await browser?.close();
});

async function open(story: string, width: number): Promise<void> {
  page = await browser.newPage({ viewport: { width, height: 844 } });
  page.setDefaultTimeout(5000);
  await page.goto(`${origin}/iframe.html?id=landing-${story}&viewMode=story`);
  await page.getByRole("heading", { level: 1 }).waitFor();
  await page.evaluate(() => document.fonts.ready);
}

test.each([
  { width: 360, story: "guidearticleview--hackathon-idea" },
  { width: 390, story: "guidearticleview--english" },
])(
  "幅 $width px で、表のどの欄も画面の中に収まり、列の名前つきの表として読み上げられる",
  async ({ width, story }) => {
    await open(story, width);
    const table = page.getByRole("table").first();
    const right = await table
      .getByRole("cell")
      .evaluateAll((cells) =>
        Math.max(...cells.map((cell) => cell.getBoundingClientRect().right)),
      );
    expect(right).toBeLessThanOrEqual(width);
    const headers = await table.getByRole("columnheader").allTextContents();
    expect(headers.length).toBeGreaterThan(1);
    // 見出しの行を隠す幅では、値の前に列の名前が出る。
    const labels = await table
      .getByRole("row")
      .nth(1)
      .getByRole("cell")
      .evaluateAll((cells) =>
        cells
          .slice(1)
          .map((cell) => getComputedStyle(cell, "::before").content),
      );
    expect(labels.every((label) => label !== "none")).toBe(true);
  },
);

test("スマホ幅の目次は、どの行も指で押せる 44px の高さがある", async () => {
  await open("guidearticleview--hackathon-idea", 390);
  const heights = await page
    .getByRole("navigation", { name: "目次" })
    .getByRole("link")
    .evaluateAll((links) =>
      links.map((link) => link.getBoundingClientRect().height),
    );
  expect(heights.length).toBeGreaterThan(1);
  expect(Math.min(...heights)).toBeGreaterThanOrEqual(44);
});

test("PC 幅の目次は 2 列に収まり、どの行も折り返さない", async () => {
  await open("guidearticleview--hackathon-idea", 1440);
  const boxes = await page
    .getByRole("navigation", { name: "目次" })
    .getByRole("listitem")
    .evaluateAll((items) =>
      items.map((item) => {
        const box = item.getBoundingClientRect();
        return { left: Math.round(box.left), height: box.height };
      }),
    );
  expect(new Set(boxes.map((box) => box.left)).size).toBe(2);
  expect(Math.max(...boxes.map((box) => box.height))).toBeLessThan(44);
});

test("一覧は、説明の文を押してもその記事へ進む", async () => {
  await open("guideindexview--default", 390);
  const item = page.getByRole("listitem").first();
  const href = await item.getByRole("link").getAttribute("href");
  const hit = await item.locator("p").evaluate((text) => {
    const box = text.getBoundingClientRect();
    return document
      .elementFromPoint(box.left + box.width / 2, box.top + box.height / 2)
      ?.closest("a")
      ?.getAttribute("href");
  });
  expect(hit).toBe(href);
});
