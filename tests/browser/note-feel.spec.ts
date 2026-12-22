// 付箋の手ざわり。押すと沈み、掴むと浮き、離すと 100% に戻る。大きさはどこでも 1 コマで跳ばない。
import { type Browser, chromium, type Page } from "playwright";
import { afterAll, beforeAll, expect, test } from "vitest";
import { byViewport } from "./viewports";

const origin = process.env.STORYBOOK_TEST_URL ?? "http://127.0.0.1:6006";
const STORY = "room-roomboardcanvas--transaction-move-100-notes";
let browser: Browser;
beforeAll(async () => {
  browser = await chromium.launch();
});
afterAll(async () => {
  await browser.close();
});

type Grip = {
  page: Page;
  down: (x: number, y: number) => Promise<void>;
  move: (x: number, y: number) => Promise<void>;
  up: () => Promise<void>;
};

async function open(
  width: number,
  height: number,
  touch: boolean,
  reducedMotion: "reduce" | "no-preference" = "no-preference",
): Promise<Grip> {
  const context = await browser.newContext({
    viewport: { width, height },
    reducedMotion,
    ...(touch ? { hasTouch: true, isMobile: true } : {}),
  });
  const page = await context.newPage();
  await page.goto(`${origin}/iframe.html?id=${STORY}&viewMode=story`);
  await page.getByTestId("note-card").first().waitFor();
  await page.evaluate(() => document.fonts.ready);
  await page.waitForTimeout(500);
  if (!touch)
    return {
      page,
      down: async (x, y) => {
        await page.mouse.move(x, y);
        await page.mouse.down();
      },
      move: (x, y) => page.mouse.move(x, y),
      up: () => page.mouse.up(),
    };
  const cdp = await context.newCDPSession(page);
  const send = (
    type: "touchStart" | "touchMove" | "touchEnd",
    points: { x: number; y: number }[],
  ) => cdp.send("Input.dispatchTouchEvent", { type, touchPoints: points });
  return {
    page,
    down: async (x, y) => {
      await send("touchStart", [{ x, y }]);
    },
    move: async (x, y) => {
      await send("touchMove", [{ x, y }]);
    },
    up: async () => {
      await send("touchEnd", []);
    },
  };
}

/** 画面の真ん中に近い、押せる付箋の ID と、左上から 1/4 の点。 */
async function pick(page: Page): Promise<{ id: string; x: number; y: number }> {
  const target = await page.evaluate(() => {
    for (const card of document.querySelectorAll<HTMLElement>(
      '[data-testid="note-card"][data-grab="movable"]',
    )) {
      const box = card.getBoundingClientRect();
      const x = box.left + box.width / 4;
      const y = box.top + box.height / 4;
      if (
        x > 60 &&
        y > 100 &&
        x < innerWidth - 100 &&
        y < innerHeight - 220 &&
        document
          .elementFromPoint(x, y)
          ?.closest('[data-testid="note-card"]') === card
      )
        return { id: card.dataset.noteId ?? "", x, y };
    }
    return null;
  });
  if (!target) throw new Error("押せる付箋が見えていません。");
  return target;
}

/** コマごとに付箋の大きさを控え始める。返り値を呼ぶと、控えた大きさを受け取る。 */
async function record(
  page: Page,
  id: string,
): Promise<() => Promise<number[]>> {
  await page.evaluate((noteId) => {
    const sizes: number[] = [];
    Object.assign(window, { noteSizes: sizes });
    const step = () => {
      const card = document.querySelector(
        `[data-testid="note-card"][data-note-id="${noteId}"]`,
      );
      if (card)
        sizes.push(Number.parseFloat(getComputedStyle(card).scale) || 1);
      requestAnimationFrame(step);
    };
    step();
  }, id);
  return () =>
    page.evaluate(
      () => (window as unknown as { noteSizes: number[] }).noteSizes,
    );
}

// 一度に跳ぶと途中の大きさが 1 コマも出ない。コマの間隔は機械の混み具合で変わるので、差の大きさでは見ない。
function between(sizes: number[], low: number, high: number): boolean {
  return sizes.some((size) => size > low && size < high);
}

test.each(
  byViewport(
    { width: 1280, height: 800, touch: false },
    { width: 402, height: 874, touch: true },
  ),
)(
  "幅 $width（指：$touch）で、付箋は押すと沈み、掴むと浮き、離すと元の大きさに戻る",
  async ({ width, height, touch }) => {
    const { page, down, move, up } = await open(width, height, touch);
    try {
      const { id, x, y } = await pick(page);
      const sizes = await record(page, id);
      const card = page.locator(
        `[data-testid="note-card"][data-note-id="${id}"]`,
      );
      const shadow = () =>
        card.evaluate((e) => getComputedStyle(e, "::before").opacity);
      const scale = () =>
        card.evaluate((e) => Number.parseFloat(getComputedStyle(e).scale) || 1);

      await down(x, y);
      await expect.poll(scale).toBe(0.98);
      for (let step = 1; step <= 4; step++) await move(x + step * 6, y);
      await expect.poll(scale).toBe(1.03);
      await expect.poll(shadow).toBe("1");
      // 浮いている間も、押した点は指の下のまま。
      const grip = await card.evaluate((e) => {
        const box = e.getBoundingClientRect();
        return { x: box.left + box.width / 4, y: box.top + box.height / 4 };
      });
      expect(Math.abs(grip.x - (x + 24))).toBeLessThan(1.5);
      expect(Math.abs(grip.y - y)).toBeLessThan(1.5);

      await up();
      // 戻る途中で掴み直しても、その時の大きさから続ける。
      await down(x + 24, y);
      await expect.poll(scale).toBe(0.98);
      await up();
      await expect.poll(scale).toBe(1);

      const seen = await sizes();
      expect(between(seen, 0.98, 1)).toBe(true);
      expect(between(seen, 1, 1.03)).toBe(true);
      expect(Math.max(...seen)).toBeLessThanOrEqual(1.03);
      expect(Math.min(...seen)).toBeGreaterThanOrEqual(0.98);
    } finally {
      await page.context().close();
    }
  },
);

test("動きを減らす設定では大きさを変えず、押した時の影の濃さで返す", async () => {
  const { page, down, up } = await open(820, 1180, true, "reduce");
  try {
    const { id, x, y } = await pick(page);
    const card = page.locator(
      `[data-testid="note-card"][data-note-id="${id}"]`,
    );
    const look = () =>
      card.evaluate((e) => [
        getComputedStyle(e).scale,
        getComputedStyle(e, "::before").opacity,
      ]);
    await down(x, y);
    await expect.poll(look).toEqual(["none", "0.55"]);
    await up();
  } finally {
    await page.context().close();
  }
});
