import { type Browser, chromium, type Page } from "playwright";
import { afterAll, beforeAll, expect, test, vi } from "vitest";

// 直して背の伸びた画面案が、下のカードや隣の付箋に隠れずに押せるかは、実ブラウザの重なりでしか分からない。
const origin = process.env.STORYBOOK_TEST_URL ?? "http://127.0.0.1:6006";
const story = `${origin}/iframe.html?id=room-continuationgraphlayer--overlapped&viewMode=story`;
let browser: Browser;
let page: Page;

beforeAll(async () => {
  await vi.waitFor(
    async () => {
      const response = await fetch(`${origin}/index.json`);
      expect(response.ok).toBe(true);
      await response.arrayBuffer();
    },
    { timeout: 90_000, interval: 1000 },
  );
  browser = await chromium.launch();
  page = await browser.newPage({ viewport: { width: 1600, height: 1100 } });
});
afterAll(async () => {
  await page?.close();
  await browser?.close();
});

/** その要素の真ん中を押したとき、本当にその要素に届くか。 */
const reachable = (name: string) =>
  page
    .getByRole("button", { name, exact: true })
    .first()
    .evaluate((element) => {
      const box = element.getBoundingClientRect();
      const top = document.elementFromPoint(
        box.x + box.width / 2,
        box.y + box.height / 2,
      );
      return element.contains(top);
    });

test("背の伸びた画面案は、触ると下のカードと隣の付箋より手前に出て、外を押すと戻る", async () => {
  await page.goto(story);
  await page.getByRole("button", { name: "直す", exact: true }).click();
  await expect(reachable("企画書に入れる")).resolves.toBe(true);
  await page.getByRole("textbox", { name: "見出し" }).click();
  await expect(reachable("AI に頼む")).resolves.toBe(true);
  await page.mouse.click(1500, 20);
  await expect(reachable("企画書に入れる")).resolves.toBe(false);
});
