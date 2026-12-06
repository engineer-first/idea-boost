import { mkdir } from "node:fs/promises";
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

// スマホ縦で共有の付箋を直す（C1）。付箋をタップで選ぶと下のシートに「直す」が出て、
// 押すと盤面の倍率に左右されない大きなカードで直せる。指で引けば今までどおり動かせる。
const origin = process.env.STORYBOOK_TEST_URL ?? "http://127.0.0.1:6006";
const output = "test-results/mobile-note-edit";
let browser: Browser;
let page: Page;
beforeAll(async () => {
  await mkdir(output, { recursive: true });
  browser = await chromium.launch();
});
afterAll(async () => {
  await browser?.close();
});
afterEach(async () => {
  await page?.context().close();
});

type Target = { id: string; x: number; y: number };

// 画面の中で、ほかの部品に隠れていない付箋の面の点を探す。
async function findNote(): Promise<Target | null> {
  return page.evaluate(() => {
    for (const card of document.querySelectorAll<HTMLElement>(
      "[data-testid='note-card'][data-note-id]",
    )) {
      const r = card.getBoundingClientRect();
      const x = r.x + r.width / 2;
      const y = r.y + r.height * 0.4;
      if (x < 8 || y < 8 || x > innerWidth - 8 || y > innerHeight - 8) continue;
      const hit = document.elementFromPoint(x, y);
      if (hit && card.contains(hit))
        return { id: card.dataset.noteId ?? "", x, y };
    }
    return null;
  });
}

async function isUncovered(
  locator: ReturnType<Page["locator"]>,
): Promise<boolean> {
  return locator.evaluate((element) => {
    const r = element.getBoundingClientRect();
    return (
      r.x >= 0 &&
      r.y >= 0 &&
      r.right <= innerWidth &&
      r.bottom <= innerHeight &&
      element.contains(
        document.elementFromPoint(r.x + r.width / 2, r.y + r.height / 2),
      )
    );
  });
}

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
    await page.goto(
      `${origin}/iframe.html?id=room-roomboardview--edit-note-on-phone&viewMode=story`,
    );
    await page.getByTestId("note-card").first().waitFor();
    await page.evaluate(() => document.fonts.ready);
    await page.keyboard.press("Escape");
  });

  test("付箋をタップで選び、シートの「直す」から大きなカードで直す", async () => {
    const note = await findNote();
    expect(note, "押せる付箋").not.toBeNull();
    if (!note) return;
    await page.touchscreen.tap(note.x, note.y);
    const sheet = page.getByRole("dialog", { name: "選んだ付箋" });
    await sheet.waitFor();
    const edit = sheet.getByRole("button", { name: "直す" });
    expect(await isUncovered(edit)).toBe(true);
    expect((await edit.boundingBox())?.height ?? 0).toBeGreaterThanOrEqual(44);
    await page.screenshot({ path: `${output}/${width}-sheet.png` });

    await edit.tap();
    const editor = page.getByRole("textbox", { name: "付箋を直す" });
    await editor.waitFor();
    // iOS が入力欄へ寄せて拡大しないよう、文字は 16px 以上にする。
    expect(
      await editor.evaluate((element) =>
        Number.parseFloat(getComputedStyle(element).fontSize),
      ),
    ).toBeGreaterThanOrEqual(16);
    expect(
      await editor.evaluate((element) => element === document.activeElement),
    ).toBe(true);
    await editor.fill("スマホで直した本文");
    const done = page.getByRole("button", { name: "完了" });
    expect(await isUncovered(done)).toBe(true);
    await page.screenshot({ path: `${output}/${width}-editing.png` });
    await done.tap();

    await expect
      .poll(() =>
        page
          .locator(`[data-testid='note-card'][data-note-id='${note.id}']`)
          .getByRole("textbox")
          .inputValue(),
      )
      .toBe("スマホで直した本文");
    expect(await editor.count()).toBe(0);
    // 直した後もシートは残り、直した本文が出る。
    expect(await sheet.getByTestId("board-sheet-note").textContent()).toBe(
      "スマホで直した本文",
    );
    await sheet.getByRole("button", { name: "閉じる" }).tap();
    expect(await sheet.count()).toBe(0);
    // 閉じたら、直した付箋へフォーカスを戻す（キーボード・読み上げで続けられる）。
    await expect
      .poll(() =>
        page
          .locator(`[data-testid='note-card'][data-note-id='${note.id}']`)
          .evaluate((card) => card.contains(document.activeElement)),
      )
      .toBe(true);
  });

  test("指で引けば今までどおり付箋を動かせる", async () => {
    // 移動の処理まで持つ story（1-2 共有）で確かめる。
    await page.goto(
      `${origin}/iframe.html?id=room-roomboardview--canvas-input-sharing&viewMode=story`,
    );
    await page.getByTestId("note-card").first().waitFor();
    await page.evaluate(() => document.fonts.ready);
    await page.keyboard.press("Escape");
    const note = await findNote();
    expect(note, "押せる付箋").not.toBeNull();
    if (!note) return;
    const wrapper = page.getByTestId(`board-note-${note.id}`);
    const position = () =>
      wrapper.evaluate(
        (element) => `${element.style.left},${element.style.top}`,
      );
    const before = await position();
    const cdp = await page.context().newCDPSession(page);
    const touch = (
      type: "touchStart" | "touchMove" | "touchEnd",
      x: number,
      y: number,
    ) =>
      cdp.send("Input.dispatchTouchEvent", {
        type,
        touchPoints: type === "touchEnd" ? [] : [{ x, y, id: 1 }],
      });
    await touch("touchStart", note.x, note.y);
    for (let step = 1; step <= 8; step += 1)
      await touch("touchMove", note.x + step * 6, note.y + step * 10);
    await touch("touchEnd", 0, 0);
    await expect.poll(position).not.toBe(before);
  });
});
