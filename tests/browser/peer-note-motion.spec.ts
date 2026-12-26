// ほかの人がとても速く動かした付箋が、実際の盤面で飛んだりカーソルから離れたりしないか。
// 動きの計算そのものは features/notes/logic/peer-motion-fast.spec.ts が細かく見る。ここでは盤面が
// その計算どおりに描くか（離した瞬間の引き渡しと、カーソルとのそろい）だけを見る。
// 背景と外してよい条件は docs/development/guardrails.md。
import { type Browser, chromium, type Page } from "playwright";
import { afterAll, beforeAll, describe, expect, test } from "vitest";
import {
  arrivalsOf,
  DRAGS,
  type Drag,
  endOf,
  gapOf,
  LINKS,
  problemsOf,
  qualityOf,
  type Sample,
} from "../../features/notes/logic/peer-motion.fixture";
import { playPeerDrag } from "../../scripts/perf/peer-motion-page.mjs";

const storybook = process.env.STORYBOOK_TEST_URL ?? "http://127.0.0.1:6006";
// 混んだ機械ではコマが落ちて数字が悪くなる。悪い動き方は何度測っても悪いので、良い回が 1 回あればよい。
const TRIES = 3;
const LIMITS = {
  lagMs: 130,
  wobblePx: 26,
  leap: 1.6,
  stalls: 1,
  settleMs: 160,
};
const GAP_PX = 8;

let browser: Browser;
beforeAll(async () => {
  browser = await chromium.launch();
});
afterAll(() => browser.close());

async function problems(page: Page, drag: Drag): Promise<string[]> {
  const arrivals = arrivalsOf(drag, LINKS.そろった回線);
  const samples = (await page.evaluate(playPeerDrag, {
    arrivals,
    startX: drag.startX,
    endAt: endOf(drag, arrivals),
  })) as Sample[];
  const gap = gapOf(samples);
  return [
    ...problemsOf(
      qualityOf(
        drag,
        samples.map(({ at, note }) => ({ at, x: note })),
      ),
      LIMITS,
    ),
    ...(gap > GAP_PX
      ? [`カーソルから離れる px: ${gap}（上限 ${GAP_PX}）`]
      : []),
  ];
}

describe("ほかの人がとても速く動かした付箋", () => {
  test.each([
    ["整理のステップ", "1-3"],
    ["フリーボード", "free"],
  ])(
    "%sで、折り返しでも離した瞬間でも、飛ばずカーソルと一緒に動く",
    async (_, phaseKey) => {
      const page = await browser.newPage({
        viewport: { width: 1440, height: 900 },
      });
      try {
        await page.goto(
          `${storybook}/iframe.html?id=room-perf-board--notes-20&viewMode=story&args=phaseKey:${phaseKey}`,
        );
        await page.getByTestId("note-card").nth(19).waitFor();
        for (const drag of [DRAGS.急な折り返し, DRAGS.離した瞬間]) {
          let found: string[] = [];
          for (let i = 0; i < TRIES; i += 1) {
            found = await problems(page, drag);
            if (found.length === 0) break;
          }
          expect(found).toEqual([]);
        }
      } finally {
        await page.close();
      }
    },
  );
});
