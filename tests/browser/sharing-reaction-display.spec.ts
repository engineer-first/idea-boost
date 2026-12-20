import { type Browser, chromium, type Page } from "playwright";
import { afterAll, beforeAll, expect, test } from "vitest";
import { byViewport } from "./viewports";

const origin = process.env.STORYBOOK_TEST_URL ?? "http://127.0.0.1:6006";
let browser: Browser;

beforeAll(async () => {
  browser = await chromium.launch();
});
afterAll(async () => {
  await browser?.close();
});

async function open(page: Page, story: string): Promise<void> {
  await page.goto(
    `${origin}/iframe.html?id=room-sharingreactiondisplay--${story}&viewMode=story`,
  );
  await page.locator("[data-reaction]").first().waitFor();
}

test.each(
  byViewport(
    { width: 1280, height: 800, story: "crowded", limit: 18 },
    { width: 1024, height: 768, story: "crowded", limit: 18 },
    { width: 390, height: 844, story: "crowded-phone", limit: 10 },
  ),
)(
  "$width × $height : 上限まで埋まって大きくなっても、左 1/3 に収まり、重ならず、操作を遮らない",
  async ({ story, limit, ...viewport }) => {
    const page = await browser.newPage({ viewport, reducedMotion: "reduce" });
    try {
      await open(page, story);
      const boxes = await page
        .locator("[data-reaction] [data-sprite]")
        .evaluateAll((items) =>
          items.map((item) => {
            const { left, right, top, bottom } = item.getBoundingClientRect();
            return { left, right, top, bottom };
          }),
        );
      expect(boxes).toHaveLength(limit);
      for (const [index, box] of boxes.entries()) {
        expect(box.left, `${index} の左端`).toBeGreaterThanOrEqual(0);
        expect(box.right, `${index} の右端`).toBeLessThanOrEqual(
          viewport.width / 3 + 1,
        );
        expect(box.top, `${index} の上端`).toBeGreaterThanOrEqual(0);
        for (const [other, next] of boxes.entries()) {
          if (other <= index) continue;
          const apart =
            box.right <= next.left + 1 ||
            next.right <= box.left + 1 ||
            box.bottom <= next.top + 1 ||
            next.bottom <= box.top + 1;
          expect(apart, `${index} と ${other}`).toBe(true);
        }
        const hit = await page.evaluate(
          ([x, y]) =>
            document.elementFromPoint(x, y)?.closest("[data-reaction]") ===
            null,
          [(box.left + box.right) / 2, (box.top + box.bottom) / 2] as const,
        );
        expect(hit, `${index} の下を押せる`).toBe(true);
      }
    } finally {
      await page.close();
    }
  },
);

test.each(
  byViewport({ width: 1280, height: 800 }, { width: 768, height: 1024 }),
)("$width × $height : 反応が道具の上に重ならない", async (viewport) => {
  const page = await browser.newPage({ viewport, reducedMotion: "reduce" });
  try {
    await page.goto(
      `${origin}/iframe.html?id=room-roomboardview--sharing-reactions-under-tools&viewMode=story`,
    );
    await page.locator("[data-reaction]").first().waitFor();
    // 反応も当たり判定に入れ、道具の上のすべての点で道具が手前にあることを見る。
    await page.addStyleTag({
      content:
        "[data-reaction], [data-reaction] * { pointer-events: auto !important }",
    });
    const covered = await page
      .locator('[data-testid="board-tools-hud"] button')
      .evaluateAll((buttons) => {
        const visible = buttons.filter(
          (button) => button.getBoundingClientRect().width > 0,
        );
        return {
          count: visible.length,
          under: visible.filter((button) => {
            const { left, right, top, bottom } = button.getBoundingClientRect();
            return document
              .elementFromPoint((left + right) / 2, (top + bottom) / 2)
              ?.closest("[data-reaction]");
          }).length,
        };
      });
    expect(covered.count).toBeGreaterThan(0);
    expect(covered.under).toBe(0);
    if (viewport.width >= 1024) {
      const tools = await page
        .locator(
          '[data-testid="board-tools-hud"] [data-sharing-reaction-anchor]',
        )
        .boundingBox();
      const lefts = await page
        .locator("[data-sprite]")
        .evaluateAll((items) =>
          items.map((item) => item.getBoundingClientRect().left),
        );
      expect(Math.min(...lefts)).toBeGreaterThanOrEqual(
        (tools?.x ?? 0) + (tools?.width ?? 0),
      );
    }
  } finally {
    await page.close();
  }
});

