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

type Box = { x: number; y: number; width: number; height: number };
async function box(testId: string): Promise<Box> {
  const target = page.getByTestId(testId).first();
  await target.waitFor();
  const value = await target.boundingBox();
  expect(value, testId).not.toBeNull();
  return value as Box;
}
function overlaps(a: Box, b: Box): boolean {
  return (
    a.x < b.x + b.width &&
    b.x < a.x + a.width &&
    a.y < b.y + b.height &&
    b.y < a.y + a.height
  );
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
    "フェーズ%i Step %i で先生は現在地の右の小さなボタンになり、タイマーが現在地・決定事項に重ならない",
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
      const hint = await box("board-hint-button");
      const location = await box("board-location-card");
      expect(hint.x + hint.width).toBeLessThanOrEqual(
        location.x + location.width + 1,
      );
      const timer = await box("timer-floating");
      expect(overlaps(timer, location), "location").toBe(false);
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
// 3-1 では決定した問い・課題とヒントの欄が現在地の下に積まれる。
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
      const timer = await box("timer-floating");
      for (const testId of ["board-context-references", "board-help-panel"]) {
        if ((await page.getByTestId(testId).count()) === 0) continue;
        const other = await box(testId);
        if (other.width === 0 || other.height === 0) continue;
        expect(overlaps(timer, other), testId).toBe(false);
      }
    },
  );
});
