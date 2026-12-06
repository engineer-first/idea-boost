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

// スマホ縦のマイ付箋（B1）。共有のステップでは、マイ付箋を右の欄ではなく画面下のシートに出し、
// 少しだけ見せる・全部見せるを切り替える。自分の番には、選んだ付箋を「この付箋を出す」で
// 見えている盤面へ出せる。盤面へドラッグして出す操作も残る。
const origin = process.env.STORYBOOK_TEST_URL ?? "http://127.0.0.1:6006";
const output = "test-results/mobile-my-notes";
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

type Box = { x: number; y: number; width: number; height: number };

function overlaps(a: Box, b: Box): boolean {
  return (
    a.x < b.x + b.width &&
    b.x < a.x + a.width &&
    a.y < b.y + b.height &&
    b.y < a.y + a.height
  );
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
      `${origin}/iframe.html?id=room-roomboardview--share-my-notes-on-phone&viewMode=story`,
    );
    await page.getByTestId("private-notes-toolbar").waitFor();
    await page.evaluate(() => document.fonts.ready);
    await page.keyboard.press("Escape");
  });

  test("マイ付箋は画面下のシートで、少しだけ見せる・全部見せるを切り替える", async () => {
    const toolbar = page.getByTestId("private-notes-toolbar");
    expect(await toolbar.getAttribute("data-sheet")).toBe("true");
    const sheet = await toolbar.boundingBox();
    if (!sheet) throw new Error("シートの位置が取れません");
    // 左右いっぱいで、盤面の下半分に収まる。下の道具の段には重ならない。
    expect(sheet.width).toBeGreaterThan(width - 40);
    expect(sheet.y).toBeGreaterThan(height / 2);
    const tools = await page.getByTestId("canvas-zoom-hud").boundingBox();
    if (tools) expect(overlaps(sheet, tools)).toBe(false);
    // 少しだけ見せる間も、付箋は 1 枚見えている。
    const firstNote = page
      .getByTestId("private-notes-list")
      .getByTestId("note-card")
      .first();
    expect(await firstNote.isVisible()).toBe(true);
    await page.screenshot({ path: `${output}/${width}-peek.png` });

    const toggle = page.getByRole("button", { name: "マイ付箋を全部見る" });
    await toggle.tap();
    await expect.poll(() => toggle.getAttribute("aria-expanded")).toBe("true");
    const expanded = await toolbar.boundingBox();
    expect(expanded?.height ?? 0).toBeGreaterThan(sheet.height);
    // 全部見せても、発表の案内には重ならない。
    const announcement = await page
      .getByTestId("sharing-current-presenter")
      .boundingBox();
    if (announcement && expanded)
      expect(overlaps(expanded, announcement)).toBe(false);
    await page.screenshot({ path: `${output}/${width}-full.png` });
  });

  test("つまみを指で引き上げると全部見せ、引き下げると少しだけ見せる。盤面は動かない", async () => {
    const toolbar = page.getByTestId("private-notes-toolbar");
    const handle = toolbar.getByRole("button", { name: "マイ付箋を全部見る" });
    const box = await handle.boundingBox();
    if (!box) throw new Error("つまみの位置が取れません");
    const camera = () =>
      page.getByTestId("board-canvas").evaluate(async (element) => {
        // カメラは rAF で反映するため、遅れて動く場合も待つ。
        await new Promise<void>((resolve) =>
          requestAnimationFrame(() => requestAnimationFrame(() => resolve())),
        );
        return element.style.transform;
      });
    const before = await camera();
    const cdp = await page.context().newCDPSession(page);
    const swipe = async (fromY: number, toY: number) => {
      const x = box.x + box.width / 2;
      const touch = (
        type: "touchStart" | "touchMove" | "touchEnd",
        y: number,
      ) =>
        cdp.send("Input.dispatchTouchEvent", {
          type,
          touchPoints: type === "touchEnd" ? [] : [{ x, y, id: 1 }],
        });
      await touch("touchStart", fromY);
      for (let step = 1; step <= 8; step += 1)
        await touch("touchMove", fromY + ((toY - fromY) * step) / 8);
      await touch("touchEnd", toY);
    };
    const y = box.y + box.height / 2;
    await swipe(y, y - 120);
    await expect.poll(() => toolbar.getAttribute("data-expanded")).toBe("true");
    await page.screenshot({ path: `${output}/${width}-swipe-up.png` });
    const expanded = await handle.boundingBox();
    if (!expanded) throw new Error("つまみの位置が取れません");
    const top = expanded.y + expanded.height / 2;
    await swipe(top, top + 120);
    await expect
      .poll(() => toolbar.getAttribute("data-expanded"))
      .toBe("false");
    // つまみを引いても、盤面のパンやピンチにはならない。
    expect(await camera()).toBe(before);
  });

  test("選んだマイ付箋を「この付箋を出す」で、見えている盤面へ出す", async () => {
    const list = page.getByTestId("private-notes-list");
    const firstNote = list.getByTestId("note-card").first();
    const noteId = await firstNote.getAttribute("data-note-id");
    const box = await firstNote.boundingBox();
    if (!box || !noteId) throw new Error("マイ付箋が取れません");
    await page.touchscreen.tap(box.x + box.width / 2, box.y + 40);
    const publish = page.getByRole("button", { name: "この付箋を出す" });
    await publish.waitFor();
    expect((await publish.boundingBox())?.height ?? 0).toBeGreaterThanOrEqual(
      44,
    );
    await publish.tap();

    const shared = page.getByTestId(`board-note-${noteId}`);
    await shared.waitFor();
    const placed = await shared.boundingBox();
    const sheet = await page.getByTestId("private-notes-toolbar").boundingBox();
    if (!placed || !sheet) throw new Error("位置が取れません");
    // 出した付箋は画面の中で、シートにも発表の案内にも隠れない。
    expect(placed.y).toBeGreaterThanOrEqual(0);
    expect(placed.y + placed.height).toBeLessThanOrEqual(sheet.y);
    const announcement = await page
      .getByTestId("sharing-current-presenter")
      .boundingBox();
    if (announcement) expect(overlaps(placed, announcement)).toBe(false);
    // 出した付箋を選んだままにせず、盤面の付箋の操作シートを重ねない。
    expect(await page.getByRole("dialog", { name: "選んだ付箋" }).count()).toBe(
      0,
    );
    await page.screenshot({ path: `${output}/${width}-published.png` });
  });

  test("1 段だけ見せているシートから、指で盤面へ引き出して出せる", async () => {
    const firstNote = page
      .getByTestId("private-notes-list")
      .getByTestId("note-card")
      .first();
    const noteId = await firstNote.getAttribute("data-note-id");
    const box = await firstNote.boundingBox();
    const sheet = await page.getByTestId("private-notes-toolbar").boundingBox();
    if (!box || !noteId || !sheet) throw new Error("位置が取れません");
    const start = { x: box.x + box.width / 2, y: box.y + 40 };
    const end = { x: width / 2, y: sheet.y - 120 };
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
    await touch("touchStart", start.x, start.y);
    for (let step = 1; step <= 12; step += 1)
      await touch(
        "touchMove",
        start.x + ((end.x - start.x) * step) / 12,
        start.y + ((end.y - start.y) * step) / 12,
      );
    await touch("touchEnd", 0, 0);
    await page.getByTestId(`board-note-${noteId}`).waitFor();
  });
});
