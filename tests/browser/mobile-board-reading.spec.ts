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
import { type Box, boxOf, overlaps } from "./geometry";
import { includeMobile } from "./viewports";

// スマホ縦で招待から入った参加者が、ボードを見るだけで今のステップと残り時間を追えること（#1289）。
const origin = process.env.STORYBOOK_TEST_URL ?? "http://127.0.0.1:6006";
let browser: Browser;
let page: Page;
beforeAll(async () => {
  browser = await chromium.launch();
});
beforeEach(async () => {
  page = await browser.newPage({ viewport: { width: 360, height: 740 } });
  page.setDefaultTimeout(5000);
});
afterEach(async () => {
  await page?.close();
});
afterAll(async () => {
  await browser?.close();
});

function box(testId: string): Promise<Box> {
  return boxOf(page.getByTestId(testId).first());
}

// 個人作業（各フェーズの Step 1）は入力欄との配置を別の検査で確かめる。
const STEPS: [phase: number, step: number][] = [
  [1, 2],
  [1, 3],
  [1, 4],
  [1, 5],
  [2, 2],
  [2, 3],
  [2, 4],
  [3, 2],
  [3, 3],
  [3, 4],
  [3, 5],
];

// 全サイズがスマホ幅なので、スマホ幅を回さない実行では空の suite にせず skip として残す。
describe.skipIf(!includeMobile).each([
  [360, 740],
  [430, 932],
])("%i×%i", (width, height) => {
  test.each(STEPS)(
    "フェーズ%i Step %i でヒントは上の帯の下の小さなボタンになり、タイマーが上の帯・決定事項に重ならない",
    async (phase, step) => {
      await page.setViewportSize({ width, height });
      await page.goto(
        `${origin}/iframe.html?id=room-roomboardview--guide-phase-${phase}-step-${step}&viewMode=story`,
      );
      await page.getByTestId("board-control-hud").waitFor();
      await page.keyboard.press("Escape");
      await page.evaluate(() => document.fonts.ready);
      // スマホ縦では盤面の上に吹き出しの段を作らず、ヒントと進め方はボタンからシートで出す。
      expect(await page.getByTestId("board-character").count()).toBe(0);
      // スマホ縦は現在地の札の代わりに、PC と同じステップの並びを上の帯に出す（案 B）。
      const hint = await box("board-hint-button");
      const stepBar = await box("board-phone-step-bar");
      expect(overlaps(hint, stepBar), "hint").toBe(false);
      expect(hint.x).toBeGreaterThanOrEqual(0);
      expect(hint.x + hint.width).toBeLessThanOrEqual(width);
      const timer = await box("timer-gauge");
      expect(overlaps(timer, stepBar), "step bar").toBe(false);
      const references = page.getByTestId("board-context-references");
      if (await references.count()) {
        for (const chip of await references.locator(":scope > *").all()) {
          const chipBox = await chip.boundingBox();
          if (chipBox)
            expect(overlaps(timer, chipBox), "references").toBe(false);
        }
      }
      expect(timer.x).toBeGreaterThanOrEqual(0);
      expect(timer.x + timer.width).toBeLessThanOrEqual(width);
      expect(timer.y + timer.height).toBeLessThanOrEqual(height);
      expect(
        await page.evaluate(
          () =>
            document.documentElement.scrollWidth <=
            document.documentElement.clientWidth,
        ),
      ).toBe(true);
    },
  );
});

// 個人作業でも、タイマーが左上の決定事項・ヒントの欄を隠さない。
// 3-1 の「考えるヒント」は、ヒントのボタンのシートから開くと現在地の下に出る。
describe.skipIf(!includeMobile).each([
  [390, 844],
  [402, 874],
])("%i×%i の個人作業", (width, height) => {
  test.each([
    [2, 1],
    [3, 1],
  ])(
    "フェーズ%i Step %i でタイマーが決定事項とヒントの欄を隠さない",
    async (phase, step) => {
      await page.setViewportSize({ width, height });
      await page.goto(
        `${origin}/iframe.html?id=room-roomboardview--guide-phase-${phase}-step-${step}&viewMode=story`,
      );
      await page.getByTestId("board-control-hud").waitFor();
      await page.keyboard.press("Escape");
      await page.evaluate(() => document.fonts.ready);
      expect(await page.getByTestId("board-character").count()).toBe(0);
      await page.getByTestId("board-hint-button").waitFor();
      const timer = await box("timer-gauge");
      expect(
        overlaps(timer, await box("board-context-references")),
        "board-context-references",
      ).toBe(false);
      if (phase === 3) {
        // 閉じている間は場所を取らず、付箋を書く所を押し下げない。
        expect(await page.getByTestId("board-help-panel").isVisible()).toBe(
          false,
        );
        await page.getByTestId("board-hint-button").click();
        await page.getByRole("button", { name: "考えるヒント" }).click();
        const help = await box("board-help-panel");
        expect(help.height).toBeGreaterThan(48);
        expect(overlaps(timer, help), "board-help-panel").toBe(false);
      }
    },
  );
});

// 「AI でグループ分け」は、付箋の上に浮かせず、左下のコメントと同じ段に置く。
describe.skipIf(!includeMobile).each([
  [360, 740],
  [390, 844],
  [430, 932],
])("%i×%i の整理", (width, height) => {
  test("「AI でグループ分け」が画面の下端のコメントと同じ段にあり、重ならない", async () => {
    await page.setViewportSize({ width, height });
    // 初めて出るときの大きく出る動きは、もう見たことにする。
    await page.addInitScript(() =>
      window.localStorage.setItem("auto-group-introduced", "1"),
    );
    await page.goto(
      `${origin}/iframe.html?id=room-roomboardlayout--phase-1-step-3&viewMode=story`,
    );
    await page.getByTestId("board-control-hud").waitFor();
    await page.keyboard.press("Escape");
    const button = page.getByRole("button", { name: "AI でグループ分け" });
    await button.waitFor();
    const ai = await boxOf(button);
    const tools = await box("canvas-tool-bar");
    expect(overlaps(ai, tools)).toBe(false);
    expect(Math.abs(ai.y + ai.height - (tools.y + tools.height))).toBeLessThan(
      2,
    );
  });
});

// 書くステップの接続の案内は、帯の下の 1 段に重ねる。下からヒントの枠の端をのぞかせない。
describe.skipIf(!includeMobile).each([
  [360, 740],
  [390, 844],
  [430, 932],
])("%i×%i の書くステップ", (width, height) => {
  test("接続の案内が、ヒントの枠を上下とも隠す", async () => {
    await page.setViewportSize({ width, height });
    await page.goto(
      `${origin}/iframe.html?id=room-roomboardlayout--reconnecting&viewMode=story`,
    );
    const notice = await box("board-connection-status");
    const hint = await box("board-location-slot");
    expect(notice.y).toBeLessThanOrEqual(hint.y + 0.5);
    expect(notice.y + notice.height).toBeGreaterThanOrEqual(
      hint.y + hint.height - 0.5,
    );
  });
});
