// 「自分でカスタム」の組み立ての画面。作るボタンへ届くことと、行を持って枠の端・部品へ運ぶ操作。
import { chromium, type Page } from "playwright";
import { expect, test } from "vitest";
import { sizes } from "./viewports";

const origin = process.env.STORYBOOK_TEST_URL ?? "http://127.0.0.1:6006";

test.each(sizes([1280, 720], [390, 844]))(
  "%i×%ipxで、組み立てる欄の後ろの作るボタンまで送れて、キーボードでも届く",
  async (width, height) => {
    const browser = await chromium.launch();
    try {
      const page = await browser.newPage({
        viewport: { width, height },
        reducedMotion: "reduce",
      });
      await page.goto(
        `${origin}/iframe.html?id=home-homeflowview--default&viewMode=story`,
      );
      const create = page.getByRole("button", {
        name: "この流れでルームを作る",
      });
      await create.waitFor({ state: "visible" });
      expect(
        await page.evaluate(
          () => document.documentElement.scrollWidth <= innerWidth,
        ),
      ).toBe(true);
      await create.scrollIntoViewIfNeeded();
      const box = await create.boundingBox();
      expect(box).not.toBeNull();
      expect((box?.y ?? -1) >= 0).toBe(true);
      expect((box?.y ?? 0) + (box?.height ?? 0) <= height).toBe(true);
      // テーマ欄から Tab で進み、作るボタンにたどり着く。どの行も外せるので、行ごとに
      // 並び・時間・外す・画面を見るの止まり先がある（スマホ幅は今 88 か所）。
      await page.getByRole("textbox", { name: "テーマ（任意）" }).focus();
      let reached = false;
      for (let i = 0; i < 120 && !reached; i++) {
        await page.keyboard.press("Tab");
        reached = await create.evaluate(
          (element) => element === document.activeElement,
        );
      }
      expect(reached).toBe(true);
    } finally {
      await browser.close();
    }
  },
  60_000,
);

// ここから下は、左に見本・右に組み立てる枠を置く広い画面。枠の中だけを送る。
type Band = { top: number; bottom: number; middle: number };
async function openWide(
  run: (page: Page) => Promise<void>,
  { width = 1280, height = 720 } = {},
) {
  const browser = await chromium.launch();
  try {
    const page = await browser.newPage({
      viewport: { width, height },
      reducedMotion: "reduce",
    });
    page.setDefaultTimeout(5000);
    await page.goto(
      `${origin}/iframe.html?id=home-homeflowview--default&viewMode=story`,
    );
    await page.locator("[data-flow-step]").first().waitFor();
    await page.getByTestId("flow-board-sample").waitFor();
    await run(page);
  } finally {
    await browser.close();
  }
}
const stepIds = (page: Page) =>
  page
    .locator("[data-flow-step]")
    .evaluateAll((rows) =>
      rows.map((row) => row.getAttribute("data-flow-step")),
    );
const partsOf = async (page: Page) => {
  const box = await page
    .getByRole("group", { name: "持って足す" })
    .boundingBox();
  if (!box) throw new Error("部品の帯が見えない");
  return {
    top: box.y,
    bottom: box.y + box.height,
    middle: box.y + box.height / 2,
  };
};
const panelScroll = (page: Page) =>
  page
    .locator('[data-variant="custom"] form > fieldset')
    .evaluate((element) => element.scrollTop);
// 1-3 の行を持って、少し動かしたところまで。
async function holdRow(page: Page) {
  const target = page.locator('[data-flow-step="1-3"]');
  // 狭い幅では、上の行の下に見本が入り、開いた時は画面の外にある。
  await target.scrollIntoViewIfNeeded();
  const row = await target.boundingBox();
  if (!row) throw new Error("行が見えない");
  const x = row.x + 160;
  await page.mouse.move(x, row.y + 12);
  await page.mouse.down();
  await page.mouse.move(x, row.y + 24, { steps: 3 });
  return x;
}

test.each([
  { name: "部品の帯のすぐ上", at: (band: Band) => [band.top - 8] },
  { name: "枠の一番下の端", at: (band: Band) => [band.bottom - 4] },
  {
    name: "帯のすぐ上から、帯の真ん中へ入った所",
    at: (band: Band) => [band.top - 8, band.middle],
  },
])(
  "行を $name へ持っていくと枠が送られ、そのまま離しても外れず、見えている行の間へ入る",
  async ({ at }) => {
    await openWide(async (page) => {
      const before = await stepIds(page);
      const band = await partsOf(page);
      const x = await holdRow(page);
      for (const y of at(band)) {
        await page.mouse.move(x, y, { steps: 2 });
        await page.waitForTimeout(350);
      }
      // 終わりまで送られて止まるまで待つ。
      await expect
        .poll(async () => {
          const top = await panelScroll(page);
          await page.waitForTimeout(100);
          return top > 0 && top === (await panelScroll(page));
        })
        .toBe(true);
      const line = await page
        .locator("[data-flow-gap][data-active]")
        .boundingBox();
      expect(line?.y).toBeLessThan(band.top);
      expect(await page.locator("fieldset[data-drop-active]").count()).toBe(0);
      await page.mouse.up();
      expect(await page.getByRole("status").first().textContent()).toContain(
        "動かしました",
      );
      const after = await stepIds(page);
      expect(after).toHaveLength(before.length);
      expect(after.indexOf("1-3")).not.toBe(before.indexOf("1-3"));
    });
  },
);

