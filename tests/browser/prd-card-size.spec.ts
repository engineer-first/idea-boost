import { type Browser, chromium, type Locator, type Page } from "playwright";
import { afterAll, afterEach, beforeAll, expect, test } from "vitest";
import { type Box, boxOf, overlaps } from "./geometry";

// 続きのキャンバスの PRD の札（ADR 0068）。大きくした札でも、中身は札の中を動かさずに全部見え、
// 四隅をつかんで大きさを変えられる。盤面を小さく見ていても、角のつまみは上の帯のボタンと見出しに被らない。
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

async function open(story: string): Promise<Locator> {
  const context = await browser.newContext({
    viewport: { width: 1280, height: 800 },
    reducedMotion: "reduce",
  });
  page = await context.newPage();
  page.setDefaultTimeout(5000);
  await page.goto(`${origin}/iframe.html?id=${story}&viewMode=story`);
  await page.evaluate(() => document.fonts.ready);
  const card = page.getByRole("region", { name: "企画書" });
  await card.waitFor();
  return card;
}

/** 大きくした札の上でその場で書く形。その場で書く文書（最後の節）が出るまで待つ。 */
async function openResized(): Promise<Locator> {
  const card = await open("room-continuationprd--on-board-inline-resized");
  await card.getByRole("heading", { name: "残る問い" }).waitFor();
  return card;
}

test("大きくした札の中に動かせる所が無く、最後の節まで札の枠に入る", async () => {
  const card = await openResized();
  const scrollable = await card.evaluate((root) =>
    [root, ...root.querySelectorAll<HTMLElement>("*")]
      .filter((element) => {
        const style = getComputedStyle(element);
        return (
          (/auto|scroll/.test(style.overflowY) &&
            element.scrollHeight > element.clientHeight + 1) ||
          (/auto|scroll/.test(style.overflowX) &&
            element.scrollWidth > element.clientWidth + 1)
        );
      })
      .map((element) => element.className),
  );
  expect(scrollable).toEqual([]);
  const frame = await boxOf(card);
  const last = await boxOf(card.getByRole("heading", { name: "残る問い" }));
  expect(last.x).toBeGreaterThanOrEqual(frame.x);
  expect(last.x + last.width).toBeLessThanOrEqual(frame.x + frame.width);
  expect(last.y + last.height).toBeLessThanOrEqual(frame.y + frame.height);
});

// 札は盤面に置いた物の上に伸びる。見た目を変えても、前の高さ（この story で 791・735）より高くしない。
test.each([
  { story: "on-board-inline", name: "空の節がある札", height: 791 },
  { story: "on-board-inline-written", name: "全部の節を書いた札", height: 735 },
])("$name は、前より高くならない", async ({ story, height }) => {
  const card = await open(`room-continuationprd--${story}`);
  await card.getByRole("heading", { name: "残る問い" }).waitFor();
  // story の倍率を掛ける前の、盤面の大きさで比べる。
  const own = await card.evaluate(
    (element) => (element as HTMLElement).offsetHeight,
  );
  expect(own).toBeLessThanOrEqual(height);
});

test("空の節に書き始めても、書いている所と下の節が動かない", async () => {
  const card = await open("room-continuationprd--on-board-inline");
  const field = card.getByRole("group", { name: "機能" });
  const line = field.locator(".cm-line").first();
  const last = card.getByRole("heading", { name: "残る問い" });
  const before = [(await boxOf(line)).y, (await boxOf(last)).y];
  await field.locator(".cm-content").click();
  await field.locator(".cm-content").pressSequentially("募集");
  await field.getByText("まだ書いていません").waitFor({ state: "detached" });
  const after = [(await boxOf(line)).y, (await boxOf(last)).y];
  expect(after[0]).toBeCloseTo(before[0], 0);
  expect(after[1]).toBeCloseTo(before[1], 0);
});

test("四隅のどれも、角のつまみが一番上にあってつかめる", async () => {
  const card = await openResized();
  for (const corner of ["nw", "ne", "sw", "se"]) {
    const handle = card.locator(`[data-prd-card-corner="${corner}"]`);
    await handle.scrollIntoViewIfNeeded();
    const top = await card.evaluate((root, name) => {
      const rect = root.getBoundingClientRect();
      const found = document.elementFromPoint(
        name.endsWith("w") ? rect.left : rect.right,
        name.startsWith("n") ? rect.top : rect.bottom,
      );
      return (
        found
          ?.closest("[data-prd-card-corner]")
          ?.getAttribute("data-prd-card-corner") ?? null
      );
    }, corner);
    expect(top, corner).toBe(corner);
  }
});

test("右上の角をマウスで外へ引くと、引いている間に札が大きくなる", async () => {
  const card = await openResized();
  const before = await boxOf(card);
  const x = before.x + before.width;
  const y = before.y;
  await page.mouse.move(x, y);
  await page.mouse.down();
  await page.mouse.move(x + 40, y - 20, { steps: 4 });
  await page.mouse.move(x + 80, y - 40, { steps: 4 });
  const during = await boxOf(card);
  await page.mouse.up();
  expect(during.width).toBeGreaterThan(before.width + 40);
  // 向かいの角（左下）は動かない。
  expect(during.x).toBeCloseTo(before.x, 0);
  expect(during.y + during.height).toBeCloseTo(before.y + before.height, 0);
});

test("盤面を小さく見ていても、角のつまみは上の帯のボタンと見出しに被らない", async () => {
  const card = await open("room-prdboardcard--zoomed-out");
  const controls = [
    card.getByRole("button", { name: "企画書を選ぶ" }),
    card.getByRole("button", { name: "横に並べて開く" }),
    card.getByRole("button", { name: "全画面で開く" }),
  ];
  // 辺が接するだけの所を、小数の誤差で重なりと数えない。
  const inner = (box: Box): Box => ({
    x: box.x + 0.5,
    y: box.y + 0.5,
    width: box.width - 1,
    height: box.height - 1,
  });
  for (const corner of ["nw", "ne"]) {
    const handle = inner(
      await boxOf(card.locator(`[data-prd-card-corner="${corner}"]`)),
    );
    // 角のつまみは、盤面を小さく見ていても画面の上で同じ大きさ（つかめる大きさ）のまま。
    expect(handle.width, corner).toBeGreaterThan(20);
    for (const control of controls)
      expect(overlaps(handle, await boxOf(control)), corner).toBe(false);
  }
});
