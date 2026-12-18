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

// スマホ縦でキーボードを出したとき、書いている欄がキーボードに隠れない。
// iOS Safari のキーボードは見えている範囲（visualViewport）だけを縮め、下に固定した部品は隠れる。
// 実機のキーボードは出せないので、visualViewport を差し替えて高さ 336px（iPhone の予測変換込み）の
// キーボードが出た状態を作る。
const origin = process.env.STORYBOOK_TEST_URL ?? "http://127.0.0.1:6006";
const KEYBOARD = 336;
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

async function openKeyboard(): Promise<void> {
  await page.evaluate(
    (height) =>
      (window as unknown as { __keyboard: (h: number) => void }).__keyboard(
        height,
      ),
    KEYBOARD,
  );
}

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
    await page.addInitScript(() => {
      let keyboard = 0;
      const fake = new EventTarget();
      const fields: Record<string, () => number> = {
        width: () => window.innerWidth,
        height: () => window.innerHeight - keyboard,
        offsetTop: () => 0,
        offsetLeft: () => 0,
        pageTop: () => window.scrollY,
        pageLeft: () => window.scrollX,
        scale: () => 1,
      };
      for (const [key, get] of Object.entries(fields))
        Object.defineProperty(fake, key, { get });
      Object.defineProperty(window, "visualViewport", {
        configurable: true,
        get: () => fake,
      });
      Object.assign(window, {
        __keyboard: (h: number) => {
          keyboard = h;
          fake.dispatchEvent(new Event("resize"));
        },
      });
    });
  });

  test("フリーボードの書く欄は、書いている間キーボードのすぐ上に出る", async () => {
    await page.goto(
      `${origin}/iframe.html?id=room-roomboardview--free-board&viewMode=story`,
    );
    const composer = page.getByTestId("free-board-composer");
    await composer.waitFor();
    await composer.getByRole("textbox").focus();
    await openKeyboard();
    await expect
      .poll(async () => (await composer.boundingBox())?.y ?? 0)
      .toBeLessThan(height - KEYBOARD);
    const box = await composer.boundingBox();
    expect((box?.y ?? 0) + (box?.height ?? 0)).toBeLessThanOrEqual(
      height - KEYBOARD,
    );
    // 書く欄を離れたら元の位置に戻る。
    await composer.getByRole("textbox").blur();
    await expect
      .poll(async () => {
        const b = await composer.boundingBox();
        return (b?.y ?? 0) + (b?.height ?? 0);
      })
      .toBeGreaterThan(height - KEYBOARD);
  });
});
