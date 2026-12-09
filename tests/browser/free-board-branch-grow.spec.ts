import { type Browser, chromium, type Page } from "playwright";
import { afterAll, afterEach, beforeAll, describe, expect, test } from "vitest";
import { boxOf, overlaps } from "./geometry";
import { sizes } from "./viewports";

// フリーボードで枝を伸ばすとき、選んだ付箋のすぐ上に兄弟の付箋があっても、
// 操作の列と枝の先に書く欄はほかの付箋に重ならず、本文を隠さない（Tab で 2 段目へ下りた後と同じ並び）。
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

describe.each(sizes([390, 844], [1024, 768], [1440, 900]))(
  "%i×%i",
  (width, height) => {
    test("枝の先に書く欄と操作の列が、上の兄弟の付箋に重ならない", async () => {
      const mobile = width < 640;
      const context = await browser.newContext({
        viewport: { width, height },
        hasTouch: mobile,
        isMobile: mobile,
        reducedMotion: "reduce",
      });
      page = await context.newPage();
      page.setDefaultTimeout(5000);
      await page.goto(
        `${origin}/iframe.html?id=room-roomboardview--free-board-branch-grow-below-sibling&viewMode=story`,
      );
      const input = await boxOf(
        page.getByRole("textbox", { name: "枝の先に書く" }),
      );
      const toolbar = await boxOf(
        page.getByRole("toolbar", { name: "選んだ付箋" }),
      );
      // 上の兄弟の付箋と、狭い画面で操作を左へ寄せたときにかかる親の付箋。
      for (const id of ["branch-above", "branch-root"]) {
        const note = await boxOf(page.getByTestId(`board-note-${id}`));
        expect(overlaps(input, note), id).toBe(false);
        expect(overlaps(toolbar, note), id).toBe(false);
      }
      // 下に出しても、盤面の下の付箋を書く欄に重ならない。
      const composer = await boxOf(page.getByTestId("free-board-composer"));
      expect(overlaps(input, composer)).toBe(false);
      expect(overlaps(toolbar, composer)).toBe(false);
    });
  },
);

describe.each(sizes([390, 844], [1440, 900]))("%i×%i", (width, height) => {
  test("枝を伸ばすを押して書く欄を開いても、押した操作の列は動かない", async () => {
    const mobile = width < 640;
    const context = await browser.newContext({
      viewport: { width, height },
      hasTouch: mobile,
      isMobile: mobile,
      reducedMotion: "reduce",
    });
    page = await context.newPage();
    page.setDefaultTimeout(5000);
    await page.goto(
      `${origin}/iframe.html?id=room-roomboardview--free-board-branch-grow-near-sibling&viewMode=story`,
    );
    await page.getByTestId("board-note-branch-selected").click({
      position: { x: 30, y: 60 },
    });
    const toolbar = page.getByRole("toolbar", { name: "選んだ付箋" });
    const before = await boxOf(toolbar);
    await page.getByRole("button", { name: "枝を伸ばす" }).click();
    await page.getByRole("textbox", { name: "枝の先に書く" }).waitFor();
    const after = await boxOf(toolbar);
    expect(after.y).toBe(before.y);
  });
});

// 背の低い画面で下に出すと盤面の下の付箋を書く欄にかかるときは、下には出さない。
describe.each(sizes([1024, 700], [1280, 720]))("%i×%i", (width, height) => {
  test("枝の先に書く欄と操作の列が、下の付箋を書く欄に重ならない", async () => {
    const context = await browser.newContext({
      viewport: { width, height },
      reducedMotion: "reduce",
    });
    page = await context.newPage();
    page.setDefaultTimeout(5000);
    await page.goto(
      `${origin}/iframe.html?id=room-roomboardview--free-board-branch-grow-below-sibling&viewMode=story`,
    );
    const input = await boxOf(
      page.getByRole("textbox", { name: "枝の先に書く" }),
    );
    const toolbar = await boxOf(
      page.getByRole("toolbar", { name: "選んだ付箋" }),
    );
    const composer = await boxOf(page.getByTestId("free-board-composer"));
    expect(overlaps(input, composer)).toBe(false);
    expect(overlaps(toolbar, composer)).toBe(false);
  });
});
