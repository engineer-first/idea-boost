import { type Browser, chromium, type Page } from "playwright";
import { afterAll, afterEach, beforeAll, expect, test } from "vitest";

// 流れの一覧で、行をブロックとして持つ操作を本物のポインターで確かめる（jsdom では位置が無い）。
// 物語「ステップを外せる」は 1-3 と 3-3 を外した流れから始まる。

const origin = process.env.STORYBOOK_TEST_URL ?? "http://127.0.0.1:6006";
let browser: Browser;
let page: Page;
beforeAll(async () => {
  browser = await chromium.launch();
});
afterEach(async () => {
  await page?.close();
});
afterAll(async () => {
  await browser?.close();
});

async function open(
  story = "room-lobbyflowguide--skippable-steps-wide",
): Promise<void> {
  page = await browser.newPage({
    viewport: { width: 1280, height: 900 },
    reducedMotion: "reduce",
  });
  page.setDefaultTimeout(5000);
  await page.goto(`${origin}/iframe.html?id=${story}&viewMode=story`);
  await page.getByTestId("lobby-flow-guide").waitFor();
}

async function center(selector: string): Promise<{ x: number; y: number }> {
  const box = await page.locator(selector).boundingBox();
  if (!box) throw new Error(`${selector} が見えない`);
  return { x: box.x + box.width / 2, y: box.y + box.height / 2 };
}

// 少しずつ動かして持ち、途中の様子を返してから離す。
async function drag(
  from: string,
  to: string,
  whileHolding?: () => Promise<void>,
): Promise<void> {
  const start = await center(from);
  await page.locator(from).hover();
  await page.mouse.down();
  await page.mouse.move(start.x + 10, start.y + 10, { steps: 4 });
  const end = await center(to);
  await page.mouse.move(end.x, end.y, { steps: 12 });
  await whileHolding?.();
  await page.mouse.up();
}

const total = () =>
  page
    .getByTestId("lobby-flow-guide")
    .getByText(/約\d+分/)
    .first()
    .textContent();

test("外せる行は部品の一覧へ運ぶと外れ、離す前は元の所が薄く残る", async () => {
  await open();
  const before = await total();
  await drag(
    '[data-flow-step="1-4"]',
    'role=group[name="持って足す"]',
    async () => {
      await expect
        .poll(() => page.locator("li[data-dragging]").count())
        .toBe(1);
      expect(await page.getByText("ここで離すと外す").isVisible()).toBe(true);
    },
  );
  await expect
    .poll(() => page.locator('[data-flow-step="1-4"]').count())
    .toBe(0);
  expect(await page.getByRole("status").textContent()).toContain(
    "1-4 投票を外しました",
  );
  expect(await total()).not.toBe(before);
});

test("外せない行は部品の一覧で離しても元の所へ戻り、線は元の所にしか出ない", async () => {
  await open();
  await drag('[data-flow-step="1-5"]', 'role=group[name="持って足す"]');
  expect(await page.locator('[data-flow-step="1-5"]').count()).toBe(1);
  // 元の所の近くで持つと、その行の上の行の間にだけ線が出る。
  await drag('[data-flow-step="1-5"]', '[data-flow-step="1-5"]', async () => {
    const active = page.locator("[data-flow-gap][data-active]");
    await expect.poll(() => active.count()).toBe(1);
    const gap = await active.getAttribute("data-flow-gap");
    expect(gap).toBe("1:4");
  });
  expect(await page.locator('[data-flow-step="1-5"]').count()).toBe(1);
});

test("部品を入る所まで運ぶと青い線が出て、離すとそこへ入る。入らない所で離すと何も足さない", async () => {
  await open();
  // 入らない所（2 つ目のフェーズ）で離す。
  await drag('button[aria-label="グループ化を足す"]', '[data-flow-step="2-2"]');
  expect(await page.locator('[data-flow-step="1-3"]').count()).toBe(0);
  await drag(
    'button[aria-label="グループ化を足す"]',
    '[data-flow-gap="1:2"]',
    async () => {
      await expect
        .poll(() => page.locator('[data-flow-gap="1:2"][data-active]').count())
        .toBe(1);
    },
  );
  await expect
    .poll(() => page.locator('[data-flow-step="1-3"]').count())
    .toBe(1);
});

