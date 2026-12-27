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
import { type Box, boxOf } from "./geometry";
import { includeMobile } from "./viewports";

// スマホ縦の 1-3（D1）。付箋をタップで選ぶと下のシートにグループの一覧を出し、
// 選んだグループの隣へ動かす。指で引いて動かす操作も残る。
const origin = process.env.STORYBOOK_TEST_URL ?? "http://127.0.0.1:6006";
const output = "test-results/mobile-group-move";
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

function box(testId: string): Promise<Box> {
  return boxOf(page.getByTestId(testId));
}

function center(target: Box) {
  return { x: target.x + target.width / 2, y: target.y + target.height / 2 };
}

function distance(a: Box, b: Box) {
  const left = center(a);
  const right = center(b);
  return Math.hypot(left.x - right.x, left.y - right.y);
}

test.skipIf(!includeMobile)(
  "スマホ縦の通知は、閉じるボタンを札の中に置き、「元に戻す」と重ねない",
  async () => {
    // 通知は上から滑り込む。札とボタンは順に測るので、動きを止め、出終えた位置で比べる。
    page = await browser.newPage({
      viewport: { width: 402, height: 874 },
      reducedMotion: "reduce",
    });
    await page.goto(
      `${origin}/iframe.html?id=ui-toaster--close-inside-with-action&viewMode=story`,
    );
    const card = await boxOf(
      page.locator('[data-sonner-toast][data-mounted="true"]'),
    );
    const close = await boxOf(page.locator("[data-close-button]"));
    const action = await boxOf(page.locator("[data-action]"));
    expect(close.x).toBeGreaterThanOrEqual(action.x + action.width);
    expect(close.x + close.width).toBeLessThanOrEqual(card.x + card.width);
    expect(close.y).toBeGreaterThanOrEqual(card.y);
    expect(close.y + close.height).toBeLessThanOrEqual(card.y + card.height);
  },
);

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
      `${origin}/iframe.html?id=room-roomboardview--move-to-group-on-phone&viewMode=story`,
    );
    await page.getByTestId("board-note-lone-note").waitFor();
    await page.evaluate(() => document.fonts.ready);
    await page.keyboard.press("Escape");
    // 盤面は付箋が読める倍率で始まる（案 B）。迷う付箋もグループも見えるよう、全体を表示してから操作する。
    await page.getByRole("button", { name: "全体を表示" }).tap();
    await expect
      .poll(() => page.getByRole("button", { name: "全体を表示" }).count())
      .toBe(0);
  });

  test("付箋を選んでグループの一覧から選ぶと、そのグループの隣へ動く", async () => {
    const lone = await box("board-note-lone-note");
    await page.screenshot({ path: `${output}/${width}-before.png` });
    await page.touchscreen.tap(center(lone).x, lone.y + 20);
    const sheet = page.getByRole("dialog", { name: "選んだ付箋" });
    await sheet.waitFor();
    const list = sheet.getByRole("group", { name: "グループへ移動" });
    const named = list.getByRole("button", { name: "通知の悩み" });
    expect((await named.boundingBox())?.height ?? 0).toBeGreaterThanOrEqual(44);
    // 名前の無いグループは、盤面の枠と同じ「グループ A」で示す。付箋に名前は出さない。
    await list.getByRole("button", { name: "グループ A" }).waitFor();
    await page.screenshot({ path: `${output}/${width}-sheet.png` });

    await named.tap();
    // 動かした後も選んだままにし、どこへ動かしたかを知らせる。
    await expect
      .poll(() => sheet.textContent())
      .toContain("「通知の悩み」へ動かしました");
    await expect
      .poll(async () => {
        const moved = await box("board-note-lone-note");
        return (
          distance(moved, await box("board-note-group-a-2")) <
          distance(moved, await box("board-note-group-b-1"))
        );
      })
      .toBe(true);
    await page.screenshot({ path: `${output}/${width}-moved.png` });
  });

  test("指で引いて動かす操作も残る", async () => {
    const lone = await box("board-note-lone-note");
    const from = { x: center(lone).x, y: lone.y + 20 };
    const to = { x: from.x, y: from.y - 60 };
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
    for (let step = 1; step <= 12; step += 1)
      await touch("touchMove", from.x, from.y + ((to.y - from.y) * step) / 12);
    await touch("touchEnd", 0, 0);
    await expect
      .poll(async () => (await box("board-note-lone-note")).y)
      .toBeLessThan(lone.y - 30);
    // 引いて動かした後はシートを出さず、盤面を隠さない。タップすれば出る。
    const sheet = page.getByRole("dialog", { name: "選んだ付箋" });
    expect(await sheet.count()).toBe(0);
    const moved = await box("board-note-lone-note");
    await page.touchscreen.tap(center(moved).x, moved.y + 20);
    await sheet.waitFor();
  });
});
