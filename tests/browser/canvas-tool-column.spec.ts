import { mkdir } from "node:fs/promises";
import { chromium, type Locator, type Page } from "playwright";
import { expect, it } from "vitest";
import { sizes } from "./viewports";

const origin = process.env.STORYBOOK_TEST_URL ?? "http://127.0.0.1:6006";
const output = "test-results/board-layout";

// 案A（#1681）：道具は左の縦の列、ズームは左下の横の列。
// 左上のカード・下部中央の操作（AI でグループ分け・戻る操作・投票）・ヒントくんと重ならない。
const stories = [
  "room-roomboardlayout--phase-1-step-3",
  "room-roomboardview--guide-phase-1-step-4",
  "room-roomboardview--guide-phase-2-step-3",
  // 結果ステップの「もう一度投票する」「キャンセル」は、下中央の操作でいちばん幅が広い。
  "room-roomboardview--guide-phase-2-step-4",
  "room-roomboardview--idea-map-workspace",
  "room-roomboardlayout--sharing-complete",
] as const;

// 道具の列・ズームの列と重なってはいけない画面の部品。
// 下部中央の操作は画面幅いっぱいの透明な枠に入っているので、中身の箱を測る。
const neighbors = [
  '[data-testid="board-context-hud"]',
  '[data-testid="board-control-hud"]',
  '[data-testid="board-step-bar"]',
  '[data-testid="phase-loop-hud"] > *',
  '[data-testid="presenter-view-hud"] > *',
  '[data-testid="vote-palette-hud"] > *',
  '[data-testid="board-character"]',
] as const;
const bottomCenter = [
  '[data-testid="phase-loop-hud"] > *',
  '[data-testid="vote-palette-hud"] > *',
] as const;

async function visibleBox(locator: Locator) {
  if ((await locator.count()) === 0) return null;
  const box = await locator.first().boundingBox();
  return box && box.width > 0 && box.height > 0 ? box : null;
}

function overlaps(
  a: { x: number; y: number; width: number; height: number },
  b: { x: number; y: number; width: number; height: number },
) {
  return (
    Math.min(a.x + a.width, b.x + b.width) > Math.max(a.x, b.x) + 1 &&
    Math.min(a.y + a.height, b.y + b.height) > Math.max(a.y, b.y) + 1
  );
}

async function open(page: Page, story: string) {
  await page.goto(`${origin}/iframe.html?id=${story}&viewMode=story`);
  await page.getByTestId("canvas-zoom-bar").waitFor();
  await page.evaluate(() => document.fonts.ready);
  await page.waitForTimeout(300);
}

