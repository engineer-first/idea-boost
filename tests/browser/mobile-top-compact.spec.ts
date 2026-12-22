import { mkdir } from "node:fs/promises";
import { type Browser, chromium, type Page } from "playwright";
import { afterAll, afterEach, beforeAll, describe, expect, test } from "vitest";
import { type Box, boxOf, overlaps } from "./geometry";
import { includeMobile } from "./viewports";

// スマホ縦の上段（A1 の残り）。上の操作を 1 行に収め、先生の吹き出しと「進め方」は
// 現在地の右の小さなボタンからシートで出す。タイマーは上端のゲージにし、発表の案内・盤面を上へ詰める。
const origin = process.env.STORYBOOK_TEST_URL ?? "http://127.0.0.1:6006";
const output = "test-results/mobile-top-compact";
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

async function open(width: number, height: number, story: string) {
  const context = await browser.newContext({
    viewport: { width, height },
    hasTouch: true,
    isMobile: true,
    reducedMotion: "reduce",
  });
  page = await context.newPage();
  page.setDefaultTimeout(5000);
  await page.goto(
    `${origin}/iframe.html?id=room-roomboardview--${story}&viewMode=story`,
  );
  await page.getByTestId("board-control-hud").waitFor();
  await page.evaluate(() => document.fonts.ready);
  await page.keyboard.press("Escape");
}

function box(testId: string): Promise<Box> {
  return boxOf(page.getByTestId(testId).first());
}

describe.skipIf(!includeMobile).each([
  [360, 740],
  [390, 844],
  [430, 932],
])("%i×%i", (width, height) => {
  test.each([
    "phone-free-board-presenting",
    "phone-free-board-presenting-timer",
  ])(
    "フリーボードで発表しているときも（%s）、上の操作は 1 行で画面に収まり、「次の人へ」を押せる",
    async (story) => {
      await open(width, height, story);
      const hud = await box("board-control-hud");
      expect(hud.height).toBeLessThanOrEqual(60);
      expect(hud.x + hud.width).toBeLessThanOrEqual(width);
      const next = page.getByRole("button", { name: "次の人へ" });
      const nextBox = await next.boundingBox();
      if (!nextBox) throw new Error("「次の人へ」が表示されていません");
      expect(nextBox.width).toBeGreaterThanOrEqual(40);
      expect(nextBox.x + nextBox.width).toBeLessThanOrEqual(width);
      const menu = await page
        .getByRole("button", { name: "ルームメニューを開く" })
        .boundingBox();
      if (!menu) throw new Error("ルームメニューが表示されていません");
      expect(menu.x + menu.width).toBeLessThanOrEqual(width);
      await page.screenshot({
        path: `${output}/${width}-${story}.png`,
      });
    },
  );

  // 英語はフェーズの名前が長い。帯の右端の操作が、帯からも画面からもはみ出さない（対応するスマホ縦は 390px から）。
  // 文字の幅は書体で変わる（手元と CI でも違う）ので、字の間を広げて幅を増やしても収まることを見る。
  describe.skipIf(width < 390).each([
    ["phone-final-decision-english", /^Complete/],
    ["phone-final-decision-time-up-english", /^Complete/],
    ["phone-sharing-english", /^Next/],
    ["phone-sharing-reclaim-english", /^Back/],
  ] as const)("英語でも（%s）", (story, name) => {
    test.each([
      ["そのままの書体", 0],
      ["幅の広い書体", 0.08],
    ] as const)(
      "%sで、帯の右端の操作は帯の中に収まる",
      async (_font, spacing) => {
        await open(width, height, story);
        const bar = page.getByTestId("board-phone-step-bar");
        await page.addStyleTag({
          content: `[data-testid="board-phone-step-bar"] * { letter-spacing: ${spacing}em !important; }`,
        });
        await page.screenshot({
          path: `${output}/${width}-${story}-${spacing}.png`,
        });
        const barBox = await boxOf(bar);
        const action = await boxOf(bar.getByRole("button", { name }));
        const phases = await boxOf(page.getByTestId("phase-step-trail-phase"));
        expect(action.x + action.width).toBeLessThanOrEqual(
          barBox.x + barBox.width,
        );
        expect(phases.x).toBeGreaterThanOrEqual(barBox.x);
        expect(phases.x + phases.width).toBeLessThanOrEqual(
          barBox.x + barBox.width,
        );
        // 詰めても、ステップの絵とフェーズの名前に重ならない。
        expect(overlaps(action, phases)).toBe(false);
        let roomLeft = false;
        for (const step of await bar.locator("[data-step-key]").all()) {
          const box = await boxOf(step);
          expect(overlaps(action, box)).toBe(false);
          // 絵（20px）より細くしない。
          expect(box.width).toBeGreaterThanOrEqual(20);
          if (box.width > 20.5 && box.width < 40) roomLeft = true;
        }
        // 絵のタイルにまだ詰める余地がある間は、今のステップの名前を「…」にしない。
        const lacking = await bar
          .locator('[data-state="current"] [class*="name"]')
          .evaluate((element) => {
            const text = document.createRange();
            text.selectNodeContents(element);
            return (
              text.getBoundingClientRect().width -
              element.getBoundingClientRect().width
            );
          });
        if (roomLeft) expect(lacking).toBeLessThanOrEqual(0);
      },
    );
  });

  test("共有のステップで、上の操作は 1 行、先生は小さなボタンになり、タイマーは上端のゲージになって発表の案内に重ならない", async () => {
    await open(width, height, "idea-map-workspace");
    // 上の操作（次の人へ・発表中・…）は 1 行に収まる。
    const hud = await box("board-control-hud");
    expect(hud.height).toBeLessThanOrEqual(60);
    // 盤面の上に吹き出しの段を作らない。
    expect(await page.getByTestId("board-character").count()).toBe(0);
    const hint = page.getByRole("button", { name: "ヒントと進め方" });
    expect((await hint.boundingBox())?.height ?? 0).toBeGreaterThanOrEqual(40);
    // タイマーは画面の上端のゲージになり、上の操作より上に収まる（浮いた丸い時計は出さない）。
    expect(await page.getByTestId("timer-floating").count()).toBe(0);
    const timer = await box("timer-gauge");
    expect(timer.y + timer.height).toBeLessThanOrEqual(hud.y);
    // 順番の案内は出さず、今の発表者は上の帯の右端で示す（案 B）。
    expect(await page.getByTestId("sharing-current-presenter").count()).toBe(0);
    // ステップが 5 つ並んでも、右端の「次の人へ」は画面の中に収まる（対応するスマホ縦は 390px から）。
    if (width >= 390) {
      const next = await boxOf(
        page
          .getByTestId("board-phone-step-bar")
          .getByRole("button", { name: "次の人へ" }),
      );
      expect(next.x + next.width).toBeLessThanOrEqual(width - 12);
    }
    for (const chip of await page
      .getByTestId("board-context-references")
      .getByRole("button")
      .all()) {
      const chipBox = await chip.boundingBox();
      if (chipBox) expect(overlaps(timer, chipBox)).toBe(false);
    }
    await page.screenshot({ path: `${output}/${width}-3-2.png` });

    await hint.tap();
    const sheet = page.getByRole("dialog", { name: "ヒント" });
    await sheet.waitFor();
    await page.screenshot({ path: `${output}/${width}-hint.png` });
    await sheet.getByRole("button", { name: "進め方を見る" }).tap();
    await expect.poll(() => sheet.count()).toBe(0);
    await page.getByRole("dialog").first().waitFor();
    await page.screenshot({ path: `${output}/${width}-guide.png` });
  });
});
