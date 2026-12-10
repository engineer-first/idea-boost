import { type Browser, chromium, type Page } from "playwright";
import { afterAll, afterEach, beforeAll, describe, expect, test } from "vitest";
import { includeMobile } from "./viewports";

// 依頼文の雛形の欄に、自分の AI との壁打ちを足した（ADR 0057）。欄が縦に長くなっても、
// 壁打ちのカード・送る・「コピーして Stitch を開く」まで、欄の中のスクロールで届くこと。
const origin = process.env.STORYBOOK_TEST_URL ?? "http://127.0.0.1:6006";
let browser: Browser;
let page: Page;
beforeAll(async () => {
  browser = await chromium.launch();
});
afterAll(async () => {
  await browser?.close();
});
afterEach(async () => {
  await page?.context().close();
});

async function open(width: number, height: number, mobile: boolean) {
  const context = await browser.newContext({
    viewport: { width, height },
    hasTouch: mobile,
    isMobile: mobile,
    reducedMotion: "reduce",
  });
  page = await context.newPage();
  page.setDefaultTimeout(5000);
  await page.goto(
    `${origin}/iframe.html?id=room-stitchpromptpanel--with-ai-waiting&viewMode=story`,
  );
  await page.getByRole("complementary").waitFor();
  await page.evaluate(() => document.fonts.ready);
}

/** 欄の中をスクロールして、その要素が画面の中に全部見えるか。 */
async function reachable(name: string, role: "button" | "listitem") {
  const target =
    role === "button"
      ? page.getByRole("button", { name, exact: true })
      : page.getByRole("listitem").filter({ hasText: name });
  await target.scrollIntoViewIfNeeded();
  const box = await target.boundingBox();
  const viewport = page.viewportSize();
  if (!box || !viewport) throw new Error(`${name} が表示されていません`);
  expect(box.y).toBeGreaterThanOrEqual(0);
  expect(box.y + box.height).toBeLessThanOrEqual(viewport.height);
  expect(box.x + box.width).toBeLessThanOrEqual(viewport.width);
}

async function check(width: number) {
  await reachable("画面は 3 つに絞って、ボタンを大きく", "listitem");
  await reachable("頼む", "button");
  await reachable("コピーして Stitch を開く", "button");
  // 横にははみ出さない。
  expect(
    await page.evaluate(() => document.documentElement.scrollWidth),
  ).toBeLessThanOrEqual(width);
}

describe.each([
  [1280, 720],
  [1024, 768],
])("PC・iPad %i×%i", (width, height) => {
  test("答えを待つ壁打ちのカード・送る・コピーして Stitch を開くに届く", async () => {
    await open(width, height, false);
    await check(width);
  });
});

describe.skipIf(!includeMobile).each([
  [360, 740],
  [390, 844],
])("スマホ縦 %i×%i", (width, height) => {
  test("欄の中をスクロールして、壁打ちのカード・送る・コピーして Stitch を開くに届く", async () => {
    await open(width, height, true);
    await check(width);
  });
});
