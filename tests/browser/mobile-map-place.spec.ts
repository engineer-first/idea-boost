import { mkdir } from "node:fs/promises";
import { type Browser, chromium, type Page } from "playwright";
import { afterAll, afterEach, beforeAll, describe, expect, test } from "vitest";
import { includeMobile } from "./viewports";

// スマホ縦の 2 軸マップ（E1）。付箋を選んでからマップの置きたい所をタップすると、
// 3-2 の自分の番はマイ付箋を出し、3-3 は共有の付箋をそこへ動かす。指で引く操作も残る。
const origin = process.env.STORYBOOK_TEST_URL ?? "http://127.0.0.1:6006";
const output = "test-results/mobile-map-place";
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

type Box = { x: number; y: number; width: number; height: number };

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
  await page.getByTestId("idea-value-feasibility-map-plane").waitFor();
  await page.evaluate(() => document.fonts.ready);
  await page.keyboard.press("Escape");
}

async function box(testId: string): Promise<Box> {
  const found = await page.getByTestId(testId).boundingBox();
  if (!found) throw new Error(`${testId} の位置が取れません`);
  return found;
}

// マップのうち、上の案内と下のシートに隠れずに見えている範囲。
async function visibleMap(): Promise<{ top: number; bottom: number } & Box> {
  const plane = await box("idea-value-feasibility-map-plane");
  const announcement = await page
    .getByTestId("sharing-current-presenter")
    .boundingBox();
  const sheet = await page.getByTestId("private-notes-toolbar").boundingBox();
  const top = Math.max(
    plane.y,
    announcement ? announcement.y + announcement.height : 0,
  );
  const bottom = Math.min(plane.y + plane.height, sheet ? sheet.y : Infinity);
  return { ...plane, top, bottom };
}

// 見えているマップのうち、付箋が重なっていない所（タップすると付箋を選ばずに置き先になる所）。
async function emptyMapPoint(map: {
  x: number;
  width: number;
  top: number;
  bottom: number;
}): Promise<{ x: number; y: number }> {
  const point = await page.evaluate(({ x, width, top, bottom }) => {
    for (let row = 1; row < 6; row += 1)
      for (let column = 1; column < 8; column += 1) {
        const px = x + (width * column) / 8;
        const py = top + ((bottom - top) * row) / 6;
        const target = document.elementFromPoint(px, py);
        if (
          target?.closest("[data-testid='idea-value-feasibility-map-plane']") &&
          !target.closest("[data-note-id]")
        )
          return { x: px, y: py };
      }
    return null;
  }, map);
  if (!point) throw new Error("付箋の無いマップの所が見つかりません");
  return point;
}

async function mapPosition(noteId: string) {
  const note = page.getByTestId(`idea-value-feasibility-map-note-${noteId}`);
  if ((await note.count()) === 0) return null;
  return {
    x: Number(await note.getAttribute("data-map-x")),
    y: Number(await note.getAttribute("data-map-y")),
  };
}

