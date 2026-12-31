import { chromium, type Locator } from "playwright";
import { expect, it } from "vitest";
import { boxOf, overlaps } from "./geometry";
import { sizes } from "./viewports";

const origin = process.env.STORYBOOK_TEST_URL ?? "http://127.0.0.1:6006";

/** 中央を押したとき、ほかの部品ではなく、その操作に届くか。 */
const receivesClick = (locator: Locator) =>
  locator.evaluate((element) => {
    const box = element.getBoundingClientRect();
    const hit = document.elementFromPoint(
      box.x + box.width / 2,
      box.y + box.height / 2,
    );
    return hit !== null && element.contains(hit);
  });

// 決めた内容が長いと、確定済みの帯は 1280〜1366 前後で左下の検索の欄に届く（#2618）。
// 1279 は、帯の置き方が切り替わる境目。
it.each(
  sizes(
    [1920, 1080],
    [1440, 900],
    [1366, 768],
    [1280, 800],
    [1279, 800],
    [820, 1180],
  ),
)(
  "%ix%ipxで確定後に付箋を探すと、検索の操作も「元の場所」も確定済みの帯に隠れない",
  async (width, height) => {
    const browser = await chromium.launch();
    try {
      const page = await browser.newPage({ viewport: { width, height } });
      await page.goto(
        `${origin}/iframe.html?id=room-roomboardview--decided-note-search&viewMode=story`,
      );
      const band = page.locator('[data-testid="phase-loop-hud"] > *');
      await band.waitFor();
      const restingBottom = await band.evaluate(
        (element) => element.getBoundingClientRect().bottom,
      );

      await page.getByRole("button", { name: "付箋を探す" }).click();
      await page
        .getByRole("textbox", { name: "付箋を探す" })
        .fill("グループワーク");
      for (const name of ["前の当たり", "次の当たり", "検索を閉じる"]) {
        const button = page.getByRole("button", { name });
        await button.waitFor();
        expect(await receivesClick(button), name).toBe(true);
      }
      expect(
        overlaps(
          await boxOf(page.getByTestId("note-search-bar")),
          await boxOf(band),
        ),
      ).toBe(false);
      expect(
        overlaps(
          await boxOf(page.getByTestId("canvas-tool-bar")),
          await boxOf(band),
        ),
      ).toBe(false);

      await page.getByRole("button", { name: "検索を閉じる" }).click();
      const back = page.getByTestId("note-search-return");
      await back.waitFor();
      expect(await receivesClick(back)).toBe(true);
      expect(overlaps(await boxOf(back), await boxOf(band))).toBe(false);

      await back.click();
      await back.waitFor({ state: "detached" });
      expect(
        await band.evaluate(
          (element) => element.getBoundingClientRect().bottom,
        ),
      ).toBe(restingBottom);
    } finally {
      await browser.close();
    }
  },
  60_000,
);

// 2 軸マップの投票は、パレットが広く、1280〜1340 前後で左下の検索の欄に届く。
it.each(sizes([1366, 768], [1280, 800], [1279, 800], [1024, 768]))(
  "%ix%ipxで2軸マップの投票中に付箋を探すと、検索を閉じる操作が投票パレットに隠れない",
  async (width, height) => {
    const browser = await chromium.launch();
    try {
      const page = await browser.newPage({ viewport: { width, height } });
      await page.goto(
        `${origin}/iframe.html?id=room-roomboardview--idea-map-voting-note-search&viewMode=story`,
      );
      const palette = page.locator('[data-testid="vote-palette-hud"] > *');
      await palette.waitFor();
      await page.getByRole("button", { name: "付箋を探す" }).click();
      const bar = page.getByTestId("note-search-bar");
      expect(overlaps(await boxOf(bar), await boxOf(palette))).toBe(false);
      const close = page.getByRole("button", { name: "検索を閉じる" });
      expect(await receivesClick(close)).toBe(true);
    } finally {
      await browser.close();
    }
  },
  60_000,
);

// スマホ縦の「付箋を探す」は右下の端に出る。2 軸マップの投票は、パレットが画面の幅いっぱいに広がる（#2620）。
it.each(sizes([390, 844], [430, 932]))(
  "%ix%ipxで2軸マップの投票中に、「付箋を探す」も投票のシールも押せる",
  async (width, height) => {
    const browser = await chromium.launch();
    try {
      const page = await browser.newPage({ viewport: { width, height } });
      await page.goto(
        `${origin}/iframe.html?id=room-roomboardview--idea-map-voting-note-search&viewMode=story`,
      );
      const palette = page.locator("[data-vote-palette]");
      const open = page.getByRole("button", { name: "付箋を探す" });
      expect(overlaps(await boxOf(open), await boxOf(palette))).toBe(false);
      for (const sticker of await palette.getByRole("button").all())
        expect(await receivesClick(sticker)).toBe(true);

      await open.click();
      await page.getByRole("button", { name: "検索を閉じる" }).click();
      await open.waitFor();
      expect(overlaps(await boxOf(open), await boxOf(palette))).toBe(false);
    } finally {
      await browser.close();
    }
  },
  60_000,
);
