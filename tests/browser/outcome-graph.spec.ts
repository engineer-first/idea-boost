import { type Browser, chromium, type Page } from "playwright";
import { afterAll, beforeAll, expect, test, vi } from "vitest";

// キャンバス（React Flow）の上のカードは、ドラッグできるノードの中のボタンで選ぶ。
// 押した操作がドラッグに取られずに届くか、キーボードで画面の外のカードへ移ると見える位置へ寄るかは、
// 実ブラウザでしか分からない。
const origin = process.env.STORYBOOK_TEST_URL ?? "http://127.0.0.1:6006";
const story = `${origin}/iframe.html?id=room-outcomegraphview--playground&viewMode=story`;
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
  page = await browser.newPage({ viewport: { width: 1280, height: 720 } });
});
afterAll(async () => {
  await page?.close();
  await browser?.close();
});

function card(name: RegExp) {
  return page.locator(".react-flow__node button", { hasText: name });
}

test("キャンバスのカードを押すと選ばれ、合流させる間は選択に足される", async () => {
  await page.goto(story);
  const root = page.getByRole("button", { name: "決めた内容", exact: true });
  await root.waitFor();
  await expect(root.getAttribute("aria-pressed")).resolves.toBe("true");
  await card(/3 画面で作ると/).click();
  await expect(
    card(/3 画面で作ると/).getAttribute("aria-pressed"),
  ).resolves.toBe("true");
  await expect(root.getAttribute("aria-pressed")).resolves.toBe("false");
  await page.getByRole("button", { name: "合流させる" }).click();
  await card(/モックで良かったところ/).click();
  await expect(
    card(/3 画面で作ると/).getAttribute("aria-pressed"),
  ).resolves.toBe("true");
  await expect(
    card(/モックで良かったところ/).getAttribute("aria-pressed"),
  ).resolves.toBe("true");
});

test("キーボードでカードへ移れ、画面の外のカードへ移ると見える位置へ寄り、Enter で選べる", async () => {
  await page.goto(story);
  const root = page.getByRole("button", { name: "決めた内容", exact: true });
  await root.waitFor();
  // 決めた内容から Tab で、いちばん右の合流のカードまで移る。
  await root.focus();
  const target = card(/PRD の骨子に/);
  for (let step = 0; step < 6; step += 1) {
    if (await target.evaluate((element) => element === document.activeElement))
      break;
    await page.keyboard.press("Tab");
  }
  await expect(
    target.evaluate((element) => element === document.activeElement),
  ).resolves.toBe(true);
  await vi.waitFor(async () => {
    const canvas = await page.locator(".react-flow").boundingBox();
    const box = await target.boundingBox();
    expect(canvas && box).toBeTruthy();
    if (!canvas || !box) return;
    expect(box.x).toBeGreaterThanOrEqual(canvas.x);
    expect(box.x + box.width).toBeLessThanOrEqual(canvas.x + canvas.width);
  });
  await page.keyboard.press("Enter");
  await expect(target.getAttribute("aria-pressed")).resolves.toBe("true");
});

// ページでは上にアプリのヘッダーがあり、キャンバスはその下の残りの高さに収まる必要がある。
const underHeader = `${origin}/iframe.html?id=room-outcomegraphview--empty&viewMode=story`;
test.each([
  { width: 1280, height: 800, wide: true, phone: false },
  { width: 1289, height: 948, wide: true, phone: false },
  { width: 1024, height: 768, wide: false, phone: false },
  { width: 390, height: 844, wide: false, phone: true },
])(
  "アプリのヘッダーの下でも、$width×$height で「置く」とキャンバスの拡大・縮小・全体表示が画面の中にある",
  async ({ width, height, wide, phone }) => {
    await page.setViewportSize({ width, height });
    await page.goto(
      wide
        ? underHeader
        : `${underHeader}&args=wide:!false${phone ? ";phone:!true" : ""}`,
    );
    // スマホはキャンバスの代わりに一覧なので、拡大・縮小・全体表示は無い。
    const controls = [
      page.getByRole("button", { name: "置く", exact: true }),
      ...(phone
        ? []
        : ["拡大", "縮小", "全体を表示"].map((name) =>
            page.getByRole("button", { name, exact: true }),
          )),
    ];
    // ヘッダーの下の残り（overflow: hidden）からはみ出していない。はみ出すと、中で勝手にずれて隠れる。
    const main = page.getByTestId("app-main");
    await main.waitFor();
    const overflow = await main.evaluate(
      (element) => element.scrollHeight - element.clientHeight,
    );
    expect(overflow).toBe(0);
    for (const control of controls) {
      await control.waitFor();
      const box = await control.boundingBox();
      expect(box).toBeTruthy();
      if (!box) continue;
      expect(box.y).toBeGreaterThanOrEqual(0);
      expect(box.y + box.height).toBeLessThanOrEqual(height);
    }
  },
);
