import { chromium } from "playwright";
import { expect, it } from "vitest";
import { sizes } from "./viewports";

const origin = process.env.STORYBOOK_TEST_URL ?? "http://127.0.0.1:6006";

// スマホ・タブレットの指の操作。盤面は 1 本の指でパンし、2 本の指で広げると拡大する。
// ブラウザに操作を奪われると、パンが途中で止まり、ページ全体（上部の帯や道具ごと）が拡大される。
it.each(sizes([402, 874], [820, 1180]))(
  "%ix%ipxで1本の指のパンが最後まで届き、2本の指で広げると盤面だけが拡大する",
  async (width, height) => {
    const browser = await chromium.launch();
    try {
      const context = await browser.newContext({
        viewport: { width, height },
        hasTouch: true,
        isMobile: true,
      });
      const page = await context.newPage();
      await page.goto(
        `${origin}/iframe.html?id=room-roomboardview--canvas-pan-interaction&viewMode=story`,
      );
      await page.getByTestId("canvas-zoom-bar").waitFor();
      await page.evaluate(() => document.fonts.ready);
      await page.keyboard.press("Escape");
      await page.waitForTimeout(1000);
      // 盤面の背景で、付箋や道具に重ならない点を探す。
      const findStart = () =>
        page.evaluate(() => {
          const blocked = [
            ...document.querySelectorAll(
              '[data-testid="note-card"], .board-hud, [data-testid="board-header-row"] > *',
            ),
          ].map((element) => element.getBoundingClientRect());
          const free = (x: number, y: number) =>
            !blocked.some(
              (box) =>
                x >= box.left - 8 &&
                x <= box.right + 8 &&
                y >= box.top - 8 &&
                y <= box.bottom + 8,
            );
          for (let y = innerHeight * 0.4; y < innerHeight * 0.85; y += 10)
            for (let x = 20; x < innerWidth - 140; x += 10)
              if (free(x, y) && free(x + 130, y)) return { x, y };
          return null;
        });
      const start = await findStart();
      expect(start).not.toBeNull();
      if (!start) return;
      const cdp = await context.newCDPSession(page);
      const touch = (
        type: "touchStart" | "touchMove" | "touchEnd",
        points: [number, number][],
      ) =>
        cdp.send("Input.dispatchTouchEvent", {
          type,
          touchPoints: points.map(([x, y], id) => ({ x, y, id })),
        });
      const transform = () =>
        page
          .getByTestId("board-canvas")
          .evaluate((element) => element.style.transform);
      const zoom = () =>
        page
          .getByRole("button", { name: "ズームを100%に戻す" })
          .textContent()
          .then((text) => text ?? "");

      const before = await transform();
      await touch("touchStart", [[start.x, start.y]]);
      for (let step = 1; step <= 6; step += 1)
        await touch("touchMove", [[start.x + step * 10, start.y]]);
      await touch("touchEnd", []);
      await expect.poll(transform).not.toBe(before);
      // パンは視野の平行移動だけなので、盤面の移動量が指の移動量と同じになる。
      const translateX = (value: string) =>
        Number(/translate3d\((-?[\d.]+)px/.exec(value)?.[1]);
      const panned = translateX(await transform());
      const original = translateX(before);
      expect(panned - original).toBeCloseTo(60, 0);

      const zoomBefore = Number.parseInt(await zoom(), 10);
      // パンで盤面が動いたので、空いた点を探し直す。
      const pinchStart = await findStart();
      expect(pinchStart).not.toBeNull();
      if (!pinchStart) return;
      await touch("touchStart", [[pinchStart.x, pinchStart.y]]);
      await touch("touchMove", [[pinchStart.x + 5, pinchStart.y]]);
      await touch("touchStart", [
        [pinchStart.x + 5, pinchStart.y],
        [pinchStart.x + 65, pinchStart.y],
      ]);
      for (let step = 1; step <= 6; step += 1)
        await touch("touchMove", [
          [pinchStart.x + 5 - step * 5, pinchStart.y],
          [pinchStart.x + 65 + step * 5, pinchStart.y],
        ]);
      await touch("touchEnd", []);
      await expect
        .poll(async () => Number.parseInt(await zoom(), 10))
        .toBeGreaterThan(zoomBefore);
      expect(await page.evaluate(() => window.visualViewport?.scale)).toBe(1);
    } finally {
      await browser.close();
    }
  },
  60_000,
);
