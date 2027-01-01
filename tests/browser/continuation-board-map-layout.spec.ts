import { type Browser, chromium, type Page } from "playwright";
import { afterAll, afterEach, beforeAll, describe, expect, test } from "vitest";
import { boxOf, overlaps } from "./geometry";
import { drawnWithFonts } from "./story";

// 続きのキャンバスの右下の地図（盤面を動かす操作をまとめた所）は、どの PC・iPad 幅でも画面に収まり、
// 左下の道具・下の中央のふきだしの入力欄・右の欄と重ならない。左下にズームの列は出さない。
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

async function open(story: string, width: number, height: number) {
  const context = await browser.newContext({
    viewport: { width, height },
    reducedMotion: "reduce",
  });
  page = await context.newPage();
  page.setDefaultTimeout(5000);
  await page.goto(
    `${origin}/iframe.html?id=room-roomboardview--${story}&viewMode=story`,
  );
  await drawnWithFonts(page.getByTestId("board-minimap"));
}

async function checkMap(width: number, height: number) {
  const map = await boxOf(page.getByTestId("board-minimap"));
  expect(map.x).toBeGreaterThanOrEqual(0);
  expect(map.x + map.width).toBeLessThanOrEqual(width);
  expect(map.y + map.height).toBeLessThanOrEqual(height);
  // ズームの列は地図のそばの 1 つだけ。
  const zoomBars = page.getByTestId("canvas-zoom-bar");
  expect(await zoomBars.count()).toBe(1);
  expect(
    await page
      .getByTestId("board-minimap")
      .getByTestId("canvas-zoom-bar")
      .count(),
  ).toBe(1);
  for (const id of ["canvas-zoom-controls", "free-board-composer"]) {
    const other = page.getByTestId(id);
    if (!(await other.isVisible())) continue;
    expect(overlaps(map, await boxOf(other)), id).toBe(false);
  }
  return map;
}

describe.each([
  [1280, 800],
  [1024, 768],
  [768, 1024],
])("%i×%i", (width, height) => {
  test("右下の地図が画面に収まり、左下の道具・ふきだしの入力欄と重ならない", async () => {
    await open("free-board-continuation-map", width, height);
    await checkMap(width, height);
  });
});

describe.each([
  [1280, 800],
  [1024, 768],
  [768, 1024],
])("開いた直後 %i×%i", (width, height) => {
  test("点線で待つ区画の名前（入らなければ印）も各区画の中に収まり、互いに重ならない", async () => {
    await open("free-board-continuation-map-fresh", width, height);
    await checkMap(width, height);
    const plane = await boxOf(page.getByTestId("board-minimap-map"));
    // 区画ごとに、名前か（入らなければ）印が 1 つ、その区画の中に収まる。
    const areas = page
      .getByTestId("board-minimap-map")
      .locator("button:has([data-area-label])");
    expect(await areas.count()).toBe(4);
    const boxes = [];
    for (const area of await areas.all()) {
      const frame = await boxOf(area);
      const box = await boxOf(area.locator("[data-area-label]"));
      expect(box.x).toBeGreaterThanOrEqual(frame.x - 0.5);
      expect(box.y).toBeGreaterThanOrEqual(frame.y - 0.5);
      expect(box.x + box.width).toBeLessThanOrEqual(
        frame.x + frame.width + 0.5,
      );
      expect(box.y + box.height).toBeLessThanOrEqual(
        frame.y + frame.height + 0.5,
      );
      expect(box.x + box.width).toBeLessThanOrEqual(
        plane.x + plane.width + 0.5,
      );
      expect(box.y + box.height).toBeLessThanOrEqual(
        plane.y + plane.height + 0.5,
      );
      boxes.push(box);
    }
    for (const [index, box] of boxes.entries())
      for (const other of boxes.slice(index + 1))
        expect(overlaps(box, other)).toBe(false);
  });
});

describe.each([
  [1280, 800],
  [1440, 900],
])("右の欄を開いた %i×%i", (width, height) => {
  test("地図は右の欄の左に寄り、欄・ふきだしの入力欄と重ならない", async () => {
    await open("free-board-continuation-map-with-side-panel", width, height);
    const map = await checkMap(width, height);
    const panel = await boxOf(page.getByRole("complementary"));
    expect(overlaps(map, panel)).toBe(false);
  });
});

// 絵を出す画面のカードも、並べ方が見込むカードの高さ（GRAPH_CARD_HEIGHT = 200）に収まり、下のカードに重ならない。
test("画面の絵を出すカードも、カードの高さに収まる", async () => {
  const context = await browser.newContext({
    viewport: { width: 1600, height: 1100 },
    reducedMotion: "reduce",
  });
  page = await context.newPage();
  page.setDefaultTimeout(5000);
  await page.goto(
    `${origin}/iframe.html?id=room-continuationgraphlayer--mockups&viewMode=story`,
  );
  const cards = page
    .getByRole("list", { name: "AI と企画書のカード" })
    .getByRole("button");
  await cards.first().waitFor();
  expect(await page.locator("ul img").count()).toBe(1);
  for (const card of await cards.all()) {
    const box = await boxOf(card);
    expect(box.height).toBeLessThanOrEqual(200);
  }
});
