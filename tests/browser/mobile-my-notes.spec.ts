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
import { overlaps } from "./geometry";
import { includeMobile } from "./viewports";

// スマホ縦の共有の自分の番（案 B）。出していない自分の付箋を画面の下に横 1 列で並べ、
// 押すか上へはらうと、見えている盤面へ出す。横へ送っても出さない。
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
    await page.getByTestId("phone-own-notes-strip").waitFor();
    await page.evaluate(() => document.fonts.ready);
    await page.keyboard.press("Escape");
  });

  const stripNote = (index: number) =>
    page.getByTestId("phone-own-notes-strip").getByRole("button").nth(index);

  async function touchPath(
    from: { x: number; y: number },
    to: { x: number; y: number },
  ) {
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
    await touch("touchStart", from.x, from.y);
    for (let step = 1; step <= 8; step += 1)
      await touch(
        "touchMove",
        from.x + ((to.x - from.x) * step) / 8,
        from.y + ((to.y - from.y) * step) / 8,
      );
    await touch("touchEnd", to.x, to.y);
  }

  test("自分の付箋は画面の下に並び、シートと説明の文は出さない", async () => {
    const strip = await page.getByTestId("phone-own-notes-strip").boundingBox();
    if (!strip) throw new Error("帯の位置が取れません");
    expect(strip.y + strip.height).toBeLessThanOrEqual(height);
    expect(strip.y).toBeGreaterThan(height / 2);
    const note = await stripNote(0).boundingBox();
    expect(note?.width ?? 0).toBeGreaterThanOrEqual(140);
    expect(await page.getByTestId("private-notes-toolbar").count()).toBe(0);
    expect(await page.getByText("自分だけに表示").count()).toBe(0);
    await page.screenshot({ path: `${output}/${width}-strip.png` });
  });

  test("付箋を押すと、見えている盤面へ出す", async () => {
    const noteId = await stripNote(0).getAttribute("data-note-id");
    if (!noteId) throw new Error("付箋が取れません");
    await stripNote(0).tap();
    const shared = page.getByTestId(`board-note-${noteId}`);
    await shared.waitFor();
    const placed = await shared.boundingBox();
    const strip = await page.getByTestId("phone-own-notes-strip").boundingBox();
    if (!placed || !strip) throw new Error("位置が取れません");
    // 出した付箋は画面の中で、下の帯にも上の帯にも隠れない。
    expect(placed.y).toBeGreaterThanOrEqual(0);
    expect(placed.y + placed.height).toBeLessThanOrEqual(strip.y);
    const bar = await page.getByTestId("board-phone-step-bar").boundingBox();
    if (bar) expect(overlaps(placed, bar)).toBe(false);
    // 出した付箋は帯から消え、盤面の付箋の操作シートを重ねない。
    await expect
      .poll(() =>
        page
          .getByTestId("phone-own-notes-strip")
          .locator(`[data-note-id="${noteId}"]`)
          .count(),
      )
      .toBe(0);
    expect(await page.getByRole("dialog", { name: "選んだ付箋" }).count()).toBe(
      0,
    );
    await page.screenshot({ path: `${output}/${width}-published.png` });
  });

  test("付箋を上へはらっても出し、横へ送っても出さない", async () => {
    const center = async (index: number) => {
      const note = stripNote(index);
      const id = await note.getAttribute("data-note-id");
      const box = await note.boundingBox();
      if (!box || !id) throw new Error("付箋が取れません");
      return { id, x: box.x + box.width / 2, y: box.y + box.height / 2 };
    };
    const first = await center(0);
    await touchPath(first, { x: first.x, y: first.y - 90 });
    await page.getByTestId(`board-note-${first.id}`).waitFor();

    // 出した付箋が帯から消えた後の、先頭の付箋を横へ送る。
    await expect.poll(async () => (await center(0)).id).not.toBe(first.id);
    const next = await center(0);
    await touchPath(next, { x: next.x - 120, y: next.y });
    await page.waitForTimeout(300);
    expect(await page.getByTestId(`board-note-${next.id}`).count()).toBe(0);
  });
});