test("下へ送った後、上の端へ持っていくと上へ送られる", async () => {
  await openWide(async (page) => {
    const band = await partsOf(page);
    const x = await holdRow(page);
    await page.mouse.move(x, band.top - 8, { steps: 2 });
    await expect.poll(() => panelScroll(page)).toBeGreaterThan(60);
    const top = await page
      .locator('[data-variant="custom"] form > fieldset')
      .evaluate((element) => element.getBoundingClientRect().top);
    await page.mouse.move(x, top + 6, { steps: 2 });
    await expect
      .poll(() =>
        page
          .locator('[data-flow-step="1-1"]')
          .evaluate((row) => row.getBoundingClientRect().top),
      )
      .toBeGreaterThan(top);
    await page.keyboard.press("Escape");
    await page.mouse.up();
    expect((await stepIds(page))[2]).toBe("1-3");
  });
});

test("行をまっすぐ部品の帯へ運ぶと外れ、枠を送っても「元に戻す」が見えて戻せる。知らせは少し経つと引く", async () => {
  await openWide(async (page) => {
    const before = await stepIds(page);
    const band = await partsOf(page);
    const remove = async () => {
      const x = await holdRow(page);
      await page.mouse.move(x, band.middle, { steps: 2 });
      expect(await page.getByText("ここで離すと外す").isVisible()).toBe(true);
      await page.mouse.up();
      await expect.poll(() => stepIds(page)).not.toContain("1-3");
    };
    await remove();
    const undo = page.getByRole("button", { name: "元に戻す" });
    const fieldset = page.locator('[data-variant="custom"] form > fieldset');
    for (const scroll of [0, 120]) {
      await fieldset.evaluate((element, top) => {
        element.scrollTop = top;
      }, scroll);
      const box = await undo.boundingBox();
      expect((box?.y ?? 0) + (box?.height ?? 0)).toBeLessThanOrEqual(band.top);
      expect(box?.y).toBeGreaterThan(200);
    }
    await undo.click();
    await expect.poll(() => stepIds(page)).toEqual(before);
    await fieldset.evaluate((element) => {
      element.scrollTop = 0;
    });
    await remove();
    await page.mouse.move(5, 5);
    await undo.waitFor({ state: "detached", timeout: 12_000 });
    expect(await stepIds(page)).not.toContain("1-3");
  });
}, 40_000);

test("行を止めずにゆっくり部品の帯の真ん中へ運んでも、枠は送られず、離すと外れる", async () => {
  await openWide(async (page) => {
    const before = await stepIds(page);
    const band = await partsOf(page);
    const x = await holdRow(page);
    // 送り始める範囲（帯のすぐ上）を、1 秒あたり 200px で通り過ぎる。
    const start = band.top - 100;
    await page.mouse.move(x, start, { steps: 2 });
    const startedAt = Date.now();
    for (let y = start; y < band.middle; ) {
      y = Math.min(band.middle, start + (Date.now() - startedAt) * 0.2);
      await page.mouse.move(x, y);
    }
    expect(await page.getByText("ここで離すと外す").isVisible()).toBe(true);
    expect(await panelScroll(page)).toBe(0);
    await page.mouse.up();
    await expect.poll(() => stepIds(page)).toHaveLength(before.length - 1);
  });
});

test("部品が流れの下に続く幅では、行を画面の下の端へ持っていくと部品が見えるまで送られ、部品の上で離すと外れる", async () => {
  for (const width of [640, 900])
    await openWide(
      async (page) => {
        const before = await stepIds(page);
        const x = await holdRow(page);
        await page.mouse.move(x, 794, { steps: 2 });
        await expect
          .poll(async () => (await partsOf(page)).bottom, { timeout: 5000 })
          .toBeLessThanOrEqual(801);
        const parts = await partsOf(page);
        await page.mouse.move(x, parts.middle, { steps: 2 });
        await page.mouse.up();
        await expect.poll(() => stepIds(page)).toHaveLength(before.length - 1);
      },
      { width, height: 800 },
    );
});

