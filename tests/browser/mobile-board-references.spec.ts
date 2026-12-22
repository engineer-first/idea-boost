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

// スマホ縦の画面上部（A1）。決定事項は小さな札だけにして、ヒントと「…」と同じ段に横に並べ、
// 押すと下のシートで全文を読める。シートは上部の列に切り取られず、画面の中に収まる。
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

const CASES = [
  { story: "guide-phase-2-step-2", labels: ["決定した課題"] },
  { story: "guide-phase-3-step-3", labels: ["決定した問い", "決定した課題"] },
];

describe.skipIf(!includeMobile).each([
  [390, 844],
  [402, 874],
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

  test.each(CASES)(
    "$story で決定事項を札だけにしてヒントと「…」の間の 1 段に収め、押すとシートで全文を読める",
    async ({ story, labels }) => {
      await page.goto(
        `${origin}/iframe.html?id=room-roomboardview--${story}&viewMode=story`,
      );
      await page.getByTestId("board-context-references").waitFor();
      await page.keyboard.press("Escape");
      const hint = await page.getByTestId("board-hint-button").boundingBox();
      const hud = await page.getByTestId("board-control-hud").boundingBox();
      // 札は横に並べて 1 段に収め、左のヒントにも右の「…」にもかからない。
      let left = (hint?.x ?? 0) + (hint?.width ?? 0);
      for (const label of labels) {
        const box = await page
          .getByRole("button", { name: label, exact: true })
          .boundingBox();
        expect(box, label).not.toBeNull();
        if (!box) continue;
        expect(box.x).toBeGreaterThanOrEqual(left);
        expect(box.height).toBeLessThanOrEqual(44);
        expect(box.y).toBeGreaterThanOrEqual(hud?.y ?? 0);
        expect(box.y + box.height).toBeLessThanOrEqual(
          (hud?.y ?? 0) + (hud?.height ?? 0),
        );
        left = box.x + box.width;
      }
      expect(left).toBeLessThanOrEqual(hud?.x ?? 0);

      for (const label of labels) {
        await page.getByRole("button", { name: label, exact: true }).tap();
        const sheet = page.getByRole("dialog", { name: label });
        await sheet.waitFor();
        // 付箋は傾けて拡大して見せるので、上の端が本文の欄で切れないようにする。
        const cut = await sheet
          .locator('[data-slot="sticky-note"]')
          .evaluate((note) => {
            const scroller = note.closest(".overflow-y-auto");
            return scroller
              ? scroller.getBoundingClientRect().top -
                  note.getBoundingClientRect().top
              : 0;
          });
        expect(cut).toBeLessThanOrEqual(0);
        const inside = await sheet.evaluate((element) => {
          const r = element.getBoundingClientRect();
          const close = element.querySelector("button");
          const c = close?.getBoundingClientRect();
          return (
            r.top >= 0 &&
            r.bottom <= innerHeight + 1 &&
            r.left >= 0 &&
            r.right <= innerWidth &&
            !!c &&
            !!close?.contains(
              document.elementFromPoint(c.x + c.width / 2, c.y + c.height / 2),
            )
          );
        });
        expect(inside).toBe(true);
        await sheet.getByRole("button", { name: "閉じる" }).tap();
        expect(await sheet.count()).toBe(0);
      }
    },
  );

  test("長い参照本文もシートの中で最後まで読め、集計とはんこが見える", async () => {
    await page.goto(
      `${origin}/iframe.html?id=room-roomboardlayout--long-reference&viewMode=story`,
    );
    const trigger = page.getByRole("button", {
      name: "決定した問い",
      exact: true,
    });
    await trigger.waitFor();
    await page.keyboard.press("Escape");
    await trigger.tap();
    const sheet = page.getByRole("dialog", { name: "決定した問い" });
    await sheet.waitFor();
    const body = sheet.getByTestId("board-reference-hmw-content");
    expect((await body.locator("p").textContent())?.length).toBe(2000);
    // 送った後に Web フォントが届くと字面が数 px 動き、ブラウザが位置を合わせて末尾から戻すので、先に待つ。
    await page.evaluate(() => document.fonts.ready);
    // キーボードでも本文に入って最後まで送れる。
    await body.focus();
    await page.keyboard.press("End");
    await expect
      .poll(() =>
        body.evaluate(
          (element) =>
            element.scrollTop + element.clientHeight >=
            element.scrollHeight - 1,
        ),
      )
      .toBe(true);
    const paragraph = await body.locator("p").boundingBox();
    const bodyBounds = await body.boundingBox();
    expect((paragraph?.y ?? 0) + (paragraph?.height ?? 0)).toBeLessThanOrEqual(
      (bodyBounds?.y ?? 0) + (bodyBounds?.height ?? 0) + 1,
    );
    expect(
      await sheet.getByRole("img", { name: /イチオシ！.*8票/ }).isVisible(),
    ).toBe(true);
    expect(
      await sheet.getByRole("status", { name: "採用済み" }).isVisible(),
    ).toBe(true);
    const note = await sheet.locator('[data-slot="sticky-note"]').boundingBox();
    expect((note?.y ?? 0) + (note?.height ?? 0)).toBeLessThanOrEqual(height);
  });
});
