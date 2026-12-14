import { type Browser, chromium, type Page } from "playwright";
import { afterAll, afterEach, beforeAll, describe, expect, test } from "vitest";
import { boxOf, overlaps } from "./geometry";
import { sizes } from "./viewports";

// フリーボードで枝を伸ばすとき、すぐ上に兄弟の付箋がある 2 段目の付箋から出した子の書きかけは、
// ほかの付箋と盤面の下の付箋を書く欄に重ならず、本文を隠さない（Tab で 2 段目へ下りた後と同じ並び）。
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

describe.each(
  sizes([390, 844], [1024, 768], [1024, 700], [1280, 720], [1440, 900]),
)("%i×%i", (width, height) => {
  test("枝の先の書きかけが、ほかの付箋と付箋を書く欄に重ならない", async () => {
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
    // 書きかけが出るのを待ってから、そのまま書けるか（フォーカスが入っているか）を見る。
    const textbox = page.getByRole("textbox", { name: "枝の先に書く" });
    await textbox.waitFor();
    await expect
      .poll(
        () => textbox.evaluate((element) => element === document.activeElement),
        { timeout: 5000 },
      )
      .toBe(true);
    const draft = await boxOf(page.getByTestId("branch-draft-note"));
    for (const id of ["branch-above", "branch-root", "branch-selected"]) {
      const note = await boxOf(page.getByTestId(`board-note-${id}`));
      expect(overlaps(draft, note), id).toBe(false);
    }
    // 下に出しても、盤面の下の付箋を書く欄に隠れない。
    const composer = await boxOf(page.getByTestId("free-board-composer"));
    expect(overlaps(draft, composer)).toBe(false);
  });
});
