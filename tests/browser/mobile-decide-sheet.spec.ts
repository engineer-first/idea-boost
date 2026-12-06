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

// スマホ縦の決定ステップ（G1）。候補をタップすると下のシートに本文と票数が出て、
// シートの「これに決める」で決まる。シートは画面の中に収まり、ほかの操作部品に隠れない。
const origin = process.env.STORYBOOK_TEST_URL ?? "http://127.0.0.1:6006";
const output = "test-results/mobile-decide-sheet";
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

// 全サイズがスマホ幅なので、スマホ幅を回さない実行では空の suite にせず skip として残す。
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

  test("候補をタップすると決めずにシートを開き、シートの中で決める", async () => {
    await page.goto(
      `${origin}/iframe.html?id=room-roomboardview--decide-on-phone&viewMode=story`,
    );
    await page.getByTestId("phase-loop-hud").waitFor();
    await page.evaluate(() => document.fonts.ready);
    // 画面の中で、ほかの部品に隠れていない候補を指で押す。
    const point = await page.evaluate(() => {
      for (const target of document.querySelectorAll<HTMLElement>(
        "[data-adopt-target]",
      )) {
        const r = target.getBoundingClientRect();
        const x = r.x + r.width / 2;
        const y = r.y + Math.min(r.height / 2, 40);
        if (x < 0 || y < 0 || x > innerWidth || y > innerHeight) continue;
        if (document.elementFromPoint(x, y) === target)
          return { x, y, label: target.getAttribute("aria-label") ?? "" };
      }
      return null;
    });
    expect(point, "押せる候補").not.toBeNull();
    if (!point) return;
    await page.touchscreen.tap(point.x, point.y);

    const sheet = page.getByRole("dialog", { name: "採用する付箋" });
    await sheet.waitFor();
    // 押した候補の本文がシートに出る。決める前なので確定の表示はまだ無い。
    const content = point.label.split(": ")[1] ?? "";
    expect(await sheet.getByTestId("board-sheet-note").textContent()).toBe(
      content,
    );
    expect(
      await page
        .getByRole("region", { name: "採用する付箋の確定状態" })
        .count(),
    ).toBe(0);
    // シートは画面の中に収まり、決めるボタンと閉じるボタンがほかの部品に隠れない。
    const decide = sheet.getByRole("button", { name: "これに決める" });
    const close = sheet.getByRole("button", { name: "閉じる" });
    for (const button of [decide, close]) {
      expect(
        await button.evaluate((element) => {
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
        }),
      ).toBe(true);
      const box = await button.boundingBox();
      expect(box?.height ?? 0).toBeGreaterThanOrEqual(36);
    }
    await page.screenshot({ path: `${output}/${width}-sheet.png` });

    await decide.tap();
    const decision = page.getByRole("region", {
      name: "採用する付箋の確定状態",
    });
    await decision.waitFor();
    expect(await decision.textContent()).toContain(content);
    expect(await sheet.count()).toBe(0);
  });

  test("閉じると決めずに採用の選択へ戻る", async () => {
    await page.goto(
      `${origin}/iframe.html?id=room-roomboardview--decide-on-phone&viewMode=story`,
    );
    await page.getByTestId("phase-loop-hud").waitFor();
    const candidate = page.locator("[data-adopt-target]").first();
    await candidate.evaluate((element) => (element as HTMLElement).click());
    const sheet = page.getByRole("dialog", { name: "採用する付箋" });
    await sheet.waitFor();
    await sheet.getByRole("button", { name: "閉じる" }).tap();
    expect(await sheet.count()).toBe(0);
    expect(await page.locator("[data-adopt-target]").count()).toBeGreaterThan(
      0,
    );
    expect(
      await page
        .getByRole("region", { name: "採用する付箋の確定状態" })
        .count(),
    ).toBe(0);
  });
});
