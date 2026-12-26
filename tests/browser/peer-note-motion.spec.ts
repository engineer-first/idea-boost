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
// 時計を手で進める幅。1 コマ（16ms）を割り切り、コマを描き終えてから次の位置を届ける。
const TICK_MS = 8;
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
  let playing = true;
  const played = page
    .evaluate(playPeerDrag, {
      arrivals,
      startX: drag.startX,
      endAt: endOf(drag, arrivals),
    })
    .finally(() => {
      playing = false;
    });
  // 混んだ機械では位置が台本より遅れて届き、コマも落ちる。機械の速さに左右されないよう、時計を手で進める。
  const ticking = (async () => {
    while (playing) await page.clock.runFor(TICK_MS);
  })();
  const [samples] = (await Promise.all([played, ticking])) as [
    Sample[],
    unknown,
  ];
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
        await page.clock.install();
        await page.goto(
          `${storybook}/iframe.html?id=room-perf-board--notes-20&viewMode=story&args=phaseKey:${phaseKey}`,
        );
        await page.getByTestId("note-card").nth(19).waitFor();
        // 止める時刻は早送りで進むので待たない。届く前に過ぎると例外になるため、余裕を大きく取る。
        await page.clock.pauseAt(
          await page.evaluate(() => Date.now() + 60_000),
        );
        for (const drag of [DRAGS.急な折り返し, DRAGS.離した瞬間]) {
          expect(await problems(page, drag)).toEqual([]);
        }
      } finally {
        await page.close();
      }
    },
  );
});