test("盤面の見本は、マウスを乗せた行の画面に変わり、その行の高さへ寄る", async () => {
  await open("room-lobbyflowguide--board-sample-wide");
  const sample = page.getByTestId("flow-board-sample");
  await expect.poll(() => sample.getAttribute("data-scene")).toBe("1-1");
  const row = page.locator('[data-flow-step="1-4"]');
  await row.hover();
  await expect.poll(() => sample.getAttribute("data-scene")).toBe("1-4");
  await expect.poll(() => row.getAttribute("data-previewed")).toBe("true");
  const rowBox = await row.boundingBox();
  const sampleBox = await sample.boundingBox();
  if (!rowBox || !sampleBox) throw new Error("見本か行が見えない");
  // 見本は選んだ行の横にある（縦の範囲が重なる）。
  expect(sampleBox.y).toBeLessThan(rowBox.y + rowBox.height);
  expect(sampleBox.y + sampleBox.height).toBeGreaterThan(rowBox.y);
});

test("並べ替えられる流れでは、共有と決定の間の行を持って動かすと、離した所へ入り、共有より前には入らない", async () => {
  await open("room-lobbyflowguide--arrangeable-steps-wide");
  const rows = () =>
    page
      .locator('li[data-flow-step^="1-"]')
      .evaluateAll((items) =>
        items.map((item) => (item as HTMLElement).dataset.flowStep),
      );
  await drag('li[data-flow-step="1-3"]', '[data-flow-gap="1:4"]', async () => {
    // 共有の前（1:1）には線を出さない。
    expect(
      await page.locator('[data-flow-gap="1:1"][data-active]').count(),
    ).toBe(0);
  });
  await expect.poll(rows).toEqual(["1-1", "1-2", "1-4", "1-3", "1-5"]);
  await expect
    .poll(() => page.getByRole("status").first().textContent())
    .toContain("1-3 グループ化を4番目へ動かしました");
  // 共有より前へ運んでも線は出ず、いちばん近い置ける所（共有のすぐ後）へ入る。
  await drag('li[data-flow-step="1-3"]', '[data-flow-gap="1:1"]', async () => {
    expect(
      await page.locator('[data-flow-gap="1:1"][data-active]').count(),
    ).toBe(0);
  });
  await expect.poll(rows).toEqual(["1-1", "1-2", "1-3", "1-4", "1-5"]);
  await drag('li[data-flow-step="1-3"]', '[data-flow-gap="1:4"]');
  await expect.poll(rows).toEqual(["1-1", "1-2", "1-4", "1-3", "1-5"]);
  await page.getByRole("button", { name: "プリセットの順に戻す" }).click();
  await expect.poll(rows).toEqual(["1-1", "1-2", "1-3", "1-4", "1-5"]);
});

test("並べ替えられる流れでも、動かせない行（決定）を持つと線は元の所にしか出ない", async () => {
  await open("room-lobbyflowguide--arrangeable-steps-wide");
  await drag('[data-flow-step="1-5"]', '[data-flow-step="1-5"]', async () => {
    const active = page.locator("[data-flow-gap][data-active]");
    await expect.poll(() => active.count()).toBe(1);
    expect(await active.getAttribute("data-flow-gap")).toBe("1:4");
  });
});

test("並べ替えた後の流れでも、決定の行を持つと線はその行の前（元の所）にしか出ない", async () => {
  // フェーズ1は [1-1, 1-2, 1-4, 1-3, 1-5]。決定（1-5）の元の所は、1-3 と 1-5 の間。
  await open("room-lobbyflowguide--arranged-steps");
  await drag('[data-flow-step="1-5"]', '[data-flow-step="1-5"]', async () => {
    const active = page.locator("[data-flow-gap][data-active]");
    await expect.poll(() => active.count()).toBe(1);
    // 線は 1-3 の行の下、1-5 の行の上に出る。
    const line = await active.boundingBox();
    const above = await page.locator('li[data-flow-step="1-3"]').boundingBox();
    const below = await page.locator('li[data-flow-step="1-5"]').boundingBox();
    expect(line && above && below).toBeTruthy();
    if (!line || !above || !below) return;
    expect(line.y).toBeGreaterThanOrEqual(above.y + above.height - 1);
    expect(line.y + line.height).toBeLessThanOrEqual(below.y + 1);
  });
});
