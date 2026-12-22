import { type Browser, chromium } from "playwright";
import { afterAll, beforeAll, expect, test } from "vitest";

const origin = process.env.STORYBOOK_TEST_URL ?? "http://127.0.0.1:6006";
let browser: Browser;
beforeAll(async () => {
  browser = await chromium.launch();
});
afterAll(async () => {
  await browser?.close();
});

async function openStory(reducedMotion: "reduce" | "no-preference") {
  const page = await browser.newPage({
    viewport: { width: 1280, height: 800 },
    reducedMotion,
  });
  await page.goto(`${origin}/iframe.html?id=ui-dialog--default&viewMode=story`);
  await page.getByRole("button", { name: "メニューを開く" }).waitFor();
  return page;
}

const SURFACES = "[role=dialog],[role=alertdialog]";

for (const reducedMotion of ["no-preference", "reduce"] as const) {
  test(`閉じた面は薄くなってから画面に残らず、フォーカスが開いたボタンへ戻る（prefers-reduced-motion: ${reducedMotion}）`, async () => {
    const page = await openStory(reducedMotion);
    try {
      for (const name of [
        "確認を開く",
        "狭い確認を開く",
        "入力を開く",
        "メニューを開く",
      ]) {
        const trigger = page.getByRole("button", { name, exact: true });
        await trigger.click();
        const surface = page.locator(SURFACES);
        await surface.waitFor();
        // 閉じる指示の次の描画でまだ残っていれば、一瞬で消えずに薄くなっている。
        const stayed = await surface.evaluateHandle((element) => ({
          result: new Promise<boolean>((resolve) => {
            new MutationObserver((_, observer) => {
              if (element.getAttribute("data-state") !== "closed") return;
              observer.disconnect();
              requestAnimationFrame(() =>
                requestAnimationFrame(() => resolve(element.isConnected)),
              );
            }).observe(element, { attributeFilter: ["data-state"] });
          }),
        }));
        await page.keyboard.press("Escape");
        expect(await stayed.evaluate(({ result }) => result), name).toBe(true);
        await surface.waitFor({ state: "detached" });
        expect(
          await page.locator("[data-slot$=overlay]").count(),
          `${name}の暗幕`,
        ).toBe(0);
        await expect
          .poll(() =>
            trigger.evaluate((element) => element === document.activeElement),
          )
          .toBe(true);
      }
    } finally {
      await page.close();
    }
  });
}

test("閉じかけのメニューを開き直すと、消えてから出直さず、その時の濃さから戻る", async () => {
  const page = await openStory("no-preference");
  try {
    const trigger = page.getByRole("button", {
      name: "メニューを開く",
      exact: true,
    });
    await trigger.click();
    const menu = page.getByRole("dialog");
    await menu.waitFor();
    const { closing, reopened } = await trigger.evaluate(async (button) => {
      const surface = document.querySelector("[role=dialog]");
      if (!surface) throw new Error("メニューがありません");
      const frame = () => new Promise((done) => requestAnimationFrame(done));
      const opacity = () => Number(getComputedStyle(surface).opacity);
      await Promise.all(surface.getAnimations().map((item) => item.finished));
      (button as HTMLElement).click();
      while (opacity() > 0.8) await frame();
      const closing = opacity();
      (button as HTMLElement).click();
      await frame();
      return { closing, reopened: opacity() };
    });
    expect(closing).toBeGreaterThan(0);
    expect(closing).toBeLessThan(1);
    // 0 からの出直しでも、端（1）への飛びでもない。
    expect(reopened).toBeGreaterThan(closing * 0.5);
    expect(reopened).toBeLessThan(1);
    await expect
      .poll(() => menu.evaluate((element) => getComputedStyle(element).opacity))
      .toBe("1");
  } finally {
    await page.close();
  }
});