test.each([640, 900, 1280])(
  "幅 %i で、行を画面の下の端に止めて送り、動かさずに離しても外れない。動かして部品の上で離すと外れ、元に戻せる",
  async (width) => {
    await openWide(
      async (page) => {
        const before = await stepIds(page);
        const row = page.locator('[data-flow-step="1-3"]');
        // 下の端で止めて、送り終えて止まるまで待つ。
        const parkAtEdge = async () => {
          const x = await holdRow(page);
          const start = await row.evaluate(
            (e) => e.getBoundingClientRect().top,
          );
          const y = width < 1024 ? 785 : (await partsOf(page)).bottom - 4;
          await page.mouse.move(x, y, { steps: 2 });
          let last = start;
          await expect
            .poll(
              async () => {
                const top = await row.evaluate(
                  (e) => e.getBoundingClientRect().top,
                );
                const stopped = top < start && top === last;
                last = top;
                return stopped;
              },
              { timeout: 5000, interval: 150 },
            )
            .toBe(true);
          return x;
        };
        await parkAtEdge();
        expect(await page.locator("[data-drop-active]").count()).toBe(0);
        await page.mouse.up();
        await page.waitForTimeout(200);
        expect(await stepIds(page)).toHaveLength(before.length);

        await page.reload();
        await page.getByTestId("flow-board-sample").waitFor();
        const x = await parkAtEdge();
        const parts = await partsOf(page);
        // 1024px 以上は、流れの中まで戻してから帯へ運ぶと外れる。
        await page.mouse.move(x, parts.top - 90, { steps: 3 });
        await page.mouse.move(x, parts.middle, { steps: 2 });
        expect(await page.getByText("ここで離すと外す").isVisible()).toBe(true);
        await page.mouse.up();
        await expect.poll(() => stepIds(page)).toHaveLength(before.length - 1);
        await page.getByRole("button", { name: "元に戻す" }).click();
        await expect.poll(() => stepIds(page)).toEqual(before);
      },
      { width, height: 800 },
    );
  },
  30_000,
);

test("行の中に見本を出す幅では、最初のステップの見本から見せる", async () => {
  await openWide(
    async (page) => {
      const sample = page.locator(
        '[data-flow-step="1-1"] [data-testid="flow-board-sample"]',
      );
      expect(await sample.getAttribute("data-scene")).toBe("1-1");
    },
    { width: 390, height: 844 },
  );
});

test("部品を帯の中で少しずれて押しても、足されず、枠も送られない", async () => {
  await openWide(async (page) => {
    const before = await stepIds(page);
    const part = await page
      .getByRole("button", { name: "投票を足す" })
      .boundingBox();
    if (!part) throw new Error("部品が見えない");
    for (const dy of [-6, 6]) {
      await page.mouse.move(part.x + 20, part.y + part.height / 2);
      await page.mouse.down();
      await page.mouse.move(part.x + 24, part.y + part.height / 2 + dy, {
        steps: 3,
      });
      await page.waitForTimeout(300);
      await page.mouse.up();
    }
    expect(await stepIds(page)).toEqual(before);
    expect(await panelScroll(page)).toBe(0);
  });
});

test.each([
  { width: 1440, height: 800, rows: 12 },
  { width: 1280, height: 720, rows: 10 },
  { width: 1024, height: 700, rows: 8 },
])(
  "$width × $height で開くと、決まった場面の見本が左に大きく見え、流れが $rows 行以上見える",
  async ({ width, height, rows }) => {
    await openWide(
      async (page) => {
        const sample = page.getByTestId("flow-board-sample");
        expect(await sample.getAttribute("data-scene")).toBe("3-5");
        expect(await page.getByText("3-5", { exact: false }).count()).toBe(2);
        const panel = await page
          .locator('[data-variant="custom"] form > fieldset')
          .boundingBox();
        const box = await sample.boundingBox();
        expect(box?.width).toBeGreaterThan(width * 0.45);
        expect((box?.x ?? 0) + (box?.width ?? 0)).toBeLessThan(panel?.x ?? 0);
        const band = await partsOf(page);
        const visible = await page
          .locator("[data-flow-step]")
          .evaluateAll(
            (elements, bottom) =>
              elements.filter(
                (row) => row.getBoundingClientRect().bottom <= bottom,
              ).length,
            band.top + 1,
          );
        expect(visible).toBeGreaterThanOrEqual(rows);
        // 帯は枠の幅いっぱいで、後ろの行が下に出ない。
        expect(Math.round(band.bottom)).toBe(
          Math.round((panel?.y ?? 0) + (panel?.height ?? 0)),
        );
      },
      { width, height },
    );
  },
);

test("行を選ぶと左の見本がその場面に替わり、フリーボードの付箋の形も左の見本に出る", async () => {
  await openWide(async (page) => {
    const sample = page.getByTestId("flow-board-sample");
    await page
      .locator('[data-flow-step="1-4"]')
      .click({ position: { x: 160, y: 12 } });
    await expect.poll(() => sample.getAttribute("data-scene")).toBe("1-4");
    await page
      .getByRole("radio", { name: "フリーボード" })
      .check({ force: true });
    const bubbles = sample.locator('[data-note-style="bubble"]');
    await expect.poll(() => sample.getAttribute("data-shape")).toBe("free");
    expect(await bubbles.count()).toBe(0);
    await page.getByRole("radio", { name: "ふきだし" }).check({ force: true });
    await expect.poll(() => bubbles.count()).toBe(3);
  });
});