test.each([
  { reducedMotion: "no-preference", bursts: true },
  { reducedMotion: "reduce", bursts: false },
] as const)(
  "動きの設定が $reducedMotion のとき、上がりきって弾けるしぶきを出すか：$bursts。終わったら残らない",
  async ({ reducedMotion, bursts }) => {
    const page = await browser.newPage({
      viewport: { width: 1280, height: 800 },
      reducedMotion,
    });
    try {
      await page.addInitScript(() => {
        new MutationObserver((records) => {
          for (const { addedNodes } of records)
            for (const node of addedNodes)
              if (
                node instanceof HTMLCanvasElement &&
                node.dataset.particleBurst !== undefined
              )
                document.documentElement.dataset.burst = "true";
        }).observe(document, { childList: true, subtree: true });
      });
      await open(page, "combo");
      const image = page.locator("[data-reaction]").last();
      await image.evaluate(async (element) => {
        await Promise.all(
          element.getAnimations().map((animation) => animation.finished),
        );
      });
      await expect
        .poll(() => page.locator("[data-particle-burst]").count(), {
          timeout: 5_000,
        })
        .toBe(0);
      expect(
        await page.evaluate(() => document.documentElement.dataset.burst),
      ).toBe(bursts ? "true" : undefined);
    } finally {
      await page.close();
    }
  },
);

test.each(
  byViewport(
    { width: 1280, height: 800, story: "crowded" },
    { width: 390, height: 844, story: "crowded-phone" },
  ),
)(
  "$width × $height : 弾けた粒も左 1/3 から出ない",
  async ({ story, ...viewport }) => {
    const page = await browser.newPage({
      viewport,
      reducedMotion: "no-preference",
    });
    try {
      // 粒を描く canvas を1コマごとに読み、左 1/3 の内と外に色が付いたかを記録する。
      await page.addInitScript(() => {
        const painted = { inside: 0, outside: 0 };
        Object.assign(window, { painted });
        const count = (canvas: HTMLCanvasElement, from: number, to: number) => {
          const data = canvas
            .getContext("2d")
            ?.getImageData(from, 0, to - from, canvas.height).data;
          let pixels = 0;
          for (let i = 3; i < (data?.length ?? 0); i += 4)
            if (data?.[i]) pixels++;
          return pixels;
        };
        const read = () => {
          const canvas = document.querySelector<HTMLCanvasElement>(
            "canvas[data-particle-burst]",
          );
          if (canvas?.width && canvas.height) {
            const edge = Math.ceil(canvas.width / 3) + 1;
            painted.inside += count(canvas, 0, edge);
            painted.outside += count(canvas, edge, canvas.width);
          }
          requestAnimationFrame(read);
        };
        requestAnimationFrame(read);
      });
      await open(page, story);
      const painted = () =>
        page.evaluate(
          () =>
            (
              window as unknown as {
                painted: { inside: number; outside: number };
              }
            ).painted,
        );
      await expect
        .poll(async () => (await painted()).inside, { timeout: 8_000 })
        .toBeGreaterThan(0);
      await expect
        .poll(() => page.locator("[data-particle-burst]").count(), {
          timeout: 8_000,
        })
        .toBe(0);
      expect((await painted()).outside).toBe(0);
    } finally {
      await page.close();
    }
  },
  20_000,
);
