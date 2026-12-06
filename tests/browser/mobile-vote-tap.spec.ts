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

// スマホ縦の投票（F1）。投票中は付箋を指で押して引いても動かさず、
// シールを選んで付箋をタップすると貼り、同じ付箋をもう一度タップすると外す。
// 広い幅で付箋を動かせる問いの投票（2-3）で確かめる。DOM テストと重なる部分もあるが、
// ここでは指の押下からクリックが作られる流れと、パンの抑止との兼ね合いを実ブラウザで見る。
const origin = process.env.STORYBOOK_TEST_URL ?? "http://127.0.0.1:6006";
const output = "test-results/mobile-vote-tap";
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

type Target = { id: string; x: number; y: number };

// 画面の中で、ほかの部品に隠れていない付箋の面の点を探す。
async function findNote(): Promise<Target | null> {
  return page.evaluate(() => {
    for (const card of document.querySelectorAll<HTMLElement>(
      "[data-testid='note-card'][data-note-id]",
    )) {
      // 自分のシールがまだ無く、ほかの付箋と重ならない付箋を選ぶ
      // （シールがあればタップは外す操作になり、重なりがあれば隣の付箋に当たる）。
      if (card.querySelector("[data-vote-sticker-id]")) continue;
      const r = card.getBoundingClientRect();
      const cards = document.querySelectorAll<HTMLElement>(
        "[data-testid='note-card'][data-note-id]",
      );
      if (
        [...cards].some((other) => {
          if (other === card) return false;
          const o = other.getBoundingClientRect();
          return (
            o.left < r.right &&
            r.left < o.right &&
            o.top < r.bottom &&
            r.top < o.bottom
          );
        })
      )
        continue;
      for (const [fx, fy] of [
        [0.5, 0.4],
        [0.3, 0.3],
        [0.7, 0.5],
      ]) {
        const x = r.x + r.width * fx;
        const y = r.y + r.height * fy;
        if (x < 8 || y < 8 || x > innerWidth - 8 || y > innerHeight - 8)
          continue;
        const hit = document.elementFromPoint(x, y);
        if (hit && card.contains(hit) && !hit.closest("[data-vote-sticker-id]"))
          return { id: card.dataset.noteId ?? "", x, y };
      }
    }
    return null;
  });
}

function ownStickers(noteId: string) {
  return page.locator(
    `[data-testid='note-card'][data-note-id='${noteId}'] [data-vote-sticker-id]`,
  );
}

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
      `${origin}/iframe.html?id=room-roomboardview--canvas-input-question-voting&viewMode=story`,
    );
    await page.getByTestId("vote-palette-hud").waitFor();
    await page.evaluate(() => document.fonts.ready);
    await page.keyboard.press("Escape");
  });

  test("投票中は付箋を指で引いても動かない", async () => {
    const note = await findNote();
    expect(note, "押せる付箋").not.toBeNull();
    if (!note) return;
    const wrapper = page.getByTestId(`board-note-${note.id}`);
    const before = await wrapper.evaluate(
      (element) => `${element.style.left},${element.style.top}`,
    );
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
    await touch("touchStart", note.x, note.y);
    for (let step = 1; step <= 8; step += 1)
      await touch("touchMove", note.x + step * 10, note.y + step * 12);
    await touch("touchEnd", 0, 0);
    await page.waitForTimeout(300);
    expect(
      await wrapper.evaluate(
        (element) => `${element.style.left},${element.style.top}`,
      ),
    ).toBe(before);
  });

  test("シールを選んで付箋をタップすると貼り、もう一度タップすると外す", async () => {
    const palette = page.getByRole("button", { name: /「いいね」シール 残り/ });
    await palette.first().tap();
    const note = await findNote();
    expect(note, "押せる付箋").not.toBeNull();
    if (!note) return;
    const stickers = ownStickers(note.id);
    const start = await stickers.count();
    const card = await page
      .locator(`[data-testid='note-card'][data-note-id='${note.id}']`)
      .boundingBox();
    if (!card) throw new Error("付箋の位置が取れません");
    await page.touchscreen.tap(
      card.x + card.width * 0.25,
      card.y + card.height * 0.3,
    );
    await expect.poll(() => stickers.count()).toBe(start + 1);
    await page.screenshot({ path: `${output}/${width}-voted.png` });
    // 貼ったシールから離れた所をタップしても、同じ付箋なら外れる。
    await page.touchscreen.tap(
      card.x + card.width * 0.8,
      card.y + card.height * 0.75,
    );
    await expect.poll(() => stickers.count()).toBe(start);
    // 外した所に貼る見本を残さない。
    expect(await page.getByTestId("vote-stamp-cursor").count()).toBe(0);
  });
});