// iPad 縦（768・820）と 900 は、下中央の操作がズームの列と横に重なりやすい幅（#1693）。
// 640 は、上へ逃がした下中央の操作が道具の列と横に重なりやすい幅。
it.each(
  sizes(
    [1280, 800],
    [1180, 820],
    [900, 1000],
    [640, 900],
    [820, 1180],
    [768, 1024],
    [360, 780],
  ),
)(
  "%ix%ipxで道具の列とズームの列がほかの部品と重ならない",
  async (width, height) => {
    const browser = await chromium.launch();
    try {
      await mkdir(output, { recursive: true });
      const page = await browser.newPage({ viewport: { width, height } });
      for (const story of stories) {
        await open(page, story);
        const tools = await visibleBox(page.getByTestId("canvas-tool-bar"));
        const zoom = await visibleBox(page.getByTestId("canvas-zoom-bar"));
        expect(tools, story).not.toBeNull();
        expect(zoom, story).not.toBeNull();
        if (!tools || !zoom) continue;
        if (width >= 640) {
          // 広い画面：道具は縦の列で、ズームの列の上に左をそろえて置く。
          expect(tools.height, story).toBeGreaterThan(tools.width);
          expect(tools.y + tools.height, story).toBeLessThanOrEqual(zoom.y);
          expect(Math.abs(tools.x - zoom.x), story).toBeLessThanOrEqual(1);
        } else {
          // スマホ縦：下部中央の操作の場所を取らないよう、道具を横にしてズームと同じ段に置く。
          // 道具が多くて入りきらないときだけ、ズームを下の段へ左をそろえて折り返す。
          expect(tools.width, story).toBeGreaterThan(tools.height);
          const sameRow =
            Math.abs(tools.y + tools.height - (zoom.y + zoom.height)) <= 1;
          const wrapped =
            tools.y + tools.height <= zoom.y && Math.abs(tools.x - zoom.x) <= 1;
          expect(sameRow || wrapped, story).toBe(true);
          if (story === "room-roomboardlayout--phase-1-step-3")
            expect(sameRow, story).toBe(true);
        }
        for (const id of neighbors) {
          const other = await visibleBox(page.locator(id));
          if (!other) continue;
          expect(overlaps(tools, other), `${story} ${id}`).toBe(false);
          expect(overlaps(zoom, other), `${story} ${id}`).toBe(false);
        }
        // 下部中央の操作（AI でグループ分け・戻る操作・投票）はヒントくんと重ならない。
        const character = await visibleBox(page.getByTestId("board-character"));
        for (const id of bottomCenter) {
          const hud = await visibleBox(page.locator(id));
          if (!hud || !character) continue;
          expect(overlaps(hud, character), `${story} ${id}`).toBe(false);
        }
        await page.screenshot({
          path: `${output}/canvas-tool-column-${story.split("--")[1]}-${width}.png`,
        });
      }
    } finally {
      await browser.close();
    }
  },
  120_000,
);

// 採用を選ぶ間に手のひらにしたときの案内は、上へ逃がした下中央の操作に隠れない（#1693）。
it.each(sizes([1280, 800], [1024, 768], [768, 1024], [640, 900]))(
  "%ix%ipxで採用を選ぶ間の「選択に戻す」案内が下中央の操作に隠れない",
  async (width, height) => {
    const browser = await chromium.launch();
    try {
      const page = await browser.newPage({ viewport: { width, height } });
      await open(page, "room-roomboardview--guide-phase-2-step-4");
      await page.getByRole("button", { name: "手のひらツール" }).click();
      const hint = await visibleBox(
        page.getByRole("status").filter({ hasText: "「選択」に戻して" }),
      );
      const hud = await visibleBox(
        page.locator('[data-testid="phase-loop-hud"] > *'),
      );
      expect(hint).not.toBeNull();
      expect(hud).not.toBeNull();
      if (hint && hud) expect(overlaps(hint, hud)).toBe(false);
    } finally {
      await browser.close();
    }
  },
  60_000,
);

// スマホ縦では道具・ズームのボタンを 32px 角で並べる。タッチでは見た目を変えずに、
// 押せる範囲を縦 44px まで広げ、ボタンの少し上下を触っても同じボタンが押される。
it.each(sizes([402, 874], [390, 844]))(
  "%ix%ipxのタッチ端末で、道具とズームのボタンは上下 5px の外側を触っても押せる",
  async (width, height) => {
    const browser = await chromium.launch();
    try {
      const page = await browser.newPage({
        viewport: { width, height },
        hasTouch: true,
        isMobile: true,
      });
      await open(page, "room-roomboardlayout--phase-1-step-3");
      const missed = await page.evaluate(() => {
        const names = [
          "選択ツール",
          "手のひらツール",
          "キャンバスを縮小",
          "キャンバスを拡大",
          "付箋全体を表示",
        ];
        const result: string[] = [];
        for (const name of names) {
          const button = document.querySelector<HTMLElement>(
            `button[aria-label="${name}"]`,
          );
          if (!button) {
            result.push(`${name}:missing`);
            continue;
          }
          const box = button.getBoundingClientRect();
          const x = box.left + box.width / 2;
          for (const y of [box.top - 5, box.bottom + 5]) {
            const hit = document.elementFromPoint(x, y);
            if (!hit || !button.contains(hit)) result.push(`${name}@${y}`);
          }
        }
        return result;
      });
      expect(missed).toEqual([]);
    } finally {
      await browser.close();
    }
  },
  60_000,
);
