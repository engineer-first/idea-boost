import { type Browser, chromium, type Page } from "playwright";
import { afterAll, beforeAll, expect, test } from "vitest";
import { widths } from "./viewports";

const origin = process.env.STORYBOOK_TEST_URL ?? "http://127.0.0.1:6006";
let browser: Browser;
beforeAll(async () => {
  browser = await chromium.launch();
});
afterAll(async () => {
  await browser?.close();
});

async function open(page: Page) {
  await page.goto(
    `${origin}/iframe.html?id=room-phasesteptrail--advancing&viewMode=story`,
  );
  await page.getByTestId("phase-step-trail").waitFor();
  await page.evaluate(() => document.fonts.ready);
}
/** 今を示す面と、今のステップの左端・幅のずれ */
function gap(page: Page) {
  return page.evaluate(async () => {
    // 書体が届くと名前の幅が変わり、面は次の描画の直前（ResizeObserver）に置き直される。
    // 描画の前に測ると画面には出ないずれを拾うので、1 回描き終わるまで待つ。
    await document.fonts.ready;
    await new Promise<void>((done) =>
      requestAnimationFrame(() => requestAnimationFrame(() => done())),
    );
    const trail = document.querySelector('[data-testid="phase-step-trail"]');
    const plate = trail?.querySelector("[data-plate]")?.getBoundingClientRect();
    const step = trail
      ?.querySelector('[data-step-key][data-state="current"]')
      ?.getBoundingClientRect();
    if (!plate || !step) throw new Error("今のステップが表示されません");
    return Math.max(
      Math.abs(plate.left - step.left),
      Math.abs(plate.width - step.width),
    );
  });
}
function slides(page: Page) {
  return page.evaluate(
    () =>
      document
        .querySelector("[data-plate]")
        ?.getAnimations()
        .filter((animation) => !(animation instanceof CSSTransition)).length,
  );
}

test.each(widths(1280, 390))(
  "幅%dで続けて進めても、今を示す面が今のステップに重なって止まる",
  async (width) => {
    const page = await browser.newPage({ viewport: { width, height: 800 } });
    try {
      await open(page);
      expect(await gap(page)).toBeLessThan(1);
      const next = page.getByRole("button", { name: "進める" });
      await next.click();
      expect(await slides(page)).toBe(1);
      // 滑っている途中で次へ進める。
      await next.click();
      await next.click();
      await expect.poll(() => slides(page)).toBe(0);
      expect(await gap(page)).toBeLessThan(1);
    } finally {
      await page.close();
    }
  },
);

test("動きを減らす設定では、面を滑らせずに次のステップへ移す", async () => {
  const page = await browser.newPage({
    viewport: { width: 1280, height: 800 },
    reducedMotion: "reduce",
  });
  try {
    await open(page);
    await page.getByRole("button", { name: "進める" }).click();
    expect(await slides(page)).toBe(0);
    expect(await gap(page)).toBeLessThan(1);
  } finally {
    await page.close();
  }
});
