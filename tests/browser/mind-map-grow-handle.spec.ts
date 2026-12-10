import { type Browser, chromium, type Page } from "playwright";
import { afterAll, afterEach, beforeAll, describe, expect, test } from "vitest";

// マインドマップで、子のある付箋を選んで出る＋は、すぐ下の兄弟（これも子がある）のたたむボタンに
// 押せる範囲を取られない。見えている＋の真ん中を押すと、隣の枝をたたまずに子の書きかけが出る。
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

// 指で触る端末は押せる範囲が広いので、iPad 縦をタッチで開いて確かめる（スマホ縦では、この story の
// ＋は画面の右の外に出る）。
describe.each([
  { width: 1024, height: 768, touch: false },
  { width: 1440, height: 900, touch: false },
  { width: 820, height: 1180, touch: true },
])("$width×$height タッチ:$touch", ({ width, height, touch }) => {
  test("子のある付箋の＋は、隣の枝のたたむボタンと重ならずに押せる", async () => {
    const context = await browser.newContext({
      viewport: { width, height },
      hasTouch: touch,
      isMobile: touch,
      reducedMotion: "reduce",
    });
    page = await context.newPage();
    page.setDefaultTimeout(5000);
    await page.goto(
      `${origin}/iframe.html?id=room-roomboardview--mind-map-auto-layout&viewMode=story`,
    );
    // 「食べ物」も、すぐ下の「展示」も子を持つ。
    const food = page.getByTestId("board-note-map-food");
    await food.getByRole("button", { name: "付箋" }).click();
    const grow = food.getByRole("button", { name: "枝を伸ばす" });
    await grow.waitFor();
    const box = await grow.boundingBox();
    if (!box) throw new Error("＋が見えない");
    const center = { x: box.x + box.width / 2, y: box.y + box.height / 2 };
    // ＋の真ん中で押される物が、＋そのものである。
    const hit = await page.evaluate(
      ({ x, y }) =>
        document
          .elementFromPoint(x, y)
          ?.closest("button")
          ?.getAttribute("aria-label") ?? null,
      center,
    );
    expect(hit).toBe("枝を伸ばす");
    // 自分のたたむボタンも、見えている所はどこでも押せる（＋に取られない）。
    const toggles = page.getByRole("button", { name: "枝をたたむ" });
    for (const toggle of await toggles.all()) {
      const t = await toggle.boundingBox();
      if (!t) continue;
      for (const point of [
        { x: t.x + 2, y: t.y + t.height / 2 },
        { x: t.x + t.width - 2, y: t.y + t.height / 2 },
        { x: t.x + t.width / 2, y: t.y + 2 },
        { x: t.x + t.width / 2, y: t.y + t.height - 2 },
      ]) {
        const label = await page.evaluate(
          ({ x, y }) =>
            document
              .elementFromPoint(x, y)
              ?.closest("button")
              ?.getAttribute("aria-label") ?? null,
          point,
        );
        expect(label).toBe("枝をたたむ");
      }
    }
  });
});
