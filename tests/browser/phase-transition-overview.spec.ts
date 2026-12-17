import { type Browser, chromium } from "playwright";
import { afterAll, beforeAll, expect, test } from "vitest";
import { PHASE_TRANSITION_MS } from "@/features/room/logic/use-phase-transition";
import { sizes } from "./viewports";

const origin = process.env.STORYBOOK_TEST_URL ?? "http://127.0.0.1:6006";
let browser: Browser;
beforeAll(async () => {
  browser = await chromium.launch();
});
afterAll(async () => {
  await browser?.close();
});

// フェーズを移る途中で引ききったとき、①課題・②問い・③アイデアの盤面が名前ごと全部画面に入り、
// 全体の中での位置が分かる。
test.each(
  sizes([1280, 800], [768, 1024], [390, 844]).flatMap(([width, height]) =>
    (["issue-to-question", "question-to-idea"] as const).map(
      (story) => [width, height, story] as const,
    ),
  ),
)(
  "幅%d・高さ%dの%sで、引ききった所で三つの盤面が全部見える",
  async (width, height, story) => {
    const page = await browser.newPage({ viewport: { width, height } });
    try {
      await page.goto(
        `${origin}/iframe.html?id=room-phasetransitionstage--${story}&viewMode=story`,
      );
      await page.getByRole("button", { name: "もう一度" }).click();
      await page.locator('[data-phase-transition-stage="active"]').waitFor();
      // 引ききって次の盤面へ寄り始める前（全体の 30〜72%）の真ん中で止めて測る。
      const outside = await page.evaluate((time) => {
        for (const animation of document.getAnimations()) {
          animation.pause();
          animation.currentTime = time;
        }
        const stage = document
          .querySelector('[data-phase-transition-stage="active"]')
          ?.getBoundingClientRect();
        if (!stage) return ["舞台がありません"];
        const targets = [
          ...document.querySelectorAll<HTMLElement>(
            "[data-phase-transition-stage] section[data-phase]",
          ),
        ].flatMap((frame) => [frame, ...frame.querySelectorAll("p")]);
        if (targets.length !== 6) return [`枠と名前の数が ${targets.length}`];
        return targets
          .filter((target) => {
            const rect = target.getBoundingClientRect();
            return (
              rect.left < stage.left ||
              rect.top < stage.top ||
              rect.right > stage.right ||
              rect.bottom > stage.bottom
            );
          })
          .map((target) => target.textContent ?? target.tagName);
      }, PHASE_TRANSITION_MS * 0.5);
      expect(outside).toEqual([]);
    } finally {
      await page.close();
    }
  },
);