describe.skipIf(!includeMobile).each([
  [390, 844],
  [402, 874],
])("%i×%i", (width, height) => {
  test("3-2 の自分の番は、マイ付箋を選んでマップの見えている所をタップすると出せる", async () => {
    await open(width, height, "idea-map-workspace");
    // マップは上の案内と下のシートの間に見えていて、タップできる高さが残る。
    const before = await visibleMap();
    expect(before.bottom - before.top).toBeGreaterThanOrEqual(80);
    await page.screenshot({ path: `${output}/${width}-3-2-before.png` });

    const card = page
      .getByTestId("private-notes-list")
      .getByTestId("note-card")
      .first();
    const noteId = await card.getAttribute("data-note-id");
    const cardBox = await card.boundingBox();
    if (!noteId || !cardBox) throw new Error("マイ付箋が取れません");
    await page.touchscreen.tap(cardBox.x + cardBox.width / 2, cardBox.y + 30);
    await expect
      .poll(() => page.getByTestId("private-notes-toolbar").textContent())
      .toContain("マップの置きたい所をタップすると出せます");
    await page.screenshot({ path: `${output}/${width}-3-2-select.png` });

    const map = await visibleMap();
    expect(map.bottom - map.top).toBeGreaterThanOrEqual(40);
    const target = await emptyMapPoint(map);
    await page.touchscreen.tap(target.x, target.y);
    await expect.poll(() => mapPosition(noteId)).not.toBeNull();
    await page.screenshot({ path: `${output}/${width}-3-2-placed.png` });
  });

  test("3-3 は、マップの付箋を選んで置き先をタップすると動かし、指で引いても動かせる", async () => {
    await open(width, height, "idea-map-only");
    const noteId = "map-workspace-placed";
    const start = await mapPosition(noteId);
    const note = await box(`idea-value-feasibility-map-note-${noteId}`);
    await page.touchscreen.tap(
      note.x + note.width / 2,
      note.y + note.height / 2,
    );
    const sheet = page.getByRole("dialog", { name: "置き先を選ぶ" });
    await sheet.waitFor();
    await page.screenshot({ path: `${output}/${width}-3-3-select.png` });

    const plane = await box("idea-value-feasibility-map-plane");
    await page.touchscreen.tap(
      plane.x + plane.width * 0.25,
      plane.y + plane.height * 0.75,
    );
    await expect.poll(() => sheet.count()).toBe(0);
    const tapped = await mapPosition(noteId);
    // 左下（実現しにくい・価値が低い）へ動く。
    expect(tapped?.x ?? 100).toBeLessThan(start?.x ?? 0);
    expect(tapped?.y ?? 100).toBeLessThan(start?.y ?? 0);
    await page.screenshot({ path: `${output}/${width}-3-3-placed.png` });

    // 指で引く操作も残る。
    const moved = await box(`idea-value-feasibility-map-note-${noteId}`);
    const cdp = await page.context().newCDPSession(page);
    const from = {
      x: moved.x + moved.width / 2,
      y: moved.y + moved.height / 2,
    };
    const to = { x: plane.x + plane.width * 0.75, y: from.y };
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
      await touch("touchMove", from.x + ((to.x - from.x) * step) / 12, from.y);
    await touch("touchEnd", 0, 0);
    await expect
      .poll(async () => (await mapPosition(noteId))?.x ?? 0)
      .toBeGreaterThan((tapped?.x ?? 0) + 20);
  });
  test("3-3 は、付箋を一覧から選んでも置き先をタップして動かせる", async () => {
    await open(width, height, "idea-map-only");
    const noteId = "map-workspace-placed";
    const start = await mapPosition(noteId);
    const opener = page.getByRole("button", { name: "付箋を一覧から選ぶ" });
    expect((await opener.boundingBox())?.height ?? 0).toBeGreaterThanOrEqual(
      44,
    );
    await opener.tap();
    const list = page.getByRole("dialog", { name: "付箋を選ぶ" });
    await list.waitFor();
    const content = await page
      .getByTestId(`idea-value-feasibility-map-note-${noteId}`)
      .getByRole("textbox")
      .inputValue();
    const item = list.getByRole("button", { name: content, exact: true });
    // 一覧の付箋は指で押せる大きさで、画面の中に収まる。
    const itemBox = await item.boundingBox();
    expect(itemBox?.height ?? 0).toBeGreaterThanOrEqual(44);
    expect((itemBox?.y ?? 0) + (itemBox?.height ?? 0)).toBeLessThanOrEqual(
      height,
    );
    await page.screenshot({ path: `${output}/${width}-3-3-list.png` });
    await item.tap();

    const sheet = page.getByRole("dialog", { name: "置き先を選ぶ" });
    await sheet.waitFor();
    expect(await list.count()).toBe(0);
    const plane = await box("idea-value-feasibility-map-plane");
    await page.touchscreen.tap(
      plane.x + plane.width * 0.25,
      plane.y + plane.height * 0.75,
    );
    await expect.poll(() => sheet.count()).toBe(0);
    const tapped = await mapPosition(noteId);
    expect(tapped?.x ?? 100).toBeLessThan(start?.x ?? 0);
    expect(tapped?.y ?? 100).toBeLessThan(start?.y ?? 0);
  });
});
