import { type Browser, chromium, type Page } from "playwright";
import { afterAll, afterEach, beforeAll, describe, expect, test } from "vitest";
import { includeMobile } from "./viewports";

// スマホ縦のステップの案内は、スライドを送っても枠の高さを変えない。
// 中身の短いスライドでも、上に詰めて下に大きな空白を残さず、残りの高さを絵で埋める。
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
  test("短いスライドの中身は、枠の上下の中央にある", async () => {
    const context = await browser.newContext({
      viewport: { width, height },
      hasTouch: true,
      isMobile: true,
      reducedMotion: "reduce",
    });
    page = await context.newPage();
    page.setDefaultTimeout(5000);
    await page.goto(
      `${origin}/iframe.html?id=room-steponeonboardingslide--first-visit&viewMode=story`,
    );
    const content = page.getByTestId("step-one-onboarding-slide-content");
    await content.waitFor();
    await expect
      .poll(() => content.getAttribute("data-slide-transition"))
      .toBe("idle");
    const space = await content.evaluate((element) => {
      // 今のスライド（送る途中の次のスライドは aria-hidden）。スマホ縦では中身がスクロールする。
      const slide = [...element.querySelectorAll<HTMLElement>("div")].find(
        (div) =>
          !div.closest("[aria-hidden=true]") &&
          getComputedStyle(div).overflowY === "auto",
      );
      if (!slide) return null;
      const frame = slide.getBoundingClientRect();
      const children = [...slide.children].map((child) =>
        child.getBoundingClientRect(),
      );
      const top = Math.min(...children.map((r) => r.top));
      const bottom = Math.max(...children.map((r) => r.bottom));
      return { above: top - frame.top, below: frame.bottom - bottom };
    });
    expect(space, "スライドの枠").not.toBeNull();
    if (!space) return;
    expect(Math.abs(space.above)).toBeLessThanOrEqual(1);
    expect(Math.abs(space.below)).toBeLessThanOrEqual(1);
  });
});
