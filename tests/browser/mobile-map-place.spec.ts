import { mkdir } from "node:fs/promises";
import { type Browser, chromium, type Page } from "playwright";
import { afterAll, afterEach, beforeAll, describe, expect, test } from "vitest";
import { type Box, boxOf } from "./geometry";
import { includeMobile } from "./viewports";

// スマホ縦の 2 軸マップ（E1）。付箋を選んでからマップの置きたい所をタップすると、
// 3-2 の自分の番はマイ付箋を出し、3-3 は共有の付箋をそこへ動かす。指で引く操作も残る。
// スマホ縦の 2 軸マップは PC と同じ形のまま、マップ全体が見える所から始まる。寄ると、外れた軸の名前を画面の端に残す。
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

function box(testId: string): Promise<Box> {
  return boxOf(page.getByTestId(testId));
}

// マップのうち、上の操作欄と下のシートに隠れずに見えている範囲（スマホ縦は順番の案内を出さない。案 B）。
async function visibleMap(): Promise<{ top: number; bottom: number } & Box> {
  const plane = await box("idea-value-feasibility-map-plane");
  const sheet = await page.getByTestId("private-notes-toolbar").boundingBox();
  // 上の帯の下に続く操作欄（右上の「…」など）にも隠れる。
  const hud = await page.getByTestId("board-control-hud").boundingBox();
  const top = Math.max(plane.y, hud ? hud.y + hud.height : 0);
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
    // マップは読める倍率で画面からはみ出すので、画面に見えている所だけから探す。
    const left = Math.max(x, 0);
    const right = Math.min(x + width, window.innerWidth);
    // 指の当たりで付箋に触れないよう、周りにも付箋が無い所を選ぶ。
    const empty = (px: number, py: number) => {
      const target = document.elementFromPoint(px, py);
      return Boolean(
        target?.closest("[data-testid='idea-value-feasibility-map-plane']") &&
          !target.closest("[data-note-id]"),
      );
    };
    for (let row = 1; row < 6; row += 1)
      for (let column = 1; column < 8; column += 1) {
        const px = left + ((right - left) * column) / 8;
        const py = top + ((bottom - top) * row) / 6;
        if (
          [
            [0, 0],
            [-16, 0],
            [16, 0],
            [0, -16],
            [0, 16],
          ].every(([dx, dy]) => empty(px + dx, py + dy))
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
    // マップは上の操作欄と下のシートの間に見えていて、タップできる高さが残る。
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
  test("3-3 は、マップ全体が見える所から始まる。寄ると付箋が読め、軸の名前を画面の端に残し、「全体を表示」で戻る", async () => {
    await open(width, height, "idea-map-only");
    // 下のカード（何枚目・あとで）は出さない。
    expect(await page.getByText(/枚目/).count()).toBe(0);
    const bar = await box("board-phone-step-bar");
    const hud = await box("board-control-hud");
    const expectWholeMap = async () => {
      expect(await page.getByTestId("idea-map-edge-labels").count()).toBe(0);
      const plane = await box("idea-value-feasibility-map-plane");
      expect(plane.x).toBeGreaterThanOrEqual(0);
      expect(plane.x + plane.width).toBeLessThanOrEqual(width);
      // 右上の「…」と同じ段に出る「決定した問い／課題」の札にも隠れない。
      expect(plane.y).toBeGreaterThanOrEqual(hud.y + hud.height);
      expect(plane.y + plane.height).toBeLessThanOrEqual(height);
    };
    await expectWholeMap();
    await page.screenshot({ path: `${output}/${width}-3-3-start.png` });

    // 背景のダブルタップで寄ると、見えている付箋は本文が読める幅（画面で 150px 以上）で出る。
    const plane = await box("idea-value-feasibility-map-plane");
    const outside = { x: width / 2, y: plane.y + plane.height + 60 };
    await page.touchscreen.tap(outside.x, outside.y);
    await page.waitForTimeout(80);
    await page.touchscreen.tap(outside.x, outside.y);
    await expect
      .poll(() =>
        page
          .locator("[data-testid^='idea-value-feasibility-map-note-']")
          .first()
          .evaluate((note) => note.getBoundingClientRect().width),
      )
      .toBeGreaterThanOrEqual(150);
    // 軸の名前は、上の帯と重ならず、画面の中に 4 つとも出る。
    for (const side of ["top", "bottom", "left", "right"]) {
      const label = await box(`idea-map-edge-label-${side}`);
      expect(label.x).toBeGreaterThanOrEqual(0);
      expect(label.x + label.width).toBeLessThanOrEqual(width);
      expect(label.y).toBeGreaterThanOrEqual(bar.y + bar.height);
      expect(label.y + label.height).toBeLessThanOrEqual(height);
    }
    await page.screenshot({ path: `${output}/${width}-3-3-readable.png` });

    await page.getByRole("button", { name: "全体を表示" }).tap();
    await expect
      .poll(() => page.getByTestId("idea-map-edge-labels").count())
      .toBe(0);
    await expect
      .poll(async () => (await box("idea-value-feasibility-map-plane")).width)
      .toBeLessThanOrEqual(width);
    await expectWholeMap();
  });
});
