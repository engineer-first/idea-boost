import { type Browser, chromium, type Page } from "playwright";
import {
  afterAll,
  afterEach,
  beforeAll,
  beforeEach,
  describe,
  expect,
  test,
} from "vitest";
import { includeMobile } from "./viewports";

// スマホ縦で、指で押す小さな操作が押せる大きさを持つ。見た目は PC と同じでも、
// 指で押す端末（pointer: coarse）では押せる範囲を 44px 角まで広げる。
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

describe.skipIf(!includeMobile).each([
  [402, 874],
  [440, 956],
])("%i×%i", (width, height) => {
  beforeEach(async () => {
    const context = await browser.newContext({
      viewport: { width, height },
      hasTouch: true,
      isMobile: true,
      reducedMotion: "reduce",
    });
    page = await context.newPage();
    page.setDefaultTimeout(5000);
  });

  test("ダイアログの閉じるは、×の周り 44px 角のどこを押しても当たる", async () => {
    await page.goto(
      `${origin}/iframe.html?id=room-roomnamedialog--editing&viewMode=story`,
    );
    const close = page.getByRole("button", { name: "閉じる" });
    await close.waitFor();
    // ×の中心から上下左右に 20px（44px 角の内側）離れた点が、閉じるボタンに当たる。
    const hits = await close.evaluate((button) => {
      const r = button.getBoundingClientRect();
      const x = r.x + r.width / 2;
      const y = r.y + r.height / 2;
      return [
        [x - 20, y],
        [x + 20, y],
        [x, y - 20],
        [x, y + 20],
      ].map(([px, py]) => button.contains(document.elementFromPoint(px, py)));
    });
    expect(hits).toEqual([true, true, true, true]);
  });
});
